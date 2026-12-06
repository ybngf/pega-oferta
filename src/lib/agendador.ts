import { gerarId } from "@/lib/db";
import { getDbV3 } from "@/lib/db-v3";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";
import { emModoTeste } from "@/lib/disparador";

/**
 * Agendador de mensagens: o usuario escreve uma mensagem (com foto opcional), escolhe os grupos
 * do WhatsApp e o dia/hora, e o sistema envia no horario combinado.
 */

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
export const FUSO_AGENDADOR = process.env.PEGA_FUSO || "America/Sao_Paulo";

/** Passou disso do horario (painel desligado, WhatsApp fora): nao envia, para nao soltar promocao velha. */
export const ATRASO_MAXIMO_MS = 3 * 60 * 60_000;
/** Envio que ficou "enviando" por mais que isso foi interrompido (reinicio do servidor). */
const ENVIANDO_TRAVADO_MS = 30 * 60_000;
const PAUSA_ENTRE_GRUPOS_MS = [3_000, 6_000] as const;

export type StatusAgendada =
  | "agendada"
  | "enviando"
  | "enviada"
  | "parcial"
  | "erro"
  | "cancelada"
  | "perdida"
  // Modelos que se repetem: "recorrente" (ligado), "pausada" e "encerrada" (passou da data final)
  | "recorrente"
  | "pausada"
  | "encerrada";

/** Repeticao: dias da semana (0 = domingo ... 6 = sabado), horarios "HH:MM" e data final opcional (AAAA-MM-DD). */
export interface Recorrencia {
  dias: number[];
  horarios: string[];
  ate: string;
}

export interface DestinoAgendado {
  jid: string;
  nome: string;
  instancia: string;
}

export interface ResultadoDestino {
  jid: string;
  nome: string;
  ok: boolean;
  erro?: string;
}

export interface MensagemAgendada {
  id: string;
  titulo: string;
  texto: string;
  imagem: string;
  destinos: string;
  enviar_em: string;
  status: StatusAgendada;
  resultado: string;
  enviada_em: string;
  criado_em: string;
  /** JSON da Recorrencia quando a mensagem se repete; vazio quando e envio unico. */
  recorrencia: string;
  /** Nas mensagens enviadas por um modelo recorrente: o id do modelo. */
  origem_id: string;
}

let pronto = false;
export function getDbAgendador() {
  const db = getDbV3();
  if (pronto) return db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS mensagens_agendadas (
      id TEXT PRIMARY KEY,
      titulo TEXT NOT NULL DEFAULT '',
      texto TEXT NOT NULL,
      imagem TEXT NOT NULL DEFAULT '',
      destinos TEXT NOT NULL DEFAULT '[]',
      enviar_em TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'agendada',
      resultado TEXT NOT NULL DEFAULT '[]',
      enviada_em TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_msg_agendadas_status ON mensagens_agendadas (status, enviar_em);
  `);
  // Bancos criados antes da repeticao existir ganham as colunas novas
  for (const coluna of [
    "ALTER TABLE mensagens_agendadas ADD COLUMN recorrencia TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE mensagens_agendadas ADD COLUMN origem_id TEXT NOT NULL DEFAULT ''",
  ]) {
    try {
      db.exec(coluna);
    } catch {
      /* coluna ja existe */
    }
  }
  pronto = true;
  return db;
}

/** Quantos ms o fuso esta adiantado/atrasado em relacao ao UTC naquele instante. */
function diferencaDoFuso(instante: number, fuso: string): number {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: fuso,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instante));
  const v = (t: string) => Number(partes.find((p) => p.type === t)?.value) || 0;
  return Date.UTC(v("year"), v("month") - 1, v("day"), v("hour") % 24, v("minute"), v("second")) - instante;
}

/** "2026-12-07T09:30" (relogio do Brasil, como vem do campo de data e hora) -> instante UTC em ISO. */
export function horarioLocalParaIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec((local || "").trim());
  if (!m) return null;
  const [ano, mes, dia, hora, min] = [m[1], m[2], m[3], m[4], m[5]].map(Number) as [number, number, number, number, number];
  const aproximado = Date.UTC(ano, mes - 1, dia, hora, min);
  if (Number.isNaN(aproximado)) return null;
  try {
    const instante = aproximado - diferencaDoFuso(aproximado, FUSO_AGENDADOR);
    return new Date(instante).toISOString();
  } catch {
    return null;
  }
}

export function lerRecorrencia(texto: string): Recorrencia | null {
  try {
    const v = JSON.parse(texto) as Partial<Recorrencia>;
    if (!v || !Array.isArray(v.dias) || !Array.isArray(v.horarios)) return null;
    return { dias: v.dias.map(Number), horarios: v.horarios.map(String), ate: String(v.ate || "") };
  } catch {
    return null;
  }
}

/** Data (AAAA-MM-DD) de um instante no relogio do Brasil. */
function dataNoFuso(instante: number): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: FUSO_AGENDADOR,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instante));
}

/** Proximo horario da repeticao depois de `depois` (ms), em ISO; null se nao ha mais nenhum. */
export function proximaOcorrencia(rec: Recorrencia, depois: number): string | null {
  const dias = new Set(rec.dias);
  const horarios = [...rec.horarios].sort();
  if (dias.size === 0 || horarios.length === 0) return null;
  const [ano, mes, dia] = dataNoFuso(depois).split("-").map(Number) as [number, number, number];
  for (let i = 0; i < 15; i++) {
    const d = new Date(Date.UTC(ano, mes - 1, dia + i));
    if (!dias.has(d.getUTCDay())) continue;
    const dataTxt = d.toISOString().slice(0, 10);
    if (rec.ate && dataTxt > rec.ate) return null;
    for (const h of horarios) {
      const iso = horarioLocalParaIso(`${dataTxt}T${h}`);
      if (iso && new Date(iso).getTime() > depois) return iso;
    }
  }
  return null;
}

/** Cria uma mensagem de envio unico a partir de um modelo recorrente (ela entra na fila normal). */
export function criarEnvioDoModelo(modelo: MensagemAgendada, quandoIso: string): string {
  const db = getDbAgendador();
  const id = gerarId("agd");
  db.prepare(
    "INSERT INTO mensagens_agendadas (id, titulo, texto, imagem, destinos, enviar_em, status, criado_em, origem_id) VALUES (?, ?, ?, ?, ?, ?, 'agendada', ?, ?)"
  ).run(id, modelo.titulo, modelo.texto, modelo.imagem, modelo.destinos, quandoIso, new Date().toISOString(), modelo.id);
  return id;
}

/** Transforma os modelos recorrentes que chegaram na hora em mensagens da fila. */
function expandirRecorrentes(agora: number): void {
  const db = getDbAgendador();
  const modelos = db
    .prepare("SELECT * FROM mensagens_agendadas WHERE status = 'recorrente' AND enviar_em <= ?")
    .all(new Date(agora).toISOString()) as unknown as MensagemAgendada[];
  for (const m of modelos) {
    const rec = lerRecorrencia(m.recorrencia);
    const proxima = rec ? proximaOcorrencia(rec, agora) : null;
    // Avanca o modelo primeiro e so cria o envio se ganhou a vez (nunca duplica)
    const r = (
      proxima
        ? db
            .prepare("UPDATE mensagens_agendadas SET enviar_em = ? WHERE id = ? AND status = 'recorrente' AND enviar_em = ?")
            .run(proxima, m.id, m.enviar_em)
        : db
            .prepare("UPDATE mensagens_agendadas SET status = 'encerrada' WHERE id = ? AND status = 'recorrente' AND enviar_em = ?")
            .run(m.id, m.enviar_em)
    ) as { changes?: number | bigint };
    if (!Number(r.changes)) continue;
    // Horario que ficou para tras (servidor desligado): pula esse dia, nao manda promocao velha
    if (agora - new Date(m.enviar_em).getTime() <= ATRASO_MAXIMO_MS) criarEnvioDoModelo(m, m.enviar_em);
  }
}

function esperar(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function pausaAleatoria(): number {
  const [min, max] = PAUSA_ENTRE_GRUPOS_MS;
  return min + Math.floor(Math.random() * (max - min));
}

function lerDestinos(texto: string): DestinoAgendado[] {
  try {
    const v = JSON.parse(texto);
    return Array.isArray(v) ? (v as DestinoAgendado[]).filter((d) => d && typeof d.jid === "string") : [];
  } catch {
    return [];
  }
}

async function enviarParaGrupo(m: MensagemAgendada, d: DestinoAgendado): Promise<ResultadoDestino> {
  if (emModoTeste()) return { jid: d.jid, nome: d.nome, ok: true, erro: "Modo teste: nada foi enviado de verdade." };
  try {
    const res = await fetch(`${WA_URL}/enviar`, {
      method: "POST",
      // O servico espera ate 25s uma reconexao e 60s o envio: passou disso, algo travou
      signal: AbortSignal.timeout(100_000),
      headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
      body: JSON.stringify({
        destino: d.jid,
        texto: m.texto,
        ...(d.instancia ? { instancia: d.instancia } : {}),
        ...(m.imagem ? { imagem_base64: m.imagem } : {}),
      }),
    });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
    const ok = Boolean(res.ok && j.ok);
    return { jid: d.jid, nome: d.nome, ok, erro: ok ? undefined : j.erro || `WhatsApp respondeu HTTP ${res.status}.` };
  } catch {
    return { jid: d.jid, nome: d.nome, ok: false, erro: "O WhatsApp nao respondeu. Ele esta conectado?" };
  }
}

async function enviarMensagem(m: MensagemAgendada): Promise<void> {
  const db = getDbAgendador();
  const destinos = lerDestinos(m.destinos);
  const resultados: ResultadoDestino[] = [];
  for (let i = 0; i < destinos.length; i++) {
    if (i > 0) await esperar(pausaAleatoria());
    resultados.push(await enviarParaGrupo(m, destinos[i]!));
    // Grava aos poucos: se o servidor reiniciar no meio, da para ver quem ja recebeu
    db.prepare("UPDATE mensagens_agendadas SET resultado = ? WHERE id = ?").run(JSON.stringify(resultados), m.id);
  }
  const certos = resultados.filter((r) => r.ok).length;
  const status: StatusAgendada = certos === 0 ? "erro" : certos === resultados.length ? "enviada" : "parcial";
  db.prepare("UPDATE mensagens_agendadas SET status = ?, resultado = ?, enviada_em = ? WHERE id = ?").run(
    status,
    JSON.stringify(resultados),
    new Date().toISOString(),
    m.id
  );
}

type Estado = { __agendadorRodando?: boolean };
const g = globalThis as typeof globalThis & Estado;

/** Envia o que ja chegou na hora. Chamado de 30 em 30 segundos pelo servidor. */
export async function processarAgendadas(): Promise<number> {
  if (g.__agendadorRodando) return 0;
  g.__agendadorRodando = true;
  let enviadas = 0;
  try {
    const db = getDbAgendador();
    const agora = Date.now();
    expandirRecorrentes(agora);

    // Envio que o servidor deixou pela metade (reiniciou): nao repete, para ninguem receber duas vezes
    db.prepare(
      "UPDATE mensagens_agendadas SET status = 'erro' WHERE status = 'enviando' AND enviar_em < ?"
    ).run(new Date(agora - ENVIANDO_TRAVADO_MS).toISOString());

    const vencidas = db
      .prepare("SELECT * FROM mensagens_agendadas WHERE status = 'agendada' AND enviar_em <= ? ORDER BY enviar_em ASC")
      .all(new Date(agora).toISOString()) as unknown as MensagemAgendada[];

    for (const m of vencidas) {
      if (agora - new Date(m.enviar_em).getTime() > ATRASO_MAXIMO_MS) {
        db.prepare("UPDATE mensagens_agendadas SET status = 'perdida' WHERE id = ? AND status = 'agendada'").run(m.id);
        continue;
      }
      // Reserva a mensagem: so quem conseguir trocar o status envia
      const r = db
        .prepare("UPDATE mensagens_agendadas SET status = 'enviando' WHERE id = ? AND status = 'agendada'")
        .run(m.id) as { changes?: number | bigint };
      if (!Number(r.changes)) continue;
      await enviarMensagem(m);
      enviadas++;
    }
  } finally {
    g.__agendadorRodando = false;
  }
  return enviadas;
}

export function novaMensagemId(): string {
  return gerarId("agd");
}
