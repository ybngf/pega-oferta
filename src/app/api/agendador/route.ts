import { NextResponse } from "next/server";
import { z } from "zod";
import {
  FUSO_AGENDADOR,
  getDbAgendador,
  horarioLocalParaIso,
  novaMensagemId,
  type MensagemAgendada,
} from "@/lib/agendador";

export const dynamic = "force-dynamic";

const MAX_IMAGEM_CHARS = 5_000_000; // ~3,7 MB de foto

const destinoSchema = z.object({
  jid: z.string().regex(/^[0-9-]+@g\.us$/, "Escolha apenas grupos do WhatsApp."),
  nome: z.string().max(200).default(""),
  instancia: z.string().max(80).default(""),
});

const corpoSchema = z.object({
  titulo: z.string().max(120).optional().default(""),
  texto: z.string().trim().min(1, "Escreva a mensagem.").max(4000, "A mensagem passou de 4000 caracteres."),
  imagem: z
    .string()
    .max(MAX_IMAGEM_CHARS, "A foto e grande demais (maximo ~3,5 MB).")
    .regex(/^(data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+)?$/, "Use uma foto PNG, JPG ou WEBP.")
    .optional()
    .default(""),
  destinos: z.array(destinoSchema).min(1, "Escolha pelo menos um grupo.").max(60),
  quando: z.string().min(1, "Escolha o dia e a hora."),
});

function resumir(m: MensagemAgendada) {
  let destinos: unknown = [];
  let resultado: unknown = [];
  try {
    destinos = JSON.parse(m.destinos);
  } catch {
    /* mantem vazio */
  }
  try {
    resultado = JSON.parse(m.resultado);
  } catch {
    /* mantem vazio */
  }
  return { ...m, destinos, resultado };
}

/** Valida o horario: precisa ser valido e nao pode estar no passado (1 min de folga). */
function horarioFuturo(quando: string): { iso: string } | { erro: string } {
  const iso = horarioLocalParaIso(quando);
  if (!iso) return { erro: "Dia ou hora invalidos." };
  if (new Date(iso).getTime() < Date.now() - 60_000) {
    return { erro: "Esse horario ja passou. Escolha um horario no futuro." };
  }
  return { iso };
}

export async function GET() {
  const db = getDbAgendador();
  const linhas = db
    .prepare("SELECT * FROM mensagens_agendadas ORDER BY enviar_em DESC LIMIT 300")
    .all() as unknown as MensagemAgendada[];
  return NextResponse.json({ mensagens: linhas.map(resumir), fuso: FUSO_AGENDADOR, agora: new Date().toISOString() });
}

export async function POST(req: Request) {
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ erro: parsed.error.issues[0]?.message || "Dados invalidos." }, { status: 400 });
  }
  const h = horarioFuturo(parsed.data.quando);
  if ("erro" in h) return NextResponse.json({ erro: h.erro }, { status: 400 });

  const db = getDbAgendador();
  const id = novaMensagemId();
  db.prepare(
    "INSERT INTO mensagens_agendadas (id, titulo, texto, imagem, destinos, enviar_em, status, criado_em) VALUES (?, ?, ?, ?, ?, ?, 'agendada', ?)"
  ).run(
    id,
    parsed.data.titulo.trim(),
    parsed.data.texto,
    parsed.data.imagem,
    JSON.stringify(parsed.data.destinos),
    h.iso,
    new Date().toISOString()
  );
  const m = db.prepare("SELECT * FROM mensagens_agendadas WHERE id = ?").get(id) as unknown as MensagemAgendada;
  return NextResponse.json({ mensagem: resumir(m) }, { status: 201 });
}

/** Editar uma mensagem que ainda nao foi enviada. */
export async function PUT(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!id) return NextResponse.json({ erro: "Falta o id." }, { status: 400 });
  if (!parsed.success) {
    return NextResponse.json({ erro: parsed.error.issues[0]?.message || "Dados invalidos." }, { status: 400 });
  }
  const h = horarioFuturo(parsed.data.quando);
  if ("erro" in h) return NextResponse.json({ erro: h.erro }, { status: 400 });

  const db = getDbAgendador();
  const r = db
    .prepare(
      "UPDATE mensagens_agendadas SET titulo = ?, texto = ?, imagem = ?, destinos = ?, enviar_em = ? WHERE id = ? AND status = 'agendada'"
    )
    .run(
      parsed.data.titulo.trim(),
      parsed.data.texto,
      parsed.data.imagem,
      JSON.stringify(parsed.data.destinos),
      h.iso,
      id
    ) as { changes?: number | bigint };
  if (!Number(r.changes)) {
    return NextResponse.json({ erro: "So da para editar mensagem que ainda esta agendada." }, { status: 409 });
  }
  const m = db.prepare("SELECT * FROM mensagens_agendadas WHERE id = ?").get(id) as unknown as MensagemAgendada;
  return NextResponse.json({ mensagem: resumir(m) });
}

/** Cancelar ou mandar agora. */
export async function PATCH(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  const body = (await req.json().catch(() => ({}))) as { acao?: string };
  if (!id) return NextResponse.json({ erro: "Falta o id." }, { status: 400 });
  const db = getDbAgendador();

  if (body.acao === "cancelar") {
    const r = db
      .prepare("UPDATE mensagens_agendadas SET status = 'cancelada' WHERE id = ? AND status = 'agendada'")
      .run(id) as { changes?: number | bigint };
    if (!Number(r.changes)) return NextResponse.json({ erro: "Essa mensagem ja nao esta agendada." }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  if (body.acao === "enviar_agora") {
    const r = db
      .prepare("UPDATE mensagens_agendadas SET enviar_em = ? WHERE id = ? AND status = 'agendada'")
      .run(new Date().toISOString(), id) as { changes?: number | bigint };
    if (!Number(r.changes)) return NextResponse.json({ erro: "Essa mensagem ja nao esta agendada." }, { status: 409 });
    return NextResponse.json({ ok: true, detalhe: "Vai sair em ate 30 segundos." });
  }
  return NextResponse.json({ erro: "Acao invalida." }, { status: 400 });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ erro: "Falta o id." }, { status: 400 });
  const db = getDbAgendador();
  const r = db
    .prepare("DELETE FROM mensagens_agendadas WHERE id = ? AND status <> 'enviando'")
    .run(id) as { changes?: number | bigint };
  if (!Number(r.changes)) {
    return NextResponse.json({ erro: "Nao da para apagar enquanto esta enviando." }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
