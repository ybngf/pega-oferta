/**
 * Fonte "Shopee Ofertas": busca produtos na Open API de afiliados da Shopee (productOfferV2),
 * com filtros de desconto, vendas, nota e tipo de loja. Sem dependencias para poder ser testado
 * direto (tests/shopee-ofertas.test.mjs). A configuracao da fonte fica na propria URL dela.
 */

export const HOST_SHOPEE_OFERTAS = "open-api.affiliate.shopee.com.br";

export type OrdemShopee = "vendas" | "comissao" | "relevancia";
export type LojasShopee = "todas" | "boas" | "oficiais";

export interface ConfigShopee {
  /** Palavra-chave (vazio = os produtos mais bem colocados da Shopee). */
  q: string;
  ordem: OrdemShopee;
  descontoMin: number;
  vendasMin: number;
  notaMin: number;
  /** oficiais = so loja oficial; boas = oficial ou preferida; todas = qualquer. */
  lojas: LojasShopee;
}

export interface ProdutoShopee {
  id: string;
  titulo: string;
  preco: number;
  precoAntigo: number | null;
  desconto: number;
  vendas: number;
  nota: number;
  comissao: number;
  imagem: string;
  loja: string;
  /** shopType da Shopee: 1 = oficial, 2 = preferida. */
  tiposLoja: number[];
  linkProduto: string;
  linkAfiliado: string;
}

const ORDENS: Record<OrdemShopee, number> = { relevancia: 1, vendas: 2, comissao: 5 };

export function urlFonteShopee(cfg: ConfigShopee): string {
  const p = new URLSearchParams();
  if (cfg.q) p.set("q", cfg.q);
  p.set("ordem", cfg.ordem);
  p.set("desc", String(cfg.descontoMin));
  p.set("vendas", String(cfg.vendasMin));
  p.set("nota", String(cfg.notaMin));
  p.set("lojas", cfg.lojas);
  return `https://${HOST_SHOPEE_OFERTAS}/graphql?${p.toString()}`;
}

function numero(v: string | null, padrao: number): number {
  const n = Number(v);
  return v !== null && Number.isFinite(n) && n >= 0 ? n : padrao;
}

/** Devolve a configuracao se a URL e de uma fonte da Shopee; senao, null. */
export function lerUrlFonteShopee(url: string): ConfigShopee | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname.toLowerCase() !== HOST_SHOPEE_OFERTAS) return null;
  const ordem = u.searchParams.get("ordem");
  const lojas = u.searchParams.get("lojas");
  return {
    q: (u.searchParams.get("q") || "").trim(),
    ordem: ordem === "comissao" || ordem === "relevancia" ? ordem : "vendas",
    descontoMin: numero(u.searchParams.get("desc"), 0),
    vendasMin: numero(u.searchParams.get("vendas"), 0),
    notaMin: numero(u.searchParams.get("nota"), 0),
    lojas: lojas === "boas" || lojas === "oficiais" ? lojas : "todas",
  };
}

const CAMPOS =
  "itemId productName priceMin priceMax priceDiscountRate sales ratingStar commissionRate commission imageUrl shopName shopType productLink offerLink";

export function consultaProdutosShopee(cfg: ConfigShopee, pagina: number, limite: number): string {
  const palavra = cfg.q ? `keyword:${JSON.stringify(cfg.q)},` : "";
  return `{productOfferV2(${palavra}sortType:${ORDENS[cfg.ordem]},page:${pagina},limit:${limite}){nodes{${CAMPOS}}}}`;
}

interface NoShopee {
  itemId?: number | string;
  productName?: string;
  priceMin?: string | number;
  priceDiscountRate?: number | string;
  sales?: number | string;
  ratingStar?: string | number;
  commission?: string | number;
  imageUrl?: string;
  shopName?: string;
  shopType?: number[];
  productLink?: string;
  offerLink?: string;
}

/** Produtos da resposta da API. Sem preco ou sem link de afiliado, nao e oferta: fica de fora. */
export function lerProdutosShopee(data: unknown): ProdutoShopee[] {
  const nos = (data as { productOfferV2?: { nodes?: NoShopee[] } } | null)?.productOfferV2?.nodes;
  if (!Array.isArray(nos)) return [];
  const saida: ProdutoShopee[] = [];
  for (const n of nos) {
    const preco = Number(n.priceMin) || 0;
    const linkAfiliado = (n.offerLink || "").trim();
    const linkProduto = (n.productLink || "").trim();
    const titulo = (n.productName || "").trim();
    if (!n.itemId || !titulo || preco <= 0 || !linkAfiliado || !linkProduto) continue;
    const desconto = Math.max(0, Math.min(95, Math.round(Number(n.priceDiscountRate) || 0)));
    saida.push({
      id: String(n.itemId),
      titulo,
      preco,
      precoAntigo: desconto > 0 ? Math.round((preco / (1 - desconto / 100)) * 100) / 100 : null,
      desconto,
      vendas: Number(n.sales) || 0,
      nota: Number(n.ratingStar) || 0,
      comissao: Number(n.commission) || 0,
      imagem: n.imageUrl || "",
      loja: n.shopName || "",
      tiposLoja: Array.isArray(n.shopType) ? n.shopType : [],
      linkProduto,
      linkAfiliado,
    });
  }
  return saida;
}

export function passaNosFiltrosShopee(p: ProdutoShopee, cfg: ConfigShopee): boolean {
  if (p.desconto < cfg.descontoMin) return false;
  if (p.vendas < cfg.vendasMin) return false;
  if (p.nota < cfg.notaMin) return false;
  if (cfg.lojas === "oficiais") return p.tiposLoja.includes(1);
  if (cfg.lojas === "boas") return p.tiposLoja.includes(1) || p.tiposLoja.includes(2);
  return true;
}
