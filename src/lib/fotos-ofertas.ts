import { gerarId } from "./db";
import { getDbV4 } from "./db-v4";

const MAX_BYTES = 6 * 1024 * 1024;

function tipoDaImagem(buf: Buffer): string {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return "";
}

function tabela() {
  const db = getDbV4();
  db.exec(
    "CREATE TABLE IF NOT EXISTS fotos_ofertas (id TEXT PRIMARY KEY, mime TEXT NOT NULL, dados BLOB NOT NULL, criado_em TEXT NOT NULL)"
  );
  return db;
}

/**
 * Guarda a foto que veio na mensagem original (ex.: grupo de WhatsApp) e devolve o endereco publico
 * dela (/foto/<id>), que serve para o painel e para todos os envios. "" = nao era uma foto valida.
 */
export function salvarFotoDaOferta(base64: string): string {
  try {
    const buf = Buffer.from(base64.replace(/^data:image\/[\w+.-]+;base64,/, ""), "base64");
    if (buf.length === 0 || buf.length > MAX_BYTES) return "";
    const mime = tipoDaImagem(buf);
    if (!mime) return "";
    const db = tabela();
    const id = gerarId("fto");
    db.prepare("INSERT INTO fotos_ofertas (id, mime, dados, criado_em) VALUES (?, ?, ?, ?)").run(
      id,
      mime,
      buf,
      new Date().toISOString()
    );
    // Faxina: fotos com mais de 30 dias
    db.prepare("DELETE FROM fotos_ofertas WHERE criado_em < ?").run(new Date(Date.now() - 30 * 86_400_000).toISOString());
    const base = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
    return `${base}/foto/${id}`;
  } catch {
    return "";
  }
}

export function lerFotoDaOferta(id: string): { mime: string; dados: Buffer } | null {
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(id)) return null;
  const r = tabela().prepare("SELECT mime, dados FROM fotos_ofertas WHERE id = ?").get(id) as
    | { mime: string; dados: Uint8Array }
    | undefined;
  return r ? { mime: r.mime, dados: Buffer.from(r.dados) } : null;
}
