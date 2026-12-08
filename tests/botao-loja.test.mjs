// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkCurtoDeLojaNaPagina } from "../src/lib/botao-loja.ts";

// Como e a pagina do Promos Uteis: o link da loja fica so no botao
const pagina = (botao) => `
  <a href="https://promosute.is/wpp" class="btn">Entrar no grupo</a>
  <a href="${botao}" target="_blank" class="btn_ir_para_loja">Ir para a loja</a>
  <a href="https://t.me/promosuteis">Telegram</a>
  <a href="${botao}" target="_blank" class="btn_ir_para_loja">Ir para a loja</a>`;

for (const link of [
  "https://link.amazon/B0j62jzDo",
  "https://amzn.to/3abcDEF",
  "https://meli.la/2i1EzZo",
  "https://mercadolivre.com/sec/1AbC2d",
  "https://s.shopee.com.br/9AbCdEf",
  "https://s.click.aliexpress.com/e/_DkAbC1",
]) {
  test(`acha o botao ${link}`, () => {
    assert.equal(linkCurtoDeLojaNaPagina(pagina(link)), link);
  });
}

test("dois produtos diferentes na pagina: nao chuta", () => {
  const html = pagina("https://meli.la/2i1EzZo") + pagina("https://amzn.to/3abcDEF");
  assert.equal(linkCurtoDeLojaNaPagina(html), null);
});

test("sem link curto de loja nao inventa", () => {
  assert.equal(linkCurtoDeLojaNaPagina(pagina("https://www.nike.com.br/tenis")), null);
  assert.equal(linkCurtoDeLojaNaPagina(pagina("https://meli.la.golpe.com/abc")), null);
});
