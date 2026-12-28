/** Funcoes puras do servico (testadas pela raiz com npm test). Nao importe nada aqui. */

const TIPOS_DE_CONTEUDO = [
  "conversation",
  "extendedTextMessage",
  "imageMessage",
  "videoMessage",
  "audioMessage",
  "documentMessage",
  "stickerMessage",
  "contactMessage",
  "contactsArrayMessage",
  "locationMessage",
  "liveLocationMessage",
  "pollCreationMessage",
  "pollCreationMessageV3",
  "groupInviteMessage",
  "buttonsMessage",
  "listMessage",
  "templateMessage",
  "interactiveMessage",
  "ptvMessage",
] as const;

const EMBRULHOS = [
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
];

type Obj = Record<string, unknown>;

/** O que alguem realmente "publicou". null = reacao, voto, apagamento e outras mensagens de sistema. */
export function conteudoDaMensagem(message: object | null | undefined): { tipo: string; texto: string } | null {
  let m = message as Obj | null | undefined;
  for (let i = 0; m && i < 4; i++) {
    const embrulho = EMBRULHOS.find((k) => m![k]);
    if (!embrulho) break;
    m = (m[embrulho] as { message?: Obj }).message;
  }
  const chave = m && TIPOS_DE_CONTEUDO.find((k) => m![k]);
  if (!m || !chave) return null;
  const valor = m[chave] as string | { text?: string; caption?: string };
  if (chave === "conversation") return { tipo: "", texto: valor as string };
  const v = valor as { text?: string; caption?: string };
  return { tipo: chave === "extendedTextMessage" ? "" : chave, texto: v.text || v.caption || "" };
}

/** "5511...:4@s.whatsapp.net" e "5511...@s.whatsapp.net" sao a mesma pessoa. */
export function idSemAparelho(jid: string | null | undefined): string {
  const [usuario = "", servidor = ""] = String(jid || "").split("@");
  return usuario && servidor ? `${usuario.split(":")[0]}@${servidor}` : "";
}

interface Participante {
  id?: string;
  lid?: string;
  phoneNumber?: string;
  admin?: string | null;
}

export function ehAdmin(participantes: Participante[], ids: Array<string | null | undefined>): boolean {
  const procurados = new Set(ids.map(idSemAparelho).filter(Boolean));
  return participantes.some(
    (p) => Boolean(p.admin) && [p.id, p.lid, p.phoneNumber].some((i) => procurados.has(idSemAparelho(i)))
  );
}
