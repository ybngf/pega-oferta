/**
 * Cupom de marcar na pagina da loja (sem codigo): o preco anunciado so vale com ele. Vai no campo
 * cupom no lugar do codigo; nao entra no radar de cupons nem conta como oferta quando nao ha preco.
 */
export const CUPOM_NA_PAGINA = "ative na página";

/** A mensagem diz que o preco depende de um cupom? Propaganda de grupo de cupons nao conta. */
function falaDeCupomDaOferta(texto: string): boolean {
  return texto.split(/\n/).some((linha) => {
    if (/\b(sem|n[aã]o precisa de)\s+cupo(m|ns)\b|\b(grupo|canal)\b/i.test(linha)) return false;
    return /\bcupom\b|\b(ative|ativar|resgate|resgatar|aplique|aplicar|marque|marcar|selecione)\b.{0,30}\bcupons\b/i.test(linha);
  });
}

/** Palavras que aparecem depois de "cupom"/"codigo" e nunca sao o codigo. */
const NAO_E_CUPOM = new Set([
  "DE", "DO", "DA", "POR", "PARA", "COM", "LINK", "LOJA", "OFERTA", "GRATIS", "ABAIXO", "ACIMA", "AQUI",
  "AGORA", "HOJE", "NO", "NA", "EXCLUSIVO", "EXCLUSIVA", "PROMOCIONAL", "DESCONTO", "DISPONIVEL", "VALIDO",
  "ATIVO", "APLICADO", "AUTOMATICO", "CARRINHO", "SITE", "APP", "PAGINA", "PRODUTO", "FRETE", "CUPOM",
  "CUPONS", "CODIGO", "NOVO", "NOVA", "SECRETO", "SECRETA", "ESPECIAL", "MELI", "SHOPEE", "AMAZON",
]);

/**
 * O texto capturado tem cara de codigo de cupom? Codigo de verdade e escrito em maiusculas ou tem
 * numero (MELI20, VALE10). "use o cupom abaixo" nao vira o cupom ABAIXO.
 */
export function pareceCodigoCupom(bruto: string): boolean {
  const c = (bruto || "").trim();
  if (c.length < 4 || c.length > 22) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(c)) return false;
  if (NAO_E_CUPOM.has(c.toUpperCase())) return false;
  return /\d/.test(c) || c === c.toUpperCase();
}

export function extrairCupom(texto: string): string {
  const semUrls = texto.replace(/https?:\/\/\S+/gi, " ");
  const padroes = [
    /\b(?:cupom|c[oó]digo|use\s+o\s+cupom|aplicar)\s*[:\-]?\s*[`"'*]?([A-Za-z0-9_-]{4,22})[`"'*]?/gi,
    /🏷️?\s*(?:cupom:?\s*)?[`*]?([A-Z0-9]{5,18})\b/g,
  ];
  for (const r of padroes) {
    for (const m of semUrls.matchAll(r)) {
      if (m[1] && pareceCodigoCupom(m[1])) return m[1].toUpperCase();
    }
  }
  // Falou de cupom e tem um codigo em maiusculas com numero na mensagem (ex.: "codigo promocional VALE10")
  if (/\b(?:cupom|c[oó]digo)\b/i.test(semUrls)) {
    const m = semUrls.match(/\b([A-Z]{2,}\d+[A-Z0-9]*)\b/);
    if (m && pareceCodigoCupom(m[1])) return m[1];
  }
  return falaDeCupomDaOferta(semUrls) ? CUPOM_NA_PAGINA : "";
}
