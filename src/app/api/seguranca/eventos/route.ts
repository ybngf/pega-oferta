import { NextResponse } from "next/server";
import { ehChamadaInterna } from "@/lib/segredo-interno";
import { tratarEvento, type EventoWa } from "@/lib/seguranca";

export const dynamic = "force-dynamic";

/** So o servico do WhatsApp entrega eventos: sessao de navegador nao pode forjar incidente. */
export async function POST(req: Request) {
  if (!ehChamadaInterna(req.headers)) return NextResponse.json({ erro: "Somente uso interno." }, { status: 403 });
  const ev = (await req.json().catch(() => null)) as EventoWa | null;
  if (!ev?.grupo || !Array.isArray(ev.pessoas)) return NextResponse.json({ erro: "Evento invalido." }, { status: 400 });
  await tratarEvento(ev);
  return NextResponse.json({ ok: true });
}
