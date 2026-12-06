import { lerFotoDaOferta } from "@/lib/fotos-ofertas";

export const dynamic = "force-dynamic";

// Foto de oferta que veio na mensagem original. Publica de proposito: o WhatsApp, o Telegram e a
// vitrine precisam abrir o endereco. O id e aleatorio e so existe dentro das ofertas.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foto = lerFotoDaOferta(id);
  if (!foto) return new Response("Nao encontrada", { status: 404 });
  return new Response(new Uint8Array(foto.dados), {
    headers: {
      "Content-Type": foto.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
