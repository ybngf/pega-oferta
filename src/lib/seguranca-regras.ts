/**
 * Regras de seguranca dos grupos. Funcoes puras (sem banco e sem WhatsApp), pra poder testar.
 * Nao importe nada aqui: o teste roda este arquivo direto no Node.
 */

export type TipoRegra = "branco" | "negro";

export interface Regra {
  id: string;
  tipo: TipoRegra;
  /** "" = vale em todos os grupos. */
  grupo: string;
  /** E.164 (+5511...) ou "" quando a regra e so por LID. */
  telefone: string;
  lid: string;
  motivo: string;
  /** ISO; "" = permanente. */
  expira_em: string;
}

export interface FiltroDdi {
  modo: "desligado" | "bloquear" | "permitir";
  ddis: string[];
}

export interface Pessoa {
  telefone?: string;
  lid?: string;
}

/** oficial = esta na whitelist; pendente = falta o telefone pra decidir. */
export type Veredito = "oficial" | "liberado" | "bloqueado" | "pendente";

export interface Avaliacao {
  veredito: Veredito;
  motivo: string;
}

const soDigitos = (v: string) => v.replace(/\D/g, "");

/** Celular brasileiro antigo (sem o 9) ganha o 9, pra as duas formas virarem a mesma chave. */
function ajustarNonoDigito(d: string): string {
  return d.length === 12 && d.startsWith("55") && /[6-9]/.test(d[4]!) ? `${d.slice(0, 4)}9${d.slice(4)}` : d;
}

/** Numero em E.164. Sem "+" e com 10 ou 11 digitos, e tratado como brasileiro. */
export function normalizarTelefone(entrada: string | null | undefined): string {
  const bruto = String(entrada || "").trim();
  let d = soDigitos(bruto);
  if (!bruto.startsWith("+")) {
    d = d.replace(/^00/, "");
    if (d.length === 10 || d.length === 11) d = `55${d}`;
  }
  if (d.length < 8 || d.length > 15) return "";
  return `+${ajustarNonoDigito(d)}`;
}

/** Lista de numeros digitada pela pessoa (separados por virgula, ponto e virgula ou linha). */
export function lerTelefones(texto: string | null | undefined): { telefones: string[]; invalidos: string[] } {
  const telefones = new Set<string>();
  const invalidos: string[] = [];
  for (const parte of String(texto || "").split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean)) {
    const n = normalizarTelefone(parte);
    if (n.length > 10) telefones.add(n); // "+" e pelo menos 10 digitos: sem DDD nao serve
    else invalidos.push(parte);
  }
  return { telefones: [...telefones], invalidos };
}

export function mesmoTelefone(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normalizarTelefone(a);
  return Boolean(x) && x === normalizarTelefone(b);
}

/** Telefone de um JID @s.whatsapp.net (ja vem com DDI). LID e grupo devolvem "". */
export function telefoneDoJid(jid: string | null | undefined): string {
  const [usuario = "", servidor = ""] = String(jid || "").split("@");
  if (servidor !== "s.whatsapp.net" && servidor !== "c.us") return "";
  const d = soDigitos(usuario.split(":")[0]!);
  return d ? normalizarTelefone(`+${d}`) : "";
}

export function lidDoJid(jid: string | null | undefined): string {
  const [usuario = "", servidor = ""] = String(jid || "").split("@");
  return servidor === "lid" ? soDigitos(usuario.split(":")[0]!) : "";
}

const DDI_2 = new Set(
  "20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 98".split(" ")
);

export function ddiDe(telefone: string | null | undefined): string {
  const d = soDigitos(String(telefone || ""));
  if (!d) return "";
  if (d[0] === "1" || d[0] === "7") return `+${d[0]}`;
  return `+${d.slice(0, DDI_2.has(d.slice(0, 2)) ? 2 : 3)}`;
}

export function lerDdis(texto: string): string[] {
  const achados = String(texto || "").split(/[^\d+]+/).map(soDigitos).filter((d) => d.length >= 1 && d.length <= 3);
  return [...new Set(achados.map((d) => `+${d}`))];
}

function regraBate(r: Regra, telefone: string, lid: string): boolean {
  return (Boolean(r.telefone) && mesmoTelefone(r.telefone, telefone)) || (Boolean(r.lid) && r.lid === lid);
}

export function regraValendo(r: Pick<Regra, "expira_em">, agora: number): boolean {
  return !r.expira_em || Date.parse(r.expira_em) > agora;
}

/**
 * Ordem: regras do grupo, depois as globais (no mesmo nivel a blacklist vence), depois o DDI.
 * `ddiGrupo` null = o grupo herda o filtro global.
 */
export function avaliarPessoa(
  pessoa: Pessoa,
  ctx: { grupo: string; regras: Regra[]; ddiGlobal: FiltroDdi; ddiGrupo: FiltroDdi | null },
  agora = Date.now()
): Avaliacao {
  const telefone = normalizarTelefone(pessoa.telefone);
  const lid = pessoa.lid || "";
  const minhas = ctx.regras.filter((r) => regraValendo(r, agora) && regraBate(r, telefone, lid));
  for (const nivel of [ctx.grupo, ""]) {
    const doNivel = minhas.filter((r) => r.grupo === nivel);
    const onde = nivel ? "deste grupo" : "global";
    const negra = doNivel.find((r) => r.tipo === "negro");
    if (negra) return { veredito: "bloqueado", motivo: `Blacklist ${onde}${negra.motivo ? `: ${negra.motivo}` : ""}` };
    if (doNivel.length) return { veredito: "oficial", motivo: `Whitelist ${onde}` };
  }
  const filtro = ctx.ddiGrupo ?? ctx.ddiGlobal;
  if (filtro.modo === "desligado" || filtro.ddis.length === 0) return { veredito: "liberado", motivo: "" };
  if (!telefone) return { veredito: "pendente", motivo: "Sem telefone (so LID): nao da pra checar o DDI" };
  const ddi = ddiDe(telefone);
  const naLista = filtro.ddis.includes(ddi);
  if (filtro.modo === "bloquear" && naLista) return { veredito: "bloqueado", motivo: `DDI ${ddi} bloqueado` };
  if (filtro.modo === "permitir" && !naLista) return { veredito: "bloqueado", motivo: `DDI ${ddi} fora da lista permitida` };
  return { veredito: "liberado", motivo: "" };
}

// ---------- Anti-raid ----------

export interface ConfigPico {
  /** X entradas em `minutos`. */
  entradas: number;
  minutos: number;
  /** Y estrangeiros espalhados em pelo menos `grupos` grupos. */
  estrangeiros: number;
  grupos: number;
}

export function analisarPico(
  lista: Array<{ em: string; grupo: string; ddi: string }>,
  cfg: ConfigPico,
  agora = Date.now()
): { motivo: string; grupos: string[] } | null {
  const recentes = lista.filter((e) => agora - Date.parse(e.em) <= cfg.minutos * 60_000);
  if (cfg.entradas > 0 && recentes.length >= cfg.entradas) {
    return {
      motivo: `${recentes.length} entradas em ${cfg.minutos} min`,
      grupos: [...new Set(recentes.map((e) => e.grupo))],
    };
  }
  const fora = recentes.filter((e) => e.ddi && e.ddi !== "+55");
  const gruposFora = [...new Set(fora.map((e) => e.grupo))];
  if (cfg.estrangeiros > 0 && fora.length >= cfg.estrangeiros && gruposFora.length >= cfg.grupos) {
    return { motivo: `${fora.length} estrangeiros em ${gruposFora.length} grupos em ${cfg.minutos} min`, grupos: gruposFora };
  }
  return null;
}

// ---------- Fila de acoes ----------

/** Atraso aleatorio entre um grupo e outro, em ms. */
export function sorteiaAtraso(minSeg: number, maxSeg: number, rand: () => number = Math.random): number {
  const a = Math.min(minSeg, maxSeg) * 1000;
  const b = Math.max(minSeg, maxSeg) * 1000;
  return Math.round(a + rand() * (b - a));
}

export function esperaRetry(tentativa: number): number {
  return 5000 * 3 ** Math.max(0, tentativa - 1);
}

/** Erro que nao adianta tentar de novo. */
export function erroDefinitivo(msg: string): boolean {
  return /not-authorized|forbidden|item-not-found|nao e admin|não é admin|nao suportad/i.test(msg);
}
