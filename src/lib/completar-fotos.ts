import { getDbGrupos } from "./grupos";
import { extrairMetadadosUrl } from "./scraper-og";
import { fetchSeguro } from "./rede-segura";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
/** Oferta sem foto: tenta de novo no maximo 3 vezes, esperando 10 min entre as tentativas. */
const tentativas = new Map<string, { n: number; ultima: number }>();
const ESPERA_MS = 10 * 60_000;
const MAX_TENTATIVAS = 3;
let rodando = false;

function asinDaAmazon(url: string): string {
  const m = url.match(/amazon\.[a-z.]+\/(?:[^?#]*\/)?(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
  return m ? m[1].toUpperCase() : "";
}

/** A foto existe de verdade? (a Amazon devolve um gif de 1 pixel quando nao tem) */
async function fotoValida(url: string): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetchSeguro(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "image/jpeg,image/png;q=0.9,*/*;q=0.1" },
    });
    clearTimeout(timer);
    if (!r.ok || !(r.headers.get("content-type") || "").startsWith("image/")) {
      await r.body?.cancel().catch(() => {});
      return false;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > 2000 && buf.length <= 8 * 1024 * 1024;
  } catch {
    return false;
  }
}

async function acharFoto(urlOriginal: string, urlAfiliado: string): Promise<{ url: string; origem: string }> {
  // 1. Amazon: a foto do produto tem endereco previsivel pelo codigo (ASIN)
  const asin = asinDaAmazon(urlOriginal) || asinDaAmazon(urlAfiliado);
  if (asin) {
    const url = `https://m.media-amazon.com/images/P/${asin}.01.LZZZZZZZ.jpg`;
    if (await fotoValida(url)) return { url, origem: "amazon-asin" };
  }
  // 2. Imagem da propria pagina do produto (og:image)
  for (const u of [urlOriginal, urlAfiliado]) {
    if (!u || !/^https?:\/\//i.test(u)) continue;
    const meta = await extrairMetadadosUrl(u);
    if (meta.imagemUrl && (await fotoValida(meta.imagemUrl))) return { url: meta.imagemUrl, origem: "og:image" };
    if (u === urlAfiliado) break;
  }
  return { url: "", origem: "" };
}

/**
 * Ofertas sem foto (ultimos 3 dias): procura a foto na Amazon e na pagina do produto e grava na
 * oferta. Ate 6 por rodada. Registra no log o que achou e o que nao achou.
 */
export async function completarFotosDasOfertas(): Promise<{ achadas: number; tentadas: number }> {
  if (rodando) return { achadas: 0, tentadas: 0 };
  rodando = true;
  try {
    const db = getDbGrupos();
    const desde = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const agora = Date.now();
    const candidatas = (
      db
        .prepare(
          `SELECT id, titulo, loja, url_original, url_afiliado FROM ofertas
           WHERE exemplo = 0 AND status != 'descartada' AND COALESCE(imagem_url, '') = '' AND criado_em >= ?
           ORDER BY criado_em DESC LIMIT 40`
        )
        .all(desde) as Array<{ id: string; titulo: string; loja: string; url_original: string; url_afiliado: string }>
    )
      .filter((o) => {
        const t = tentativas.get(o.id);
        return !t || (t.n < MAX_TENTATIVAS && agora - t.ultima >= ESPERA_MS);
      })
      .slice(0, 6);

    const gravar = db.prepare("UPDATE ofertas SET imagem_url = ? WHERE id = ? AND COALESCE(imagem_url, '') = ''");
    let achadas = 0;
    for (const o of candidatas) {
      const t = tentativas.get(o.id) || { n: 0, ultima: 0 };
      tentativas.set(o.id, { n: t.n + 1, ultima: Date.now() });
      const f = await acharFoto(o.url_original, o.url_afiliado);
      if (f.url) {
        gravar.run(f.url, o.id);
        achadas++;
        console.log(`[fotos] ${o.loja} "${o.titulo.slice(0, 50)}": foto achada (${f.origem})`);
      } else {
        // Sem foto em lugar nenhum: usa o cartao gerado pelo sistema (titulo, preco, loja, desconto)
        const base = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/[/]+$/, "");
        if (base) {
          gravar.run(`${base}/oferta-card/${o.id}`, o.id);
          achadas++;
          console.log(`[fotos] ${o.loja} "${o.titulo.slice(0, 50)}": sem foto do produto, usando cartao gerado`);
        } else {
          console.log(`[fotos] ${o.loja} "${o.titulo.slice(0, 50)}": sem foto (NEXT_PUBLIC_APP_URL vazio)`);
        }
      }
    }
    return { achadas, tentadas: candidatas.length };
  } finally {
    rodando = false;
  }
}
