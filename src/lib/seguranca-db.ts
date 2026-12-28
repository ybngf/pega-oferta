/** Tabelas e consultas do modulo de seguranca dos grupos. So cria tabelas novas (prefixo seg_). */
import { gerarId } from "./db";
import { getDbV4 } from "./db-v4";
import {
  lerDdis,
  lidDoJid,
  normalizarTelefone,
  type ConfigPico,
  type FiltroDdi,
  type Regra,
  type TipoRegra,
} from "./seguranca-regras";

export interface ConfigSeguranca {
  ddi: FiltroDdi;
  /** O que fazer quando quem ENTRA viola uma regra. */
  acao_entrada: "observar" | "avisar" | "remover" | "remover_avisar";
  /** Solicitacoes de entrada: so registrar, ou aprovar/rejeitar pelas regras. */
  pedidos: "observar" | "decidir";
  pico: ConfigPico & { acao: "alertar" | "aprovacao" | "aprovacao_link" };
  atraso_min: number;
  atraso_max: number;
  alertas: { telegram_conexao_id: string; webhook_url: string; whatsapp_numero: string };
  olheira: { blacklist_auto: boolean; apagar: boolean; remover: boolean };
}

/** Tudo comeca so observando: nada e removido ou rejeitado ate a pessoa ligar. */
const PADRAO: ConfigSeguranca = {
  ddi: { modo: "desligado", ddis: [] },
  acao_entrada: "observar",
  pedidos: "observar",
  pico: { entradas: 20, minutos: 10, estrangeiros: 5, grupos: 2, acao: "alertar" },
  atraso_min: 2,
  atraso_max: 5,
  alertas: { telegram_conexao_id: "", webhook_url: "", whatsapp_numero: "" },
  olheira: { blacklist_auto: false, apagar: false, remover: false },
};

export interface GrupoSeguranca {
  jid: string;
  protegido: boolean;
  /** null = herda o filtro de DDI global. */
  ddi: FiltroDdi | null;
}

export interface EventoSeguranca {
  id: string;
  em: string;
  tipo: "entrada" | "pedido" | "incidente" | "anti_raid" | "acao" | "config";
  grupo: string;
  grupo_nome: string;
  telefone: string;
  lid: string;
  ddi: string;
  origem: string;
  resultado: string;
  detalhe: string;
  critico: number;
  tem_midia: number;
}

let pronto = false;

export function getDbSeg() {
  const db = getDbV4();
  if (pronto) return db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS seg_regras (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL,
      grupo TEXT NOT NULL DEFAULT '',
      telefone TEXT NOT NULL DEFAULT '',
      lid TEXT NOT NULL DEFAULT '',
      motivo TEXT NOT NULL DEFAULT '',
      expira_em TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS seg_grupos (
      jid TEXT PRIMARY KEY,
      protegido INTEGER NOT NULL DEFAULT 0,
      ddi_modo TEXT NOT NULL DEFAULT 'herdar',
      ddi_lista TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS seg_identidades (
      lid TEXT PRIMARY KEY,
      telefone TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS seg_eventos (
      id TEXT PRIMARY KEY,
      chave TEXT UNIQUE,
      em TEXT NOT NULL,
      tipo TEXT NOT NULL,
      grupo TEXT NOT NULL DEFAULT '',
      grupo_nome TEXT NOT NULL DEFAULT '',
      telefone TEXT NOT NULL DEFAULT '',
      lid TEXT NOT NULL DEFAULT '',
      ddi TEXT NOT NULL DEFAULT '',
      origem TEXT NOT NULL DEFAULT '',
      resultado TEXT NOT NULL DEFAULT '',
      detalhe TEXT NOT NULL DEFAULT '',
      critico INTEGER NOT NULL DEFAULT 0,
      midia BLOB,
      midia_mime TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_seg_eventos_em ON seg_eventos(em);
    CREATE TABLE IF NOT EXISTS seg_tarefas (
      id TEXT PRIMARY KEY,
      lote_id TEXT NOT NULL,
      jid TEXT NOT NULL,
      nome TEXT NOT NULL DEFAULT '',
      instancia TEXT NOT NULL DEFAULT '',
      acao TEXT NOT NULL,
      dados TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pendente',
      tentativas INTEGER NOT NULL DEFAULT 0,
      erro TEXT NOT NULL DEFAULT '',
      proximo_em INTEGER NOT NULL DEFAULT 0,
      evento_id TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_seg_tarefas_status ON seg_tarefas(status, proximo_em);
  `);
  pronto = true;
  return db;
}

// ---------- Configuracao ----------

export function lerConfigSeg(): ConfigSeguranca {
  const row = getDbSeg().prepare("SELECT valor FROM configuracoes WHERE chave = 'seg_config'").get() as
    | { valor: string }
    | undefined;
  let salvo: Partial<ConfigSeguranca> = {};
  try {
    salvo = JSON.parse(row?.valor || "{}") as Partial<ConfigSeguranca>;
  } catch {
    /* config corrompida: volta ao padrao (so observa) */
  }
  return {
    ...PADRAO,
    ...salvo,
    ddi: { ...PADRAO.ddi, ...salvo.ddi },
    pico: { ...PADRAO.pico, ...salvo.pico },
    alertas: { ...PADRAO.alertas, ...salvo.alertas },
    olheira: { ...PADRAO.olheira, ...salvo.olheira },
  };
}

const num = (v: unknown, padrao: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : padrao;
};
const um = <T extends string>(v: unknown, opcoes: readonly T[], padrao: T): T =>
  opcoes.includes(v as T) ? (v as T) : padrao;

export function filtroDdi(v: { modo?: unknown; ddis?: unknown } | undefined): FiltroDdi {
  return {
    modo: um(v?.modo, ["desligado", "bloquear", "permitir"] as const, "desligado"),
    ddis: lerDdis(Array.isArray(v?.ddis) ? v.ddis.join(",") : String(v?.ddis || "")),
  };
}

export function salvarConfigSeg(entrada: Record<string, unknown>): ConfigSeguranca {
  const atual = lerConfigSeg();
  const e = { ...atual, ...entrada } as ConfigSeguranca;
  const nova: ConfigSeguranca = {
    ddi: filtroDdi(e.ddi),
    acao_entrada: um(e.acao_entrada, ["observar", "avisar", "remover", "remover_avisar"] as const, "observar"),
    pedidos: um(e.pedidos, ["observar", "decidir"] as const, "observar"),
    pico: {
      entradas: num(e.pico?.entradas, 20, 0, 10_000),
      minutos: num(e.pico?.minutos, 10, 1, 1440),
      estrangeiros: num(e.pico?.estrangeiros, 5, 0, 10_000),
      grupos: num(e.pico?.grupos, 2, 1, 1000),
      acao: um(e.pico?.acao, ["alertar", "aprovacao", "aprovacao_link"] as const, "alertar"),
    },
    atraso_min: num(e.atraso_min, 2, 1, 600),
    atraso_max: num(e.atraso_max, 5, 1, 600),
    alertas: {
      telegram_conexao_id: String(e.alertas?.telegram_conexao_id || "").slice(0, 80),
      webhook_url: String(e.alertas?.webhook_url || "").trim().slice(0, 500),
      whatsapp_numero: normalizarTelefone(e.alertas?.whatsapp_numero),
    },
    olheira: {
      blacklist_auto: e.olheira?.blacklist_auto === true,
      apagar: e.olheira?.apagar === true,
      remover: e.olheira?.remover === true,
    },
  };
  getDbSeg()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES ('seg_config', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(JSON.stringify(nova));
  return nova;
}

// ---------- Grupos ----------

export function listarGruposSeg(): GrupoSeguranca[] {
  const linhas = getDbSeg().prepare("SELECT * FROM seg_grupos").all() as Array<{
    jid: string;
    protegido: number;
    ddi_modo: string;
    ddi_lista: string;
  }>;
  return linhas.map((l) => ({
    jid: l.jid,
    protegido: Boolean(l.protegido),
    ddi: l.ddi_modo === "herdar" ? null : filtroDdi({ modo: l.ddi_modo, ddis: l.ddi_lista }),
  }));
}

export function grupoSeg(jid: string): GrupoSeguranca {
  return listarGruposSeg().find((g) => g.jid === jid) || { jid, protegido: false, ddi: null };
}

export function salvarGrupoSeg(jid: string, parcial: Partial<GrupoSeguranca>) {
  const g = { ...grupoSeg(jid), ...parcial };
  getDbSeg()
    .prepare(
      `INSERT INTO seg_grupos (jid, protegido, ddi_modo, ddi_lista) VALUES (?, ?, ?, ?)
       ON CONFLICT(jid) DO UPDATE SET protegido = excluded.protegido, ddi_modo = excluded.ddi_modo, ddi_lista = excluded.ddi_lista`
    )
    .run(jid, g.protegido ? 1 : 0, g.ddi?.modo ?? "herdar", g.ddi?.ddis.join(",") ?? "");
}

// ---------- Listas ----------

export function listarRegras(): Array<Regra & { criado_em: string }> {
  return getDbSeg().prepare("SELECT * FROM seg_regras ORDER BY criado_em DESC").all() as unknown as Array<
    Regra & { criado_em: string }
  >;
}

/** Aceita numero, JID ou LID. Devolve erro em texto quando nao da pra entender. */
export function adicionarRegra(dados: {
  tipo: TipoRegra;
  grupo?: string;
  numero: string;
  motivo?: string;
  expira_em?: string;
}): string | null {
  const bruto = dados.numero.trim();
  let lid = lidDoJid(bruto) || (/^lid:/i.test(bruto) ? bruto.replace(/\D/g, "") : "");
  let telefone = lid ? "" : normalizarTelefone(bruto.split("@")[0]);
  if (!lid && !telefone) return "Informe um numero valido (com DDI) ou um LID.";
  const db = getDbSeg();
  // Guarda as duas formas quando o par ja e conhecido, pra a regra valer nas duas
  if (telefone && !lid) {
    lid = (db.prepare("SELECT lid FROM seg_identidades WHERE telefone = ?").get(telefone) as { lid: string } | undefined)?.lid || "";
  } else if (lid) {
    telefone = telefoneDoLid(lid);
  }
  const expira = dados.expira_em ? new Date(dados.expira_em) : null;
  if (expira && Number.isNaN(expira.getTime())) return "Data de expiracao invalida.";
  const grupo = dados.grupo || "";
  db.prepare("DELETE FROM seg_regras WHERE tipo = ? AND grupo = ? AND ((telefone <> '' AND telefone = ?) OR (lid <> '' AND lid = ?))").run(
    dados.tipo,
    grupo,
    telefone,
    lid
  );
  db.prepare("INSERT INTO seg_regras (id, tipo, grupo, telefone, lid, motivo, expira_em, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
    gerarId("reg"),
    dados.tipo === "branco" ? "branco" : "negro",
    grupo,
    telefone,
    lid,
    String(dados.motivo || "").slice(0, 300),
    expira ? expira.toISOString() : "",
    new Date().toISOString()
  );
  return null;
}

export function removerRegra(id: string) {
  getDbSeg().prepare("DELETE FROM seg_regras WHERE id = ?").run(id);
}

export function telefoneDoLid(lid: string): string {
  if (!lid) return "";
  const r = getDbSeg().prepare("SELECT telefone FROM seg_identidades WHERE lid = ?").get(lid) as { telefone: string } | undefined;
  return r?.telefone || "";
}

export function lembrarIdentidade(lid: string, telefone: string) {
  if (!lid || !telefone) return;
  const db = getDbSeg();
  db.prepare("INSERT INTO seg_identidades (lid, telefone) VALUES (?, ?) ON CONFLICT(lid) DO UPDATE SET telefone = excluded.telefone").run(lid, telefone);
  db.prepare("UPDATE seg_regras SET lid = ? WHERE telefone = ? AND lid = ''").run(lid, telefone);
  db.prepare("UPDATE seg_regras SET telefone = ? WHERE lid = ? AND telefone = ''").run(telefone, lid);
}

// ---------- Eventos (auditoria) ----------

/** Devolve o id, ou null quando a chave ja existia (o mesmo fato chegou de outra conta). */
export function registrarEvento(
  e: Partial<EventoSeguranca> & { tipo: EventoSeguranca["tipo"]; chave?: string; midia?: Buffer | null; midia_mime?: string }
): string | null {
  const id = gerarId("sev");
  const r = getDbSeg()
    .prepare(
      `INSERT OR IGNORE INTO seg_eventos (id, chave, em, tipo, grupo, grupo_nome, telefone, lid, ddi, origem, resultado, detalhe, critico, midia, midia_mime)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      e.chave ?? null,
      e.em || new Date().toISOString(),
      e.tipo,
      e.grupo || "",
      e.grupo_nome || "",
      e.telefone || "",
      e.lid || "",
      e.ddi || "",
      e.origem || "",
      e.resultado || "",
      e.detalhe || "",
      e.critico || 0,
      e.midia ?? null,
      e.midia_mime || ""
    );
  return r.changes ? id : null;
}

export function atualizarEvento(id: string, resultado: string) {
  getDbSeg().prepare("UPDATE seg_eventos SET resultado = ? WHERE id = ?").run(resultado, id);
}

const COLUNAS =
  "id, em, tipo, grupo, grupo_nome, telefone, lid, ddi, origem, resultado, detalhe, critico, (midia IS NOT NULL) AS tem_midia";

export function listarEventos(f: { grupo?: string; tipo?: string; ddi?: string; de?: string; ate?: string; limite?: number } = {}) {
  const onde: string[] = [];
  const args: string[] = [];
  const filtro = (sql: string, v: string | undefined) => {
    if (v) {
      onde.push(sql);
      args.push(v);
    }
  };
  filtro("grupo = ?", f.grupo);
  filtro("tipo = ?", f.tipo);
  filtro("ddi = ?", lerDdis(f.ddi || "")[0]);
  // Datas do filtro sao dias no horario de Brasilia
  filtro("em >= ?", f.de ? new Date(`${f.de}T00:00:00-03:00`).toJSON() || "" : "");
  filtro("em <= ?", f.ate ? new Date(`${f.ate}T23:59:59.999-03:00`).toJSON() || "" : "");
  return getDbSeg()
    .prepare(`SELECT ${COLUNAS} FROM seg_eventos ${onde.length ? `WHERE ${onde.join(" AND ")}` : ""} ORDER BY em DESC LIMIT ?`)
    .all(...args, Math.min(1000, f.limite || 200)) as unknown as EventoSeguranca[];
}

export function midiaDoEvento(id: string): { midia: Uint8Array; midia_mime: string } | null {
  const r = getDbSeg().prepare("SELECT midia, midia_mime FROM seg_eventos WHERE id = ? AND midia IS NOT NULL").get(id);
  return (r as { midia: Uint8Array; midia_mime: string } | undefined) || null;
}

export function resumoSeguranca() {
  const db = getDbSeg();
  const desde = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
  const n = (sql: string, ...a: string[]) => (db.prepare(sql).get(...a) as { n: number }).n;
  return {
    protegidos: n("SELECT COUNT(*) AS n FROM seg_grupos WHERE protegido = 1"),
    bloqueadas_7d: n(
      "SELECT COUNT(*) AS n FROM seg_eventos WHERE tipo IN ('entrada','pedido') AND em >= ? AND resultado IN ('removido','rejeitado')",
      desde
    ),
    incidentes_7d: n("SELECT COUNT(*) AS n FROM seg_eventos WHERE tipo IN ('incidente','anti_raid') AND em >= ?", desde),
  };
}
