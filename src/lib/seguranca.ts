/**
 * Fila de acoes nos grupos (com atraso anti-ban), decisoes sobre entradas, olheira e alertas.
 * As regras puras ficam em seguranca-regras; o banco em seguranca-db.
 */
import { gerarId, getDb, type Conexao } from "./db";
import { cabecalhosWhatsapp } from "./segredo-interno";
import { fetchConexao } from "./rede-segura";
import {
  analisarPico,
  avaliarPessoa,
  ddiDe,
  erroDefinitivo,
  esperaRetry,
  normalizarTelefone,
  regraValendo,
  sorteiaAtraso,
} from "./seguranca-regras";
import {
  adicionarRegra,
  atualizarEvento,
  getDbSeg,
  grupoSeg,
  lembrarIdentidade,
  lerConfigSeg,
  listarRegras,
  registrarEvento,
  telefoneDoLid,
} from "./seguranca-db";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
const MAX_TENTATIVAS = 4; // a primeira + 3 retentativas

export const ACOES_LOTE = [
  "so_admins_enviam",
  "so_admins_editam",
  "so_admins_adicionam",
  "aprovacao_entrada",
  "revogar_link",
] as const;

export async function chamarWa(rota: string, corpo?: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(`${WA_URL}${rota}`, {
    method: corpo ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(40_000),
    cache: "no-store",
  }).catch(() => null);
  if (!res) throw new Error("Servico do WhatsApp fora do ar");
  const dados = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(dados.erro || `HTTP ${res.status}`));
  return dados;
}

// ---------- Fila ----------

export interface NovaTarefa {
  jid: string;
  nome?: string;
  instancia?: string;
  acao: string;
  dados?: Record<string, unknown>;
  evento_id?: string;
}

export function enfileirar(tarefas: NovaTarefa[]): string {
  const lote = gerarId("lote");
  const ins = getDbSeg().prepare(
    "INSERT INTO seg_tarefas (id, lote_id, jid, nome, instancia, acao, dados, evento_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const agora = new Date().toISOString();
  for (const t of tarefas) {
    ins.run(gerarId("tar"), lote, t.jid, t.nome || "", t.instancia || "", t.acao, JSON.stringify(t.dados || {}), t.evento_id || "", agora);
  }
  return lote;
}

export function tarefasDoLote(lote: string) {
  return getDbSeg()
    .prepare("SELECT id, jid, nome, acao, dados, status, tentativas, erro FROM seg_tarefas WHERE lote_id = ? ORDER BY rowid")
    .all(lote);
}

export function cancelarLote(lote: string) {
  getDbSeg().prepare("UPDATE seg_tarefas SET status = 'cancelada' WHERE lote_id = ? AND status = 'pendente'").run(lote);
}

interface Tarefa {
  id: string;
  jid: string;
  instancia: string;
  acao: string;
  nome: string;
  dados: string;
  tentativas: number;
  evento_id: string;
}

const estado = globalThis as typeof globalThis & { __segFila?: { ocupada: boolean; liberaEm: number; retomou: boolean } };
const fila = (estado.__segFila ??= { ocupada: false, liberaEm: 0, retomou: false });

const RESULTADO_OK: Record<string, string> = { remover: "removido", aprovar: "aprovado", rejeitar: "rejeitado" };

/** Executa no maximo UMA tarefa por chamada e respeita o atraso sorteado antes da proxima. */
export async function processarFilaSeg(): Promise<void> {
  if (fila.ocupada || Date.now() < fila.liberaEm) return;
  fila.ocupada = true;
  try {
    const db = getDbSeg();
    if (!fila.retomou) {
      db.exec("UPDATE seg_tarefas SET status = 'pendente' WHERE status = 'executando'");
      fila.retomou = true;
    }
    const t = db
      .prepare("SELECT * FROM seg_tarefas WHERE status = 'pendente' AND proximo_em <= ? ORDER BY rowid LIMIT 1")
      .get(Date.now()) as Tarefa | undefined;
    if (!t) return;
    db.prepare("UPDATE seg_tarefas SET status = 'executando' WHERE id = ?").run(t.id);
    const tentativa = t.tentativas + 1;
    let status = "ok";
    let erro = "";
    let proximo = 0;
    try {
      await chamarWa("/grupo-acao", { ...JSON.parse(t.dados), jid: t.jid, acao: t.acao, instancia: t.instancia });
    } catch (e) {
      erro = e instanceof Error ? e.message : String(e);
      const desiste = tentativa >= MAX_TENTATIVAS || erroDefinitivo(erro);
      status = desiste ? "erro" : "pendente";
      if (!desiste) proximo = Date.now() + esperaRetry(tentativa);
    }
    db.prepare("UPDATE seg_tarefas SET status = ?, tentativas = ?, erro = ?, proximo_em = ? WHERE id = ?").run(
      status,
      tentativa,
      erro,
      proximo,
      t.id
    );
    // Auditoria: o que foi pedido em lote (ou pelo anti-raid) tambem fica no historico
    if (!t.evento_id && status !== "pendente") {
      const { valor } = JSON.parse(t.dados) as { valor?: boolean };
      registrarEvento({
        tipo: "acao",
        grupo: t.jid,
        grupo_nome: t.nome,
        resultado: status === "ok" ? "feito" : "falhou",
        detalhe: `${t.acao}${valor === undefined ? "" : valor ? ": ativar" : ": desativar"}${erro ? ` (${erro})` : ""}`,
      });
    }
    if (t.evento_id && status !== "pendente") {
      atualizarEvento(t.evento_id, status === "ok" ? RESULTADO_OK[t.acao] || "feito" : "falhou");
      if (status === "erro") {
        await alertar(`Falha ao executar "${t.acao}" num grupo: ${erro}. Precisa de intervencao manual.`, { grupo: t.jid });
      }
    }
    const cfg = lerConfigSeg();
    fila.liberaEm = Date.now() + sorteiaAtraso(cfg.atraso_min, cfg.atraso_max);
  } finally {
    fila.ocupada = false;
  }
}

// ---------- Alertas ----------

/** Manda o alerta em todos os canais configurados. Nunca registra token nem URL em log. */
export async function alertar(texto: string, dados: Record<string, unknown> = {}): Promise<string[]> {
  const { alertas } = lerConfigSeg();
  const falhas: string[] = [];
  const mensagem = `🚨 Pega Oferta · Segurança\n${texto}`;
  const tentar = async (canal: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch {
      falhas.push(canal);
    }
  };
  const ok = (r: Response) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  };
  if (alertas.telegram_conexao_id) {
    const c = getDb()
      .prepare("SELECT * FROM conexoes WHERE id = ? AND tipo = 'telegram'")
      .get(alertas.telegram_conexao_id) as Conexao | undefined;
    await tentar("Telegram", async () => {
      if (!c?.token || !c.destino) throw new Error("sem conexao");
      ok(
        await fetch(`https://api.telegram.org/bot${c.token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: c.destino, text: mensagem }),
          signal: AbortSignal.timeout(15_000),
        })
      );
    });
  }
  if (alertas.webhook_url) {
    await tentar("webhook", async () =>
      ok(
        await fetchConexao(alertas.webhook_url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mensagem, ...dados }),
          signal: AbortSignal.timeout(15_000),
        })
      )
    );
  }
  if (alertas.whatsapp_numero) {
    await tentar("WhatsApp", () =>
      chamarWa("/enviar", { destino: alertas.whatsapp_numero.replace(/\D/g, ""), texto: mensagem })
    );
  }
  if (falhas.length) console.log(`[seguranca] alerta nao saiu por: ${falhas.join(", ")}`);
  return falhas;
}

// ---------- Eventos vindos do servico do WhatsApp ----------

export interface PessoaWa {
  lid?: string;
  telefone?: string;
  /** Admin do grupo ou uma das contas conectadas aqui: nunca sofre acao. */
  intocavel?: boolean;
}

export interface EventoWa {
  tipo: "participantes" | "pedido" | "mensagem";
  instancia: string;
  grupo: string;
  grupo_nome?: string;
  /** participantes */
  acao?: string;
  autor?: PessoaWa;
  pessoas: PessoaWa[];
  /** mensagem */
  msg_id?: string;
  chave?: Record<string, unknown>;
  texto?: string;
  midia_tipo?: string;
  midia_base64?: string;
  midia_mime?: string;
  em?: string;
}

/** Completa o telefone pelo LID ja visto (e vice-versa). */
function identificar(p: PessoaWa) {
  const lid = String(p.lid || "").replace(/\D/g, "");
  let telefone = p.telefone ? normalizarTelefone(`+${p.telefone.replace(/\D/g, "")}`) : "";
  if (lid && telefone) lembrarIdentidade(lid, telefone);
  if (!telefone) telefone = telefoneDoLid(lid);
  return { lid, telefone, ddi: ddiDe(telefone), quem: telefone || (lid ? `LID ${lid}` : "desconhecido") };
}

function avaliar(grupo: string, p: { lid: string; telefone: string }) {
  const cfg = lerConfigSeg();
  return avaliarPessoa(p, { grupo, regras: listarRegras(), ddiGlobal: cfg.ddi, ddiGrupo: grupoSeg(grupo).ddi });
}

const janela = (ms: number) => Math.floor(Date.now() / ms);

export async function tratarEvento(ev: EventoWa): Promise<void> {
  if (!grupoSeg(ev.grupo).protegido) return;
  if (ev.tipo === "participantes") await tratarEntradas(ev);
  else if (ev.tipo === "pedido") await tratarPedidos(ev);
  else if (ev.tipo === "mensagem") await tratarIncidente(ev);
}

async function tratarEntradas(ev: EventoWa) {
  if (ev.acao !== "add") return;
  const cfg = lerConfigSeg();
  const nome = ev.grupo_nome || ev.grupo;
  for (const pessoa of ev.pessoas) {
    const p = identificar(pessoa);
    const autor = ev.autor ? identificar(ev.autor) : null;
    const pelaPropria = !autor || (autor.lid && autor.lid === p.lid) || (autor.telefone && autor.telefone === p.telefone);
    const aval = pessoa.intocavel ? { veredito: "oficial" as const, motivo: "Admin ou conta propria" } : avaliar(ev.grupo, p);
    const bloqueado = aval.veredito === "bloqueado";
    const id = registrarEvento({
      tipo: "entrada",
      chave: `entrada|${ev.grupo}|${p.lid || p.telefone}|${janela(120_000)}`,
      grupo: ev.grupo,
      grupo_nome: nome,
      telefone: p.telefone,
      lid: p.lid,
      ddi: p.ddi,
      origem: pelaPropria ? "link ou convite" : `adicionado por ${autor!.quem}`,
      resultado: bloqueado ? "violou regra" : aval.veredito,
      detalhe: aval.motivo,
      critico: bloqueado ? 1 : 0,
    });
    if (!id || !bloqueado) continue;
    if (cfg.acao_entrada.includes("remover")) {
      enfileirar([{ jid: ev.grupo, nome, acao: "remover", dados: { participante: pessoa }, evento_id: id }]);
    }
    if (cfg.acao_entrada.includes("avisar")) {
      await alertar(`${p.quem} entrou em "${nome}" e viola uma regra (${aval.motivo}).`, { grupo: ev.grupo });
    }
  }
  await checarPico();
}

async function tratarPedidos(ev: EventoWa) {
  if (ev.acao !== "created") return;
  const cfg = lerConfigSeg();
  const nome = ev.grupo_nome || ev.grupo;
  for (const pessoa of ev.pessoas) {
    const p = identificar(pessoa);
    const aval = avaliar(ev.grupo, p);
    const id = registrarEvento({
      tipo: "pedido",
      chave: `pedido|${ev.grupo}|${p.lid || p.telefone}|${janela(120_000)}`,
      grupo: ev.grupo,
      grupo_nome: nome,
      telefone: p.telefone,
      lid: p.lid,
      ddi: p.ddi,
      resultado: aval.veredito === "pendente" ? "aguardando voce" : aval.veredito,
      detalhe: aval.motivo,
    });
    if (!id || cfg.pedidos !== "decidir" || aval.veredito === "pendente") continue;
    const acao = aval.veredito === "bloqueado" ? "rejeitar" : "aprovar";
    enfileirar([{ jid: ev.grupo, nome, acao, dados: { participante: pessoa }, evento_id: id }]);
  }
}

async function checarPico() {
  const cfg = lerConfigSeg();
  const db = getDbSeg();
  const desde = new Date(Date.now() - cfg.pico.minutos * 60_000).toISOString();
  // Um alerta por janela: enquanto o anterior vale, nao repete
  if (db.prepare("SELECT 1 FROM seg_eventos WHERE tipo = 'anti_raid' AND em >= ?").get(desde)) return;
  const entradas = db
    .prepare("SELECT em, grupo, ddi FROM seg_eventos WHERE tipo = 'entrada' AND em >= ?")
    .all(desde) as Array<{ em: string; grupo: string; ddi: string }>;
  const pico = analisarPico(entradas, cfg.pico);
  if (!pico) return;
  const id = registrarEvento({
    tipo: "anti_raid",
    chave: `raid|${janela(cfg.pico.minutos * 60_000)}`,
    resultado: cfg.pico.acao === "alertar" ? "alertado" : "protecao ligada",
    detalhe: `${pico.motivo} · ${pico.grupos.length} grupo(s)`,
    critico: 1,
  });
  if (!id) return;
  if (cfg.pico.acao !== "alertar") {
    enfileirar(
      pico.grupos.flatMap((jid) => [
        { jid, acao: "aprovacao_entrada", dados: { valor: true } },
        ...(cfg.pico.acao === "aprovacao_link" ? [{ jid, acao: "revogar_link" }] : []),
      ])
    );
  }
  await alertar(`Possivel ataque: ${pico.motivo}.`, { grupos: pico.grupos });
}

/** A olheira viu mensagem de quem nao e admin num grupo fechado. */
async function tratarIncidente(ev: EventoWa) {
  const pessoa = ev.pessoas[0];
  if (!pessoa || pessoa.intocavel || !ev.msg_id) return;
  const p = identificar(pessoa);
  if (avaliar(ev.grupo, p).veredito === "oficial") return;
  const cfg = lerConfigSeg();
  const nome = ev.grupo_nome || ev.grupo;
  const id = registrarEvento({
    tipo: "incidente",
    chave: `msg|${ev.grupo}|${ev.msg_id}`,
    em: ev.em,
    grupo: ev.grupo,
    grupo_nome: nome,
    telefone: p.telefone,
    lid: p.lid,
    ddi: p.ddi,
    origem: `mensagem ${ev.msg_id}`,
    resultado: "detectado",
    detalhe: `${ev.midia_tipo ? `[${ev.midia_tipo}] ` : ""}${ev.texto || ""}`.slice(0, 2000),
    critico: 1,
    midia: ev.midia_base64 ? Buffer.from(ev.midia_base64, "base64") : null,
    midia_mime: ev.midia_mime,
  });
  if (!id) return;

  const passos: string[] = [];
  let manual = false;
  const passo = async (rotulo: string, acao: string, dados: Record<string, unknown>) => {
    try {
      await chamarWa("/grupo-acao", { jid: ev.grupo, acao, ...dados });
      passos.push(`${rotulo}: ok`);
    } catch (e) {
      manual = true;
      passos.push(`${rotulo}: FALHOU (${e instanceof Error ? e.message : "erro"})`);
    }
  };
  // Invasor age agora: estas duas nao esperam a fila
  if (cfg.olheira.apagar && ev.chave) await passo("Apagar mensagem", "apagar", { chave: ev.chave });
  else passos.push("Apagar mensagem: desligado");
  if (cfg.olheira.remover) await passo("Remover invasor", "remover", { participante: pessoa });
  else passos.push("Remover invasor: desligado");
  if (cfg.olheira.blacklist_auto) {
    const erro = adicionarRegra({ tipo: "negro", numero: p.telefone || `${p.lid}@lid`, motivo: "Mensagem invisivel em grupo fechado" });
    passos.push(erro ? `Blacklist: FALHOU (${erro})` : "Blacklist global: ok");
  }
  if (!cfg.olheira.apagar || !cfg.olheira.remover) manual = true;
  atualizarEvento(id, manual ? "precisa de voce" : "resolvido");
  await alertar(
    `INCIDENTE CRITICO em "${nome}": ${p.quem} mandou mensagem num grupo so de admins.\n${passos.join("\n")}` +
      (manual ? "\n⚠️ PRECISA DE INTERVENCAO MANUAL: confira o grupo (se preciso, promova a olheira por um momento para ver a mensagem)." : ""),
    { grupo: ev.grupo, evento: id }
  );
}

/** Regras ainda validas, pra tela. */
export function regrasComSituacao() {
  return listarRegras().map((r) => ({ ...r, vencida: !regraValendo(r, Date.now()) }));
}
