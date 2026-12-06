import { getDbV3 } from "@/lib/db-v3";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";

/**
 * Mantem `membros_atuais` dos grupos em cascata igual ao numero real de participantes
 * no WhatsApp. Sem isso o link nunca percebe que um grupo encheu e continua mandando
 * gente para ele.
 *
 * Como funciona: o servico do WhatsApp lista os grupos (jid + participantes) e gera o
 * codigo de convite de cada grupo onde somos admin. Casamos o codigo com o link
 * cadastrado na cascata e gravamos a contagem.
 */

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
const INTERVALO_MIN_MS = 60_000; // nao consulta o WhatsApp mais de 1x por minuto
const VALIDADE_CODIGOS_MS = 6 * 60 * 60_000; // codigo de convite muda raramente

type Estado = {
  __cascataSync?: Promise<number> | null;
  __cascataSyncEm?: number;
  __cascataCodigos?: { jid: string; codigo: string; em: number }[];
};
const g = globalThis as typeof globalThis & Estado;

type GrupoWa = { jid: string; participantes: number; souAdmin?: boolean; instancia?: string };

export function codigoDoConvite(link: string): string {
  const m = /chat\.whatsapp\.com\/([A-Za-z0-9]+)/.exec(link || "");
  return m ? m[1]! : "";
}

async function buscar(caminho: string, ms = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(`${WA_URL}${caminho}`, {
      headers: cabecalhosWhatsapp(),
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }
}

async function rodar(): Promise<number> {
  const db = getDbV3();
  const linhas = db
    .prepare("SELECT id, link_convite, membros_atuais FROM grupos_cascata")
    .all() as unknown as { id: string; link_convite: string; membros_atuais: number }[];
  const codigosUsados = new Set(linhas.map((l) => codigoDoConvite(l.link_convite)).filter(Boolean));
  if (codigosUsados.size === 0) return 0;

  const resGrupos = await buscar("/grupos?forcar=1");
  if (!resGrupos.ok) return 0;
  const grupos = ((await resGrupos.json()) as { grupos?: GrupoWa[] }).grupos || [];
  if (grupos.length === 0) return 0;
  const porJid = new Map(grupos.map((x) => [x.jid, x]));

  // Codigos de convite: so refaz o que esta vencido, ou grupos que ainda nao conhecemos
  const agora = Date.now();
  const conhecidos = (g.__cascataCodigos || []).filter(
    (c) => agora - c.em < VALIDADE_CODIGOS_MS && porJid.has(c.jid)
  );
  const jidsConhecidos = new Set(conhecidos.map((c) => c.jid));
  for (const gr of grupos) {
    if (jidsConhecidos.has(gr.jid) || gr.souAdmin === false) continue;
    try {
      const qs = new URLSearchParams({ jid: gr.jid });
      if (gr.instancia) qs.set("instancia", gr.instancia);
      const r = await buscar(`/convite?${qs.toString()}`, 6000);
      if (!r.ok) continue;
      const codigo = codigoDoConvite(((await r.json()) as { link?: string }).link || "");
      if (codigo) conhecidos.push({ jid: gr.jid, codigo, em: agora });
    } catch {
      /* grupo sem permissao ou timeout: tenta de novo na proxima rodada */
    }
  }
  g.__cascataCodigos = conhecidos;

  const jidPorCodigo = new Map(conhecidos.map((c) => [c.codigo, c.jid]));
  const atualizar = db.prepare("UPDATE grupos_cascata SET membros_atuais = ? WHERE id = ?");
  let alterados = 0;
  for (const l of linhas) {
    const jid = jidPorCodigo.get(codigoDoConvite(l.link_convite));
    const gr = jid ? porJid.get(jid) : undefined;
    if (!gr || !Number.isFinite(gr.participantes)) continue;
    if (gr.participantes !== l.membros_atuais) {
      atualizar.run(gr.participantes, l.id);
      alterados++;
    }
  }
  return alterados;
}

/**
 * Atualiza a contagem de membros dos grupos em cascata. Chamadas seguidas dentro de 1 minuto
 * reaproveitam o resultado; `forcar` ignora essa espera (botao Sincronizar).
 * Nunca lanca erro: se o WhatsApp estiver fora, mantem a contagem que ja existe.
 */
export async function sincronizarMembrosCascata(forcar = false): Promise<number> {
  if (g.__cascataSync) return g.__cascataSync;
  if (!forcar && g.__cascataSyncEm && Date.now() - g.__cascataSyncEm < INTERVALO_MIN_MS) return 0;
  g.__cascataSync = rodar()
    .catch(() => 0)
    .finally(() => {
      g.__cascataSyncEm = Date.now();
      g.__cascataSync = null;
    });
  return g.__cascataSync;
}
