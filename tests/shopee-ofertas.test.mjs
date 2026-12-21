// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  consultaProdutosShopee,
  lerProdutosShopee,
  lerUrlFonteShopee,
  passaNosFiltrosShopee,
  urlFonteShopee,
} from "../src/lib/shopee-ofertas.ts";

// Resposta real da API (productOfferV2), enxuta
const no = (extra = {}) => ({
  itemId: 53750943172,
  productName: "Jogo De Panelas 10 Peças Antiaderente",
  priceMin: "209.9",
  priceMax: "209.9",
  priceDiscountRate: 32,
  sales: 9001,
  ratingStar: "4.7",
  commissionRate: "0.09",
  commission: "18.891",
  imageUrl: "https://cf.shopee.com.br/file/x",
  shopName: "ARARAS ONLINE",
  shopType: [1],
  productLink: "https://shopee.com.br/product/1/53750943172",
  offerLink: "https://s.shopee.com.br/AbCd",
  ...extra,
});

test("a configuracao da fonte vai e volta pela URL", () => {
  const cfg = { q: "air fryer", ordem: "comissao", descontoMin: 30, vendasMin: 500, notaMin: 4.5, lojas: "boas" };
  assert.deepEqual(lerUrlFonteShopee(urlFonteShopee(cfg)), cfg);
});

test("URL que nao e da API da Shopee nao e fonte da Shopee", () => {
  assert.equal(lerUrlFonteShopee("https://www.promobit.com.br/"), null);
});

test("URL sem filtros usa os padroes", () => {
  const cfg = lerUrlFonteShopee("https://open-api.affiliate.shopee.com.br/graphql");
  assert.deepEqual(cfg, { q: "", ordem: "vendas", descontoMin: 0, vendasMin: 0, notaMin: 0, lojas: "todas" });
});

test("le preco, desconto e preco antigo do produto", () => {
  const [p] = lerProdutosShopee({ productOfferV2: { nodes: [no()] } });
  assert.equal(p.id, "53750943172");
  assert.equal(p.preco, 209.9);
  assert.equal(p.desconto, 32);
  assert.equal(p.precoAntigo, 308.68); // 209,90 / (1 - 0,32)
  assert.equal(p.vendas, 9001);
  assert.equal(p.nota, 4.7);
  assert.equal(p.linkAfiliado, "https://s.shopee.com.br/AbCd");
});

test("sem desconto, nao inventa preco antigo; com variacoes, vale o menor preco", () => {
  const [p] = lerProdutosShopee({ productOfferV2: { nodes: [no({ priceDiscountRate: 0, priceMin: "11.99", priceMax: "49.99" })] } });
  assert.equal(p.preco, 11.99);
  assert.equal(p.precoAntigo, null);
});

test("produto sem preco ou sem link de afiliado e descartado na leitura", () => {
  const nos = [no({ priceMin: "0" }), no({ offerLink: "" }), no()];
  assert.equal(lerProdutosShopee({ productOfferV2: { nodes: nos } }).length, 1);
});

test("resposta vazia ou torta nao quebra", () => {
  assert.deepEqual(lerProdutosShopee(null), []);
  assert.deepEqual(lerProdutosShopee({}), []);
});

const base = { q: "", ordem: "vendas", descontoMin: 0, vendasMin: 0, notaMin: 0, lojas: "todas" };
const [prod] = lerProdutosShopee({ productOfferV2: { nodes: [no()] } });

test("filtros de desconto, vendas e nota", () => {
  assert.equal(passaNosFiltrosShopee(prod, { ...base, descontoMin: 30 }), true);
  assert.equal(passaNosFiltrosShopee(prod, { ...base, descontoMin: 40 }), false);
  assert.equal(passaNosFiltrosShopee(prod, { ...base, vendasMin: 10000 }), false);
  assert.equal(passaNosFiltrosShopee(prod, { ...base, notaMin: 4.8 }), false);
});

test("filtro de tipo de loja: oficial (1), oficial ou preferida (1 ou 2), qualquer", () => {
  const oficial = lerProdutosShopee({ productOfferV2: { nodes: [no({ shopType: [1] })] } })[0];
  const preferida = lerProdutosShopee({ productOfferV2: { nodes: [no({ shopType: [2] })] } })[0];
  const comum = lerProdutosShopee({ productOfferV2: { nodes: [no({ shopType: [] })] } })[0];
  const ok = (p, lojas) => passaNosFiltrosShopee(p, { ...base, lojas });
  assert.deepEqual([ok(oficial, "oficiais"), ok(preferida, "oficiais"), ok(comum, "oficiais")], [true, false, false]);
  assert.deepEqual([ok(oficial, "boas"), ok(preferida, "boas"), ok(comum, "boas")], [true, true, false]);
  assert.deepEqual([ok(oficial, "todas"), ok(preferida, "todas"), ok(comum, "todas")], [true, true, true]);
});

test("a consulta leva a palavra-chave, a ordem e a pagina; aspas e barras nao quebram", () => {
  const q = consultaProdutosShopee({ ...base, q: 'fone "bluetooth" \\x', ordem: "comissao" }, 2, 50);
  assert.match(q, /productOfferV2\(/);
  assert.match(q, /keyword:"fone \\"bluetooth\\" \\\\x"/);
  assert.match(q, /sortType:5/);
  assert.match(q, /page:2,limit:50/);
  assert.doesNotMatch(consultaProdutosShopee(base, 1, 50), /keyword/);
});
