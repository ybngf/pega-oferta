import { NextResponse } from "next/server";
import { CAPA_PADRAO, ehRoboDePrevia, enderecoPublico, paginaDePrevia } from "@/lib/previa-link";
import { gerarId } from "@/lib/db";
import { getDbV3, type GrupoCascata } from "@/lib/db-v3";
import { sincronizarMembrosCascata } from "@/lib/cascata-membros";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const { searchParams } = new URL(req.url);
  const utmSource = (searchParams.get("utm_source") || "direto").slice(0, 40);

  // Robo montando a previa do link: mostra titulo e imagem, sem contar clique
  if (ehRoboDePrevia(req.headers.get("user-agent"))) {
    return paginaDePrevia({
      titulo: "BugAlerta Ofertas: grupo grátis no WhatsApp",
      descricao: "Promoções, cupons e erros de preço com o link direto para comprar. Toque para entrar.",
      imagem: `${enderecoPublico()}${CAPA_PADRAO}`,
      caminho: `/entrar/${encodeURIComponent(slug)}`,
    });
  }

  // Atualiza a contagem de membros em segundo plano (nao atrasa quem esta clicando)
  void sincronizarMembrosCascata().catch(() => {});

  const db = getDbV3();
  const grupos = db
    .prepare(
      "SELECT * FROM grupos_cascata WHERE campanha_slug = ? AND ativo = 1 ORDER BY ordem ASC"
    )
    .all(slug) as unknown as GrupoCascata[];

  if (grupos.length === 0) {
    return NextResponse.redirect(new URL("/vitrine", req.url));
  }

  // Primeiro grupo abaixo do limite; se todos estiverem lotados, cai no ultimo
  const escolhido =
    grupos.find((g) => g.membros_atuais < g.limite_membros) ||
    grupos[grupos.length - 1]!;

  db.prepare("UPDATE grupos_cascata SET cliques = cliques + 1 WHERE id = ?").run(
    escolhido.id
  );
  db.prepare(
    "INSERT INTO cliques_cascata (id, campanha_slug, grupo_id, utm_source, criado_em) VALUES (?, ?, ?, ?, ?)"
  ).run(gerarId("clq"), slug, escolhido.id, utmSource, new Date().toISOString());

  return NextResponse.redirect(escolhido.link_convite, { status: 302 });
}