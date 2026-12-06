import { ImageResponse } from "next/og";

// Imagem de prévia do link /grupos (WhatsApp, Telegram, Instagram, X...)
export const alt = "Grupos de ofertas no WhatsApp, grátis";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Imagem() {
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
          padding: 72,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 44, fontWeight: 800 }}>Promobugs</div>
          <div
            style={{
              display: "flex",
              fontSize: 26,
              fontWeight: 600,
              padding: "10px 22px",
              border: "2px solid #181614",
              borderRadius: 999,
            }}
          >
            Grupos grátis no WhatsApp
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 98, fontWeight: 800, lineHeight: 1.02, letterSpacing: -3 }}>
            Até o mais pão-duro
          </div>
          <div style={{ display: "flex", fontSize: 98, fontWeight: 800, lineHeight: 1.02, letterSpacing: -3 }}>
            da família <span style={{ color: "#b45309", marginLeft: 22 }}>entra.</span>
          </div>
        </div>

        <div style={{ display: "flex", fontSize: 32, color: "#44403c" }}>
          Ofertas, cupons e erros de preço, no grupo do assunto que você compra.
        </div>
      </div>
    ),
    size
  );
}
