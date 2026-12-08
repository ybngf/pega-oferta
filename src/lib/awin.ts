/**
 * Lojas vendidas pela Awin. So entra loja em que o dono e afiliado, com o numero dela (awinmid)
 * conferido: numero errado manda a comissao embora. Sem dependencias para ser testado direto
 * (tests/awin.test.mjs).
 */

export interface LojaAwin {
  nome: string;
  dominio: string;
  mid: string;
}

/**
 * Vazia ate a Awin aprovar a conta em algum programa: link sem aprovacao nao paga comissao.
 * Para ligar a Nike depois da aprovacao: { nome: "Nike", dominio: "nike.com.br", mid: "17652" }
 */
export const LOJAS_AWIN: readonly LojaAwin[] = [];

/** Parametros de rastreio de quem divulgou antes. O resto (cor, tamanho) e do produto. */
const RASTREIO = /^(utm_|aw|sv|gclid$|fbclid$|srsltid$|clickref$|gbraid$|wbraid$)/i;

function lerUrl(valor: string | null | undefined): URL | null {
  try {
    const u = new URL((valor || "").trim());
    return /^https?:$/.test(u.protocol) ? u : null;
  } catch {
    return null;
  }
}

/** A pagina e de uma loja da Awin? */
export function lojaAwinDoProduto(url: string | null | undefined, lojas = LOJAS_AWIN): LojaAwin | null {
  const host = lerUrl(url)?.hostname.toLowerCase();
  if (!host) return null;
  return lojas.find((l) => host === l.dominio || host.endsWith(`.${l.dominio}`)) || null;
}

/** Link da Awin para o produto com o Publisher ID informado, ou null se nao der para montar. */
export function linkAwin(urlProduto: string, publisher: string | null | undefined, lojas = LOJAS_AWIN): string | null {
  const loja = lojaAwinDoProduto(urlProduto, lojas);
  const id = (publisher || "").replace(/\D/g, "");
  const produto = lerUrl(urlProduto);
  if (!loja || !id || !produto) return null;
  for (const nome of Array.from(produto.searchParams.keys())) {
    if (RASTREIO.test(nome)) produto.searchParams.delete(nome);
  }
  produto.hash = "";
  return `https://www.awin1.com/cread.php?awinmid=${loja.mid}&awinaffid=${id}&ued=${encodeURIComponent(produto.toString())}`;
}

/** Link da Awin de uma loja conhecida, apontando para o site dela mesma. */
export function lojaDoLinkAwin(url: string | null | undefined, lojas = LOJAS_AWIN): LojaAwin | null {
  const u = lerUrl(url);
  if (!u || !/^(www\.)?awin1\.com$/i.test(u.hostname) || u.pathname !== "/cread.php") return null;
  const loja = lojaAwinDoProduto(u.searchParams.get("ued"), lojas);
  return loja && loja.mid === u.searchParams.get("awinmid") ? loja : null;
}

export function publisherDoLinkAwin(url: string | null | undefined): string {
  return lerUrl(url)?.searchParams.get("awinaffid") || "";
}
