import { ImageResponse } from "next/og";
import { getDbV4 } from "@/lib/db-v4";

export const dynamic = "force-dynamic";

// Cartao de imagem da oferta, usado quando nao existe foto do produto. Publico de proposito: o
// WhatsApp e a vitrine precisam abrir o endereco. So mostra dados que ja saem na mensagem.
const NOMES_LOJA: Record<string, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  awin: "Loja parceira",
};

function reais(n: number): string {
  return `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{4,60}$/.test(id)) return new Response("Nao encontrada", { status: 404 });
  const o = getDbV4()
    .prepare("SELECT titulo, loja, preco, preco_antigo, desconto_pct, cupom FROM ofertas WHERE id = ?")
    .get(id) as
    | { titulo: string; loja: string; preco: number; preco_antigo: number | null; desconto_pct: number | null; cupom: string }
    | undefined;
  if (!o) return new Response("Nao encontrada", { status: 404 });

  const titulo = o.titulo.length > 110 ? `${o.titulo.slice(0, 107).trim()}...` : o.titulo;
  const loja = NOMES_LOJA[o.loja.toLowerCase()] || o.loja || "Oferta";
  const tamanhoTitulo = titulo.length > 70 ? 54 : titulo.length > 40 ? 64 : 76;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#f7f5f0",
          color: "#181614",
          padding: 80,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              fontSize: 36,
              fontWeight: 700,
              padding: "12px 28px",
              border: "3px solid #181614",
              borderRadius: 999,
            }}
          >
            {loja}
          </div>
          {o.desconto_pct ? (
            <div
              style={{
                display: "flex",
                fontSize: 44,
                fontWeight: 800,
                padding: "12px 30px",
                background: "#b45309",
                color: "#ffffff",
                borderRadius: 999,
              }}
            >
              {`-${o.desconto_pct}%`}
            </div>
          ) : null}
        </div>

        <div style={{ display: "flex", fontSize: tamanhoTitulo, fontWeight: 800, lineHeight: 1.08, letterSpacing: -2 }}>
          {titulo}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          {o.preco_antigo && o.preco_antigo > o.preco ? (
            <div style={{ display: "flex", fontSize: 40, color: "#78716c", textDecoration: "line-through" }}>
              {reais(o.preco_antigo)}
            </div>
          ) : null}
          <div style={{ display: "flex", fontSize: 128, fontWeight: 800, letterSpacing: -4, color: "#b45309" }}>
            {o.preco > 0 ? reais(o.preco) : "Confira"}
          </div>
          {o.cupom ? (
            <div style={{ display: "flex", marginTop: 20, fontSize: 40, fontWeight: 700 }}>
              {`Cupom: ${o.cupom}`}
            </div>
          ) : null}
        </div>
      </div>
    ),
    { width: 1080, height: 1080 }
  );
}
