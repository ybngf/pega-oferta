// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analisarPico,
  avaliarPessoa,
  ddiDe,
  erroDefinitivo,
  esperaRetry,
  lerDdis,
  lerTelefones,
  mesmoTelefone,
  normalizarTelefone,
  sorteiaAtraso,
  telefoneDoJid,
  lidDoJid,
} from "../src/lib/seguranca-regras.ts";

const AGORA = Date.parse("2026-01-10T12:00:00Z");
const regra = (r) => ({ id: "r", tipo: "negro", grupo: "", telefone: "", lid: "", motivo: "", expira_em: "", ...r });
const ctx = (extra = {}) => ({ grupo: "g1@g.us", regras: [], ddiGlobal: { modo: "desligado", ddis: [] }, ddiGrupo: null, ...extra });

test("telefone: numero digitado sem DDI e tratado como Brasil", () => {
  assert.equal(normalizarTelefone("(11) 98888-7777"), "+5511988887777");
  assert.equal(normalizarTelefone("+234 803 123 4567"), "+2348031234567");
  assert.equal(normalizarTelefone("5511988887777"), "+5511988887777");
  assert.equal(normalizarTelefone("abc"), "");
});

test("telefone: celular BR sem o 9 vira o mesmo numero", () => {
  assert.equal(normalizarTelefone("+55 11 8888-7777"), "+5511988887777");
  assert.ok(mesmoTelefone("551188887777", "+55 (11) 98888-7777"));
});

test("telefone: fixo BR nao ganha o 9 e DDDs diferentes nao se confundem", () => {
  assert.equal(normalizarTelefone("+55 11 3333-4444"), "+551133334444");
  assert.equal(mesmoTelefone("+5511988887777", "+5521988887777"), false);
  assert.equal(mesmoTelefone("", ""), false);
});

test("DDI: reconhece codigos de 1, 2 e 3 digitos", () => {
  assert.equal(ddiDe("+12025550123"), "+1");
  assert.equal(ddiDe("+5511988887777"), "+55");
  assert.equal(ddiDe("+628123456789"), "+62");
  assert.equal(ddiDe("+2348031234567"), "+234");
  assert.equal(ddiDe(""), "");
  assert.deepEqual(lerDdis("+234, 62 ; +62\n abc"), ["+234", "+62"]);
});

test("JID: separa telefone de LID e ignora o sufixo do aparelho", () => {
  assert.equal(telefoneDoJid("5511988887777:12@s.whatsapp.net"), "+5511988887777");
  assert.equal(telefoneDoJid("123456789012345@lid"), "");
  assert.equal(lidDoJid("123456789012345:3@lid"), "123456789012345");
  assert.equal(lidDoJid("5511988887777@s.whatsapp.net"), "");
});

test("blacklist global bloqueia, e vencida nao vale mais", () => {
  const regras = [regra({ telefone: "+5511988887777", motivo: "spam" })];
  const r = avaliarPessoa({ telefone: "551188887777" }, ctx({ regras }), AGORA);
  assert.equal(r.veredito, "bloqueado");
  assert.match(r.motivo, /spam/);
  const vencida = [regra({ telefone: "+5511988887777", expira_em: "2026-01-09T00:00:00Z" })];
  assert.equal(avaliarPessoa({ telefone: "+5511988887777" }, ctx({ regras: vencida }), AGORA).veredito, "liberado");
});

test("regra do grupo vence a global (excecao por grupo)", () => {
  const regras = [regra({ telefone: "+5511988887777" }), regra({ tipo: "branco", grupo: "g1@g.us", telefone: "+5511988887777" })];
  assert.equal(avaliarPessoa({ telefone: "+5511988887777" }, ctx({ regras }), AGORA).veredito, "oficial");
  assert.equal(avaliarPessoa({ telefone: "+5511988887777" }, ctx({ regras, grupo: "g2@g.us" }), AGORA).veredito, "bloqueado");
});

test("no mesmo nivel a blacklist vence a whitelist", () => {
  const regras = [regra({ telefone: "+5511988887777" }), regra({ tipo: "branco", telefone: "+5511988887777" })];
  assert.equal(avaliarPessoa({ telefone: "+5511988887777" }, ctx({ regras }), AGORA).veredito, "bloqueado");
});

test("LID sem telefone: casa por LID, e o filtro de DDI fica pendente", () => {
  const regras = [regra({ lid: "999888777" })];
  assert.equal(avaliarPessoa({ lid: "999888777" }, ctx({ regras }), AGORA).veredito, "bloqueado");
  const ddiGlobal = { modo: "permitir", ddis: ["+55"] };
  assert.equal(avaliarPessoa({ lid: "111" }, ctx({ ddiGlobal }), AGORA).veredito, "pendente");
  assert.equal(avaliarPessoa({ lid: "111" }, ctx(), AGORA).veredito, "liberado");
});

test("filtro DDI: bloquear, permitir, excecao pela whitelist e config do grupo", () => {
  const bloquear = { modo: "bloquear", ddis: ["+234", "+62"] };
  assert.equal(avaliarPessoa({ telefone: "+2348031234567" }, ctx({ ddiGlobal: bloquear }), AGORA).veredito, "bloqueado");
  assert.equal(avaliarPessoa({ telefone: "+5511988887777" }, ctx({ ddiGlobal: bloquear }), AGORA).veredito, "liberado");
  const soBr = { modo: "permitir", ddis: ["+55"] };
  assert.equal(avaliarPessoa({ telefone: "+12025550123" }, ctx({ ddiGlobal: soBr }), AGORA).veredito, "bloqueado");
  const regras = [regra({ tipo: "branco", telefone: "+12025550123" })];
  assert.equal(avaliarPessoa({ telefone: "+12025550123" }, ctx({ ddiGlobal: soBr, regras }), AGORA).veredito, "oficial");
  const ddiGrupo = { modo: "desligado", ddis: [] };
  assert.equal(avaliarPessoa({ telefone: "+12025550123" }, ctx({ ddiGlobal: soBr, ddiGrupo }), AGORA).veredito, "liberado");
});

test("anti-raid: alerta por volume e por estrangeiros em varios grupos, so dentro da janela", () => {
  const cfg = { entradas: 3, minutos: 10, estrangeiros: 2, grupos: 2 };
  const e = (min, grupo, ddi = "+55") => ({ em: new Date(AGORA - min * 60_000).toISOString(), grupo, ddi });
  assert.equal(analisarPico([e(1, "a"), e(2, "a"), e(30, "a")], cfg, AGORA), null);
  assert.deepEqual(analisarPico([e(1, "a"), e(2, "a"), e(3, "a")], cfg, AGORA).grupos, ["a"]);
  const fora = analisarPico([e(1, "a", "+62"), e(2, "b", "+234")], cfg, AGORA);
  assert.deepEqual(fora.grupos.sort(), ["a", "b"]);
  assert.match(fora.motivo, /estrangeir/);
});

test("fila: atraso dentro da faixa, backoff crescente e erro sem volta", () => {
  assert.equal(sorteiaAtraso(2, 5, () => 0), 2000);
  assert.equal(sorteiaAtraso(2, 5, () => 0.999999), 5000);
  assert.equal(sorteiaAtraso(5, 2, () => 0), 2000);
  assert.deepEqual([1, 2, 3].map(esperaRetry), [5000, 15000, 45000]);
  assert.ok(erroDefinitivo("not-authorized"));
  assert.ok(erroDefinitivo("A conta nao e admin deste grupo"));
  assert.equal(erroDefinitivo("Timed Out"), false);
});

test("lerTelefones: varios numeros, sem repetir, apontando os invalidos", () => {
  const r = lerTelefones("(11) 99999-0000, +55 11 99999-0000; +1 415 555 2671\n99999-0000");
  assert.deepEqual(r.telefones, ["+5511999990000", "+14155552671"]);
  assert.deepEqual(r.invalidos, ["99999-0000"]);
  assert.deepEqual(lerTelefones(""), { telefones: [], invalidos: [] });
});
