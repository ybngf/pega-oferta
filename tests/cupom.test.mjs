// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { extrairCupom } from "../src/lib/cupom.ts";

test("cupom com codigo continua sendo o codigo", () => {
  assert.equal(extrairCupom("Cupom: MELIUM\nPor R$ 295"), "MELIUM");
});

for (const texto of [
  "Por R$ 531 com cupom",
  "Ative o cupom na página\nPor R$ 531",
  "Marque os cupons antes de comprar",
  "🎟️ Resgate o cupom abaixo do preço",
]) {
  test(`cupom sem codigo vira aviso: ${texto.replace(/\n/g, " / ")}`, () => {
    assert.equal(extrairCupom(texto), "ative na página");
  });
}

for (const texto of ["Por R$ 99", "Sem cupom, por R$ 99", "Não precisa de cupom", "Mais cupons no nosso grupo: https://t.me/x", "Entre no grupo de cupom"]) {
  test(`nao inventa cupom: ${texto}`, () => {
    assert.equal(extrairCupom(texto), "");
  });
}
