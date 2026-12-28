import { midiaDoEvento } from "@/lib/seguranca-db";

export const dynamic = "force-dynamic";

/** Evidencia de um incidente. Sai sempre como download, nunca e aberta dentro do painel. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  const m = midiaDoEvento(id);
  if (!m) return new Response("Sem arquivo.", { status: 404 });
  const ext = m.midia_mime.split("/")[1]?.split(";")[0]?.replace(/[^a-z0-9]/gi, "") || "bin";
  return new Response(new Uint8Array(m.midia), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="evidencia-${id.replace(/[^a-z0-9_]/gi, "")}.${ext}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
