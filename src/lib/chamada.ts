/**
 * Alguns grupos abrem o anuncio com uma piada em CAIXA ALTA e so depois vem o nome do produto.
 * Aqui os dois sao separados: a piada vira a "chamada" e o produto vira o titulo.
 */

const NAO_E_PRODUTO =
  /^(de\s+r\$|por\s|r\$|cupom|use\s|compre|link|loja|frete|menor|aproveit|corre|clique|pegue|acesse|em at[eé]|ou\s|\d+x\b|parcel|[àa]\s+vista|v[aá]lid|promo|oferta|grupo|entre\s|siga|compartilh|vendid|resgat|ative|aplique|selecione|an[uú]ncio)/i;

function limpar(linha: string): string {
  return linha
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[️‍]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const temLetra = (l: string) => /\p{L}/u.test(l);
const caixaAlta = (l: string) => temLetra(l) && !/\p{Ll}/u.test(l);

export function separarChamada(texto: string): { chamada: string; produto: string } {
  const nada = { chamada: "", produto: "" };
  const linhas = (texto || "").split(/\r?\n/).map(limpar).filter((l) => l.length >= 3 && temLetra(l));
  const [primeira, segunda] = linhas;
  if (!primeira || !segunda) return nada;
  if (!caixaAlta(primeira) || /R\$|cupom/i.test(primeira)) return nada;
  if (segunda.length < 12 || !/\p{Ll}/u.test(segunda) || NAO_E_PRODUTO.test(segunda)) return nada;
  const produto = segunda.replace(/\s*(?:de\s+|por\s+)?R\$\s*[\d.,]+.*$/i, "").trim();
  if (produto.length < 12) return nada;
  return { chamada: primeira.slice(0, 140), produto: produto.slice(0, 140) };
}
