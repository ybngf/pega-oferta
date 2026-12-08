import { NextResponse } from "next/server";
import sharp from "sharp";
import { getDb } from "@/lib/db";
import { CAPA_PADRAO, enderecoPublico } from "@/lib/previa-link";
import { fetchSeguro } from "@/lib/rede-segura";

export const dynamic = "force-dynamic";

const LIMITE_BYTES = 8 * 1024 * 1024;

/**
 * Foto da oferta em 1200x630 JPEG: tamanho e formato que WhatsApp e X aceitam sempre
 * (o original pode ser WebP, grande demais ou quadrado). Sem foto, cai na capa padrao.
 */
export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const oferta = getDb().prepare("SELECT imagem_url FROM ofertas WHERE id = ?").get(id) as
    | { imagem_url: string }
    | undefined;
  try {
    if (!oferta || !/^https?:[/][/]/i.test(oferta.imagem_url || "")) throw new Error("sem foto");
    const res = await fetchSeguro(oferta.imagem_url, {
      signal: AbortSignal.timeout(8000),
      headers: { accept: "image/jpeg,image/png;q=0.9,*/*;q=0.1", "user-agent": "Mozilla/5.0" },
    });
    if (!res.ok || Number(res.headers.get("content-length") || 0) > LIMITE_BYTES) throw new Error("foto indisponivel");
    const original = Buffer.from(await res.arrayBuffer());
    if (original.length > LIMITE_BYTES) throw new Error("foto grande demais");
    const jpg = await sharp(original)
      .flatten({ background: "#ffffff" })
      .resize(1160, 590, { fit: "contain", background: "#ffffff" })
      .extend({ top: 20, bottom: 20, left: 20, right: 20, background: "#ffffff" })
      .jpeg({ quality: 82 })
      .toBuffer();
    return new Response(new Uint8Array(jpg), {
      headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" },
    });
  } catch {
    return NextResponse.redirect(`${enderecoPublico()}${CAPA_PADRAO}`, { status: 302 });
  }
}
