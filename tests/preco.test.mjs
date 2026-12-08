// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { extrairPrecos } from "../src/lib/preco.ts";

/** [mensagem, preco, precoAntigo] */
const casos = [
  // v1.2.3: parcela nao e preco
  ["R$ 199,90 ou 10x de R$ 19,99", 199.9, null],
  ["De R$ 299,90 por R$ 199,90", 199.9, 299.9],

  // v1.2.4: "frete gratis" nao leva o preco junto
  ["Frete grátis por R$ 99,90", 99.9, null],
  ["Frete grátis! Apenas R$ 49,90", 49.9, null],
  ["De R$ 199,90 com frete grátis por R$ 99,90", 99.9, 199.9],
  ["Fone R$ 99,90 frete grátis", 99.9, null],

  // Valor colado no frete continua sendo frete
  ["Fone R$ 99,90 + frete R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete: R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete de R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete - R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete fixo R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete sai por R$ 12,00", 99.9, null],

  // Relato do Robson (1.2.4): palavras entre "frete" e o valor
  ["Fone R$ 99,90 + frete a partir de R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 (frete para SP R$ 15,00)", 99.9, null],
  ["Fone R$ 99,90 + frete por R$ 12,00", 99.9, null],

  // Relato do Robson (1.2.4): preco na linha de baixo
  ["Fone com frete\nR$ 99,90", 99.9, null],
  ["Fone com frete grátis\nR$ 99,90", 99.9, null],

  // Pontuacao ou frete incluso no meio: o valor e o preco
  ["Frete rápido, por apenas R$ 99,90", 99.9, null],
  ["Fone com frete incluso R$ 99,90", 99.9, null],
  ["Frete grátis | Fone R$ 79,90", 79.9, null],

  // Minimo de compra do frete gratis nao e preco
  ["Fone R$ 59,90 (frete grátis acima de R$ 79)", 59.9, null],

  // Valor do cupom/desconto nao e o preco (caso do perfume publicado por R$ 5)
  ["Perfume R$ 189,90\nUse o cupom de R$ 5: PELEILUMINADA", 189.9, null],
  ["Perfume R$ 189,90\nCupom R$ 5 OFF: PELEILUMINADA", 189.9, null],
  ["Perfume R$ 189,90 *R$ 5* off no app", 189.9, null],
  ["Perfume R$ 189,90 + R$ 5,00 de desconto no cupom", 189.9, null],
  ["Perfume R$ 189,90 com desconto de R$ 20", 189.9, null],
  ["Perfume R$ 189,90 e ganhe R$ 10 de cashback", 189.9, null],
  ["Perfume por 189\nCupom R$ 5 OFF", 0, null],
  ["De R$ 250 por R$ 189,90 com R$ 20 OFF", 189.9, 250],

  // Preco com cupom continua sendo preco
  ["Perfume com cupom: R$ 159,00", 159, null],
  ["Perfume no cupom por R$ 159", 159, null],
  ["Perfume R$ 159 com cupom", 159, null],
  ["Pacote R$ 99 Office 365", 99, null],
];

for (const [mensagem, preco, precoAntigo] of casos) {
  test(JSON.stringify(mensagem), () => {
    const r = extrairPrecos(mensagem);
    assert.equal(r.preco, preco);
    assert.equal(r.precoAntigo, precoAntigo);
  });
}
