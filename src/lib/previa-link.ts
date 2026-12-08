/**
 * Previa dos nossos links no WhatsApp, X e afins. Os robos que montam a previa recebem uma
 * pagina com titulo e imagem; quem clica continua indo direto para o destino.
 */

const ROBO_DE_PREVIA =
  /^WhatsApp\/|facebookexternalhit|Facebot|Twitterbot|TelegramBot|Slackbot|Discordbot|LinkedInBot|SkypeUriPreview|Pinterestbot/i;

export const CAPA_PADRAO = "/og-bugalerta.png";

export function ehRoboDePrevia(userAgent: string | null | undefined): boolean {
  return ROBO_DE_PREVIA.test(userAgent || "");
}

export function enderecoPublico(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/[/]+$/, "");
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function paginaDePrevia(p: { titulo: string; descricao: string; imagem: string; caminho: string }): Response {
  const url = `${enderecoPublico()}${p.caminho}`;
  const meta = (atributo: "property" | "name", chave: string, valor: string) =>
    `<meta ${atributo}="${chave}" content="${esc(valor)}">`;
  const html = [
    "<!doctype html>",
    '<html lang="pt-BR"><head><meta charset="utf-8">',
    `<title>${esc(p.titulo)}</title>`,
    meta("name", "description", p.descricao),
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", "BugAlerta Ofertas"),
    meta("property", "og:title", p.titulo),
    meta("property", "og:description", p.descricao),
    meta("property", "og:url", url),
    meta("property", "og:image", p.imagem),
    meta("property", "og:image:secure_url", p.imagem),
    meta("property", "og:image:width", "1200"),
    meta("property", "og:image:height", "630"),
    meta("property", "og:image:alt", p.titulo),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:site", "@bugalerta"),
    meta("name", "twitter:title", p.titulo),
    meta("name", "twitter:description", p.descricao),
    meta("name", "twitter:image", p.imagem),
    `</head><body><a href="${esc(url)}">${esc(p.titulo)}</a></body></html>`,
  ].join("\n");
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", vary: "User-Agent" },
  });
}

/** Previa de uma oferta: titulo, preco e a foto ajustada para o formato das redes. */
export function previaDaOferta(
  oferta: { id: string; titulo: string; preco: number },
  caminho: string
): Response {
  const preco = oferta.preco > 0 ? `Por R$ ${oferta.preco.toFixed(2).replace(".", ",")}. ` : "";
  return paginaDePrevia({
    titulo: oferta.titulo,
    descricao: `${preco}Oferta no BugAlerta Ofertas. Preço e estoque podem mudar.`,
    imagem: `${enderecoPublico()}/og/${encodeURIComponent(oferta.id)}`,
    caminho,
  });
}
