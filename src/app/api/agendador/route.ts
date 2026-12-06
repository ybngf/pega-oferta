import { NextResponse } from "next/server";
import { z } from "zod";
import {
  FUSO_AGENDADOR,
  criarEnvioDoModelo,
  getDbAgendador,
  horarioLocalParaIso,
  lerRecorrencia,
  novaMensagemId,
  proximaOcorrencia,
  type MensagemAgendada,
  type Recorrencia,
} from "@/lib/agendador";

export const dynamic = "force-dynamic";

const MAX_IMAGEM_CHARS = 5_000_000; // ~3,7 MB de foto

const destinoSchema = z.object({
  jid: z.string().regex(/^[0-9-]+@g\.us$/, "Escolha apenas grupos do WhatsApp."),
  nome: z.string().max(200).default(""),
  instancia: z.string().max(80).default(""),
});

const repeticaoSchema = z.object({
  dias: z.array(z.number().int().min(0).max(6)).min(1, "Escolha pelo menos um dia da semana."),
  horarios: z
    .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horario invalido."))
    .min(1, "Coloque pelo menos um horario.")
    .max(12, "No maximo 12 horarios por dia."),
  ate: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Data final invalida.")
    .optional()
    .default(""),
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
  quando: z.string().optional().default(""),
  repetir: repeticaoSchema.nullish(),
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
  return { ...m, destinos, resultado, recorrencia: lerRecorrencia(m.recorrencia) };
}

type Plano = { iso: string; recorrencia: string } | { erro: string };

/** Define quando a mensagem sai: um horario unico ou o proximo horario da repeticao. */
function planejar(quando: string, repetir: { dias: number[]; horarios: string[]; ate?: string } | null | undefined): Plano {
  if (repetir) {
    const rec: Recorrencia = {
      dias: [...new Set(repetir.dias)].sort(),
      horarios: [...new Set(repetir.horarios)].sort(),
      ate: repetir.ate || "",
    };
    const proxima = proximaOcorrencia(rec, Date.now());
    if (!proxima) return { erro: "Nao ha nenhum horario futuro nessa repeticao. Confira os dias e a data final." };
    return { iso: proxima, recorrencia: JSON.stringify(rec) };
  }
  if (!quando) return { erro: "Escolha o dia e a hora." };
  const h = horarioFuturo(quando);
  return "erro" in h ? h : { iso: h.iso, recorrencia: "" };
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
  const modelos = db
    .prepare("SELECT * FROM mensagens_agendadas WHERE status IN ('recorrente', 'pausada', 'encerrada')")
    .all() as unknown as MensagemAgendada[];
  const outras = db
    .prepare(
      "SELECT * FROM mensagens_agendadas WHERE status NOT IN ('recorrente', 'pausada', 'encerrada') ORDER BY enviar_em DESC LIMIT 300"
    )
    .all() as unknown as MensagemAgendada[];
  const linhas = [...modelos, ...outras];
  return NextResponse.json({ mensagens: linhas.map(resumir), fuso: FUSO_AGENDADOR, agora: new Date().toISOString() });
}

export async function POST(req: Request) {
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ erro: parsed.error.issues[0]?.message || "Dados invalidos." }, { status: 400 });
  }
  const plano = planejar(parsed.data.quando, parsed.data.repetir);
  if ("erro" in plano) return NextResponse.json({ erro: plano.erro }, { status: 400 });

  const db = getDbAgendador();
  const id = novaMensagemId();
  db.prepare(
    "INSERT INTO mensagens_agendadas (id, titulo, texto, imagem, destinos, enviar_em, status, criado_em, recorrencia) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    id,
    parsed.data.titulo.trim(),
    parsed.data.texto,
    parsed.data.imagem,
    JSON.stringify(parsed.data.destinos),
    plano.iso,
    plano.recorrencia ? "recorrente" : "agendada",
    new Date().toISOString(),
    plano.recorrencia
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
  const plano = planejar(parsed.data.quando, parsed.data.repetir);
  if ("erro" in plano) return NextResponse.json({ erro: plano.erro }, { status: 400 });

  const db = getDbAgendador();
  const atual = db.prepare("SELECT status FROM mensagens_agendadas WHERE id = ?").get(id) as { status: string } | undefined;
  // Modelo pausado continua pausado; modelo encerrado volta a valer; sem repeticao vira envio unico
  const novoStatus = plano.recorrencia ? (atual?.status === "pausada" ? "pausada" : "recorrente") : "agendada";
  const r = db
    .prepare(
      "UPDATE mensagens_agendadas SET titulo = ?, texto = ?, imagem = ?, destinos = ?, enviar_em = ?, recorrencia = ?, status = ? WHERE id = ? AND status IN ('agendada', 'recorrente', 'pausada', 'encerrada')"
    )
    .run(
      parsed.data.titulo.trim(),
      parsed.data.texto,
      parsed.data.imagem,
      JSON.stringify(parsed.data.destinos),
      plano.iso,
      plano.recorrencia,
      novoStatus,
      id
    ) as { changes?: number | bigint };
  if (!Number(r.changes)) {
    return NextResponse.json({ erro: "So da para editar mensagem que ainda nao foi enviada." }, { status: 409 });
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
  if (body.acao === "pausar") {
    const r = db
      .prepare("UPDATE mensagens_agendadas SET status = 'pausada' WHERE id = ? AND status = 'recorrente'")
      .run(id) as { changes?: number | bigint };
    if (!Number(r.changes)) return NextResponse.json({ erro: "Essa repeticao nao esta ativa." }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  if (body.acao === "retomar") {
    const m = db.prepare("SELECT * FROM mensagens_agendadas WHERE id = ?").get(id) as unknown as MensagemAgendada | undefined;
    const rec = m ? lerRecorrencia(m.recorrencia) : null;
    const proxima = rec ? proximaOcorrencia(rec, Date.now()) : null;
    if (!m || !["pausada", "encerrada"].includes(m.status) || !proxima) {
      return NextResponse.json({ erro: "Nao ha mais nenhum horario futuro nessa repeticao. Edite os dias ou a data final." }, { status: 409 });
    }
    db.prepare("UPDATE mensagens_agendadas SET status = 'recorrente', enviar_em = ? WHERE id = ?").run(proxima, id);
    return NextResponse.json({ ok: true });
  }
  if (body.acao === "enviar_agora") {
    const m = db.prepare("SELECT * FROM mensagens_agendadas WHERE id = ?").get(id) as unknown as MensagemAgendada | undefined;
    if (m && ["recorrente", "pausada", "encerrada"].includes(m.status)) {
      // Manda uma copia agora, sem mexer nos proximos horarios da repeticao
      criarEnvioDoModelo(m, new Date().toISOString());
      return NextResponse.json({ ok: true, detalhe: "Vai sair em ate 30 segundos." });
    }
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
