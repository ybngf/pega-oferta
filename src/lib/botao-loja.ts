/**
 * Pagina intermediaria de agregador (ex.: Promos Uteis) em que o link da loja fica so no botao,
 * como link curto (link.amazon, meli.la...). Sem dependencias para poder ser testado direto
 * (tests/botao-loja.test.mjs).
 */

const LINK_CURTO_DE_LOJA =
  /\bhref=["'](https?:\/\/(?:www\.)?(?:link\.amazon|amzn\.to|a\.co|meli\.la|mercadoli[vb]re\.com(?:\.br)?\/sec|shope\.ee|shp\.ee|s\.shopee\.com\.br|s\.click\.aliexpress\.com|(?:www\.)?awin1\.com(?=\/cread\.php))\/[^"'\s<>]+)["']/gi;

/** O link curto de loja da pagina, so quando ha UM (com mais de um nao da pra saber qual e o produto). */
export function linkCurtoDeLojaNaPagina(html: string): string | null {
  const achados = new Set<string>();
  for (const m of html.matchAll(LINK_CURTO_DE_LOJA)) achados.add(m[1].replace(/&amp;/g, "&"));
  return achados.size === 1 ? Array.from(achados)[0] : null;
}
