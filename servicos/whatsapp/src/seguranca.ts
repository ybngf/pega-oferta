/**
 * Adaptador da biblioteca (Baileys) para o modulo de seguranca: acoes nos grupos, eventos de entrada
 * e a conta "olheira". Quem decide as regras e o painel; aqui so capta e executa.
 */
import { downloadMediaMessage, isJidGroup, type WAMessage, type WAMessageKey, type WASocket } from "@whiskeysockets/baileys";
import type { Logger } from "pino";
import { conteudoDaMensagem, ehAdmin, idSemAparelho } from "./puro.js";

export type Papel = "normal" | "scout";

export interface ContaWa {
  id: string;
  nome: string;
  papel: Papel;
  sock: WASocket | null;
  estado: string;
  numero: string | null;
}

export interface GrupoWaSeg {
  jid: string;
  nome: string;
  participantes: number;
  souAdmin: boolean;
  so_admins_enviam: boolean;
  so_admins_editam: boolean;
  so_admins_adicionam: boolean;
  aprovacao_entrada: boolean;
}

interface Ambiente {
  contas: () => ContaWa[];
  grupos: (conta: ContaWa) => Promise<GrupoWaSeg[]>;
  appUrl: string;
  cabecalhos: Record<string, string>;
  logger: Logger;
}

const conectada = (c: ContaWa) => Boolean(c.sock) && c.estado === "conectado";

export function criarSeguranca(amb: Ambiente) {
  const metadados = new Map<string, { em: number; participantes: Parameters<typeof ehAdmin>[0]; fechado: boolean; nome: string }>();

  function idsProprios(): string[] {
    return amb.contas().flatMap((c) => {
      const u = c.sock?.user as { id?: string; lid?: string } | undefined;
      return [idSemAparelho(u?.id), idSemAparelho(u?.lid)].filter(Boolean);
    });
  }

  /** Telefone (so digitos) de quem veio como LID. */
  async function telefoneDe(s: WASocket, ...ids: Array<string | undefined>): Promise<string> {
    for (const id of ids) {
      if (id?.endsWith("@s.whatsapp.net")) return id.split("@")[0]!.split(":")[0]!;
    }
    for (const id of ids) {
      if (!id?.endsWith("@lid")) continue;
      const pn = await s.signalRepository.lidMapping.getPNForLID(id).catch(() => null);
      if (pn) return pn.split("@")[0]!.split(":")[0]!;
    }
    return "";
  }

  async function pessoa(s: WASocket, id?: string, alternativo?: string) {
    const lid = [id, alternativo].find((i) => i?.endsWith("@lid"));
    return {
      id: idSemAparelho(id || alternativo),
      lid: lid ? lid.split("@")[0]!.split(":")[0]! : "",
      telefone: await telefoneDe(s, id, alternativo),
      intocavel: idsProprios().some((p) => p === idSemAparelho(id) || p === idSemAparelho(alternativo)),
    };
  }

  async function entregar(evento: Record<string, unknown>) {
    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      const r = await fetch(`${amb.appUrl}/api/seguranca/eventos`, {
        method: "POST",
        headers: amb.cabecalhos,
        body: JSON.stringify(evento),
      }).catch(() => null);
      if (r?.ok) return;
      await new Promise((ok) => setTimeout(ok, 3000 * tentativa));
    }
    console.log("[seguranca] o painel nao recebeu um evento de grupo (fora do ar?)");
  }

  async function lerGrupo(s: WASocket, jid: string, maxIdadeMs: number) {
    const chave = `${jid}|${s.user?.id}`;
    const salvo = metadados.get(chave);
    if (salvo && Date.now() - salvo.em < maxIdadeMs) return salvo;
    const g = await s.groupMetadata(jid);
    const novo = { em: Date.now(), participantes: g.participants, fechado: Boolean(g.announce), nome: g.subject };
    metadados.set(chave, novo);
    return novo;
  }

  function esquecer(jid: string) {
    for (const k of metadados.keys()) if (k.startsWith(`${jid}|`)) metadados.delete(k);
  }

  /** Olheira: mensagem de quem nao e admin num grupo em que so admin poderia falar. */
  async function vigiarMensagem(conta: ContaWa, s: WASocket, msg: WAMessage) {
    const jid = msg.key.remoteJid || "";
    if (!isJidGroup(jid) || msg.key.fromMe || !msg.key.id) return;
    const conteudo = conteudoDaMensagem(msg.message);
    if (!conteudo) return;
    const autor = msg.key.participant || "";
    const ids = [autor, msg.key.participantAlt || ""];
    if (!autor || ids.some((i) => idsProprios().includes(idSemAparelho(i)))) return;
    let grupo = await lerGrupo(s, jid, 60_000);
    if (!grupo.fechado || ehAdmin(grupo.participantes, ids)) return;
    // Confere de novo com a lista fresca: pode ter acabado de virar admin ou o grupo ter sido aberto
    grupo = await lerGrupo(s, jid, 5_000);
    if (!grupo.fechado || ehAdmin(grupo.participantes, ids)) return;

    let midia: Buffer | null = null;
    const mime =
      (msg.message as Record<string, { mimetype?: string } | undefined> | null | undefined)?.[conteudo.tipo]?.mimetype || "";
    if (mime) {
      midia = (await downloadMediaMessage(msg, "buffer", {}, { logger: amb.logger, reuploadRequest: s.updateMediaMessage }).catch(
        () => null
      )) as Buffer | null;
      if (midia && midia.length > 4 * 1024 * 1024) midia = null;
    }
    const chave: WAMessageKey = { remoteJid: jid, id: msg.key.id, participant: autor, fromMe: false };
    await entregar({
      tipo: "mensagem",
      instancia: conta.id,
      grupo: jid,
      grupo_nome: grupo.nome,
      pessoas: [await pessoa(s, autor, msg.key.participantAlt ?? undefined)],
      msg_id: msg.key.id,
      chave,
      texto: conteudo.texto,
      midia_tipo: conteudo.tipo,
      ...(midia ? { midia_base64: midia.toString("base64"), midia_mime: mime } : {}),
      em: new Date(Number(msg.messageTimestamp || 0) * 1000 || Date.now()).toISOString(),
    });
  }

  function ligar(conta: ContaWa, s: WASocket) {
    s.ev.on("groups.update", (lista) => lista.forEach((g) => g.id && esquecer(g.id)));

    s.ev.on("group-participants.update", async (ev) => {
      esquecer(ev.id);
      if (ev.action !== "add") return;
      try {
        const pessoas = await Promise.all(ev.participants.map((p) => pessoa(s, p.id, p.phoneNumber || p.lid)));
        const nome = (await lerGrupo(s, ev.id, 60_000).catch(() => null))?.nome;
        await entregar({
          tipo: "participantes",
          instancia: conta.id,
          grupo: ev.id,
          grupo_nome: nome,
          acao: "add",
          autor: ev.author ? await pessoa(s, ev.author, ev.authorPn) : undefined,
          pessoas,
        });
      } catch (e) {
        console.log(`[seguranca] falha ao tratar entrada: ${e instanceof Error ? e.message : e}`);
      }
    });

    s.ev.on("group.join-request", async (ev) => {
      if (ev.action !== "created") return;
      try {
        const nome = (await lerGrupo(s, ev.id, 60_000).catch(() => null))?.nome;
        await entregar({
          tipo: "pedido",
          instancia: conta.id,
          grupo: ev.id,
          grupo_nome: nome,
          acao: "created",
          pessoas: [await pessoa(s, ev.participant, ev.participantPn)],
        });
      } catch (e) {
        console.log(`[seguranca] falha ao tratar pedido de entrada: ${e instanceof Error ? e.message : e}`);
      }
    });

    s.ev.on("messages.upsert", async ({ messages }) => {
      if (conta.papel !== "scout") return;
      for (const msg of messages) {
        await vigiarMensagem(conta, s, msg).catch((e) =>
          console.log(`[seguranca] olheira nao conseguiu checar uma mensagem: ${e instanceof Error ? e.message : e}`)
        );
      }
    });
  }

  /** Conta normal, conectada e admin do grupo (de preferencia a pedida). */
  async function contaAdmin(jid: string, preferida: string): Promise<ContaWa> {
    const vivas = amb
      .contas()
      .filter((c) => c.papel !== "scout" && conectada(c))
      .sort((a, b) => Number(b.id === preferida) - Number(a.id === preferida));
    if (!vivas.length) throw new Error("WhatsApp desconectado");
    for (const c of vivas) {
      if ((await amb.grupos(c)).some((g) => g.jid === jid && g.souAdmin)) return c;
    }
    throw new Error("A conta nao e admin deste grupo");
  }

  async function executar(body: Record<string, unknown>) {
    const jid = String(body.jid || "");
    const acao = String(body.acao || "");
    const ligado = body.valor === true;
    if (!isJidGroup(jid)) throw new Error("Grupo invalido");
    const conta = await contaAdmin(jid, String(body.instancia || ""));
    const s = conta.sock!;
    const alvo = (body.participante as { id?: string } | undefined)?.id || "";
    const conferir = (r: Array<{ status?: string }>) => {
      const falhou = r.find((x) => x.status && x.status !== "200");
      if (falhou) throw new Error(`O WhatsApp recusou (codigo ${falhou.status})`);
    };
    const grupo = (await amb.grupos(conta)).find((g) => g.jid === jid);

    if (acao === "so_admins_enviam") {
      await s.groupSettingUpdate(jid, ligado ? "announcement" : "not_announcement");
      if (grupo) grupo.so_admins_enviam = ligado;
    } else if (acao === "so_admins_editam") {
      await s.groupSettingUpdate(jid, ligado ? "locked" : "unlocked");
      if (grupo) grupo.so_admins_editam = ligado;
    } else if (acao === "so_admins_adicionam") {
      await s.groupMemberAddMode(jid, ligado ? "admin_add" : "all_member_add");
      if (grupo) grupo.so_admins_adicionam = ligado;
    } else if (acao === "aprovacao_entrada") {
      await s.groupJoinApprovalMode(jid, ligado ? "on" : "off");
      if (grupo) grupo.aprovacao_entrada = ligado;
    } else if (acao === "revogar_link") {
      await s.groupRevokeInvite(jid);
    } else if (acao === "remover" && alvo) {
      conferir(await s.groupParticipantsUpdate(jid, [alvo], "remove"));
    } else if ((acao === "aprovar" || acao === "rejeitar") && alvo) {
      conferir(await s.groupRequestParticipantsUpdate(jid, [alvo], acao === "aprovar" ? "approve" : "reject"));
    } else if (acao === "apagar" && body.chave) {
      await s.sendMessage(jid, { delete: body.chave as WAMessageKey });
    } else {
      throw new Error("Acao nao suportada");
    }
    esquecer(jid);
  }

  async function estado() {
    const grupos = new Map<string, GrupoWaSeg & { instancia: string; olheira: boolean }>();
    const olheiras = new Set<string>();
    // Contas normais primeiro, e a que e admin vence
    for (const c of amb.contas().filter(conectada)) {
      for (const g of await amb.grupos(c)) {
        if (c.papel === "scout") {
          olheiras.add(g.jid);
          continue;
        }
        const atual = grupos.get(g.jid);
        if (!atual || (!atual.souAdmin && g.souAdmin)) grupos.set(g.jid, { ...g, instancia: c.id, olheira: false });
      }
    }
    return {
      grupos: [...grupos.values()].map((g) => ({ ...g, olheira: olheiras.has(g.jid) })),
      contas: amb.contas().map((c) => ({ id: c.id, nome: c.nome, estado: c.estado, numero: c.numero, papel: c.papel })),
    };
  }

  return { ligar, executar, estado };
}
