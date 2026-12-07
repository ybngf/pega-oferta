import { NextResponse } from "next/server";
import type { Oferta } from "@/lib/db";
import { getDbV4 } from "@/lib/db-v4";
import { descontoDaOferta, notaOferta } from "@/lib/nota-oferta";

export const dynamic = "force-dynamic";

/**
 * Lista publica das melhores ofertas ja enviadas e dos grupos com convite ativo.
 * Alimenta paginas externas (ex.: a landing do BugAlerta). So sai o que ja e publico na vitrine.
 */
export function GET() {
  const db = getDbV4();
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/[/]+$/, "");
  const desde = new Date(Date.now() - 72 * 3600 * 1000).toISOString();
  const linhas = db
    .prepare(
      "SELECT * FROM ofertas WHERE status = 'enviada' AND exemplo = 0 AND preco > 0 AND url_afiliado <> '' AND criado_em >= ? ORDER BY criado_em DESC LIMIT 400"
    )
    .all(desde) as unknown as Array<Oferta & { nichos?: string | null }>;

  const vistos = new Set<string>();
  const ofertas = linhas
    .filter((o) => /^https?:\/\//i.test(o.imagem_url || ""))
    .map((o) => ({ o, nota: notaOferta(o).nota }))
    .sort((a, b) => b.nota - a.nota || b.o.criado_em.localeCompare(a.o.criado_em))
    .filter(({ o }) => {
      const chave = o.titulo.toLowerCase().slice(0, 40);
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    })
    .slice(0, 24)
    .map(({ o }) => ({
      id: o.id,
      titulo: o.titulo,
      loja: o.loja,
      preco: o.preco,
      preco_antigo: o.preco_antigo && o.preco_antigo > o.preco ? o.preco_antigo : null,
      desconto: descontoDaOferta(o) || null,
      cupom: o.cupom || "",
      imagem: o.imagem_url,
      link: `${base}/ir/${o.id}`,
      nichos: (o.nichos || "").split(",").filter(Boolean),
      publicada_em: o.criado_em,
    }));

  const grupos = (
    db.prepare("SELECT DISTINCT campanha_slug AS slug FROM grupos_cascata WHERE ativo = 1").all() as unknown as Array<{
      slug: string;
    }>
  ).map((g) => ({ slug: g.slug, link: `${base}/entrar/${g.slug}` }));

  return NextResponse.json(
    { atualizado_em: new Date().toISOString(), ofertas, grupos },
    { headers: { "cache-control": "public, max-age=300" } }
  );
}
