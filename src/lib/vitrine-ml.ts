/**
 * Link de afiliado do ML (meli.la, mercadolivre.com/sec) de outra pessoa abre a VITRINE dela
 * (/social/<perfil>?matt_tool=<tag dela>), nao o produto. A vitrine traz o produto em destaque
 * no card "card-featured": pega o link limpo do produto, sem a tag de ninguem.
 */
export function produtoDoHtmlDaVitrineML(htmlBruto: string): string | null {
  const html = htmlBruto.replace(/\\u002F/gi, "/");
  // So o card "card-featured" diz qual produto o link divulga. Sem ele (produto acabou, link
  // de vitrine geral), NAO chuta: o carrossel da vitrine muda a cada acesso e mandaria o produto errado.
  const inicio = html.indexOf('"id":"card-featured"');
  if (inicio < 0) return null;
  // O primeiro "url" depois dele e o do proprio destaque. Se nao for pagina de produto, NAO procura
  // mais adiante: os proximos sao do carrossel de recomendacoes (outros produtos).
  const m = html.slice(inicio).match(/"url":"(?:https?:\/\/)?((?:www|produto)\.mercadolivre\.com\.br\/[^"?#]*)/i);
  if (!m || !/\/p\/MLB\d+|\/up\/MLBU\d+|\.br\/MLB-\d+/i.test(m[1])) return null;
  return `https://${m[1]}`;
}
