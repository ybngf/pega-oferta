// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { produtoDoHtmlDaVitrineML } from "../src/lib/vitrine-ml.ts";

// Como vem a vitrine /social/<perfil>: o card em destaque primeiro, depois o carrossel de recomendacoes
const card = (url) => `{"unique_id":"x","metadata":{"id":"MLB1","url":"${url}","url_params":"?a=1"}}`;
const vitrine = (destaque, ...carrossel) =>
  `{"id":"card-featured","polycards":[${card(destaque)}]},{"polycards":[${carrossel.map(card).join(",")}]}`.replace(/\//g, "\u002F");

const PHILIPS = "www.mercadolivre.com.br/monitor-gamer-philips-24/p/MLB45479238";

for (const [formato, url] of [
  ["/up/MLBU", "www.mercadolivre.com.br/monitor-portatil-156-tela-externa/up/MLBU2939238991"],
  ["/p/MLB", "www.mercadolivre.com.br/monitor-portatil-156/p/MLB62751919"],
  ["produto.../MLB-", "produto.mercadolivre.com.br/MLB-3948501419-monitor-portatil-_JM"],
]) {
  test(`pega o produto em destaque no formato ${formato}`, () => {
    assert.equal(produtoDoHtmlDaVitrineML(vitrine(url, PHILIPS)), `https://${url}`);
  });
}

test("destaque que nao e pagina de produto: nao pega um do carrossel", () => {
  assert.equal(produtoDoHtmlDaVitrineML(vitrine("www.mercadolivre.com.br/ofertas", PHILIPS)), null);
});

test("sem card em destaque: nao chuta", () => {
  assert.equal(produtoDoHtmlDaVitrineML(card(PHILIPS)), null);
});
