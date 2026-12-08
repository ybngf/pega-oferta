// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { LOJAS_AWIN, linkAwin, lojaAwinDoProduto, lojaDoLinkAwin, publisherDoLinkAwin } from "../src/lib/awin.ts";
import { linkCurtoDeLojaNaPagina } from "../src/lib/botao-loja.ts";

const EU = "3177552";
// Loja de exemplo para testar a montagem do link, esteja ela ligada ou nao
const NIKE = [{ nome: "Nike", dominio: "nike.com.br", mid: "17652" }];
const SUJO =
  "https://www.nike.com.br/tenis-v2k-028491.html?cor=5E&aw_affid=1815782&awc=17652_1_abc&utm_source=Zanox&utm_campaign=OUTRO&gclid=x";

test("produto da Nike e reconhecido; outro site nao", () => {
  assert.equal(lojaAwinDoProduto(SUJO, NIKE)?.nome, "Nike");
  assert.equal(lojaAwinDoProduto("https://nike.com.br.golpe.com/x", NIKE), null);
  assert.equal(lojaAwinDoProduto("https://www.netshoes.com.br/p/x", NIKE), null);
});

test("monta o link da Awin com o meu codigo, sem o rastreio do outro", () => {
  const u = new URL(linkAwin(SUJO, EU, NIKE));
  assert.equal(u.hostname, "www.awin1.com");
  assert.equal(u.searchParams.get("awinmid"), "17652");
  assert.equal(u.searchParams.get("awinaffid"), EU);
  assert.equal(u.searchParams.get("ued"), "https://www.nike.com.br/tenis-v2k-028491.html?cor=5E");
});

test("sem codigo ou loja desconhecida nao monta link", () => {
  assert.equal(linkAwin(SUJO, "", NIKE), null);
  assert.equal(linkAwin("https://www.netshoes.com.br/p/x", EU, NIKE), null);
});

test("link da Awin: so vale loja conhecida com o destino certo", () => {
  const bom = linkAwin(SUJO, EU, NIKE);
  assert.equal(lojaDoLinkAwin(bom, NIKE)?.nome, "Nike");
  assert.equal(publisherDoLinkAwin(bom), EU);
  assert.equal(lojaDoLinkAwin(`${bom}&clickref=grupo1`, NIKE)?.nome, "Nike");
  assert.equal(lojaDoLinkAwin("https://www.awin1.com/cread.php?awinmid=17652&awinaffid=1&ued=https%3A%2F%2Fgolpe.com", NIKE), null);
  assert.equal(lojaDoLinkAwin("https://www.awin1.com/cread.php?awinmid=99&awinaffid=1&ued=https%3A%2F%2Fwww.nike.com.br%2Fx", NIKE), null);
});

test("botao da loja com link da Awin tambem e seguido", () => {
  const link = "https://www.awin1.com/cread.php?awinmid=17652&awinaffid=1815782&ued=https%3A%2F%2Fwww.nike.com.br%2Fx";
  assert.equal(linkCurtoDeLojaNaPagina(`<a href="${link.replace(/&/g, "&amp;")}" class="btn">Ir</a>`), link);
});

test("Nike desligada ate a Awin aprovar a conta: nao monta nem libera o link", () => {
  assert.equal(LOJAS_AWIN.some((l) => l.dominio === "nike.com.br"), false);
  assert.equal(linkAwin(SUJO, EU), null);
  assert.equal(lojaDoLinkAwin(linkAwin(SUJO, EU, NIKE)), null);
});
