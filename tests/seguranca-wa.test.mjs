// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { conteudoDaMensagem, ehAdmin } from "../servicos/whatsapp/src/puro.ts";

test("olheira: texto e midia contam, inclusive embrulhados em mensagem temporaria", () => {
  assert.deepEqual(conteudoDaMensagem({ conversation: "oi" }), { tipo: "", texto: "oi" });
  assert.deepEqual(conteudoDaMensagem({ imageMessage: { caption: "veja" } }), { tipo: "imageMessage", texto: "veja" });
  assert.equal(conteudoDaMensagem({ ephemeralMessage: { message: { extendedTextMessage: { text: "x" } } } }).texto, "x");
  assert.equal(conteudoDaMensagem({ viewOnceMessageV2: { message: { videoMessage: {} } } }).tipo, "videoMessage");
  // a chave de grupo costuma vir junto do conteudo de verdade
  assert.equal(conteudoDaMensagem({ senderKeyDistributionMessage: {}, conversation: "oi" }).texto, "oi");
});

test("olheira: reacao, voto e mensagem de sistema nao viram incidente", () => {
  for (const m of [null, {}, { reactionMessage: {} }, { protocolMessage: {} }, { senderKeyDistributionMessage: {} }, { pollUpdateMessage: {} }]) {
    assert.equal(conteudoDaMensagem(m), null, JSON.stringify(m));
  }
});

test("admin: casa por qualquer um dos ids do participante (LID ou telefone)", () => {
  const participantes = [
    { id: "111@lid", phoneNumber: "5511988887777@s.whatsapp.net", admin: "admin" },
    { id: "222@lid", admin: null },
  ];
  assert.ok(ehAdmin(participantes, ["5511988887777:4@s.whatsapp.net"]));
  assert.ok(ehAdmin(participantes, ["111:9@lid"]));
  assert.equal(ehAdmin(participantes, ["222@lid"]), false);
  assert.equal(ehAdmin(participantes, ["", undefined]), false);
});
