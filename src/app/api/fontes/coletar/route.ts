import { NextResponse } from "next/server";
import { getDb, type Fonte } from "@/lib/db";
import { coletarFonteRss, promobitBloqueadoAteMs, type ResultadoColeta } from "@/lib/coletor";

export const dynamic = "force-dynamic";

let coletandoAgora = false;
let ultimaExecucao: string | null = null;
let novasUltima = 0;

// Agregadores bloqueiam quem consulta demais. No ciclo automatico, cada fonte do Promobit so e
// lida de tempos em tempos e no maximo UMA por rodada (as demais esperam a vez, da mais antiga
// para a mais nova), em vez de todas ao mesmo tempo a cada 20 segundos.
const PROMOBIT_INTERVALO_MIN_MS = 6 * 60_000;
const PROMOBIT_PAUSA_MANUAL_MS = 2_500;
const ultimaTentativa = new Map<string, number>();

function ehPromobit(f: Fonte): boolean {
  return /(^|\.)(promobit|pechinchou)\.com\.br/i.test(f.url || "");
}

function escolherParaCicloAutomatico(todas: Fonte[]): Fonte[] {
  const agora = Date.now();
  const outras = todas.filter((f) => !ehPromobit(f));
  const promobit = todas
    .filter(ehPromobit)
    .filter((f) => agora - (ultimaTentativa.get(f.id) || 0) >= PROMOBIT_INTERVALO_MIN_MS)
    .sort((a, b) => (ultimaTentativa.get(a.id) || 0) - (ultimaTentativa.get(b.id) || 0));
  // Bloqueado pelo Promobit: nao insiste (insistir prolonga o bloqueio)
  const liberado = Date.now() >= promobitBloqueadoAteMs();
  return [...outras, ...(liberado ? promobit.slice(0, 1) : [])];
}
let duplicadasUltima = 0;

export async function GET() {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) as total FROM fontes WHERE tipo = 'rss' AND ativa = 1")
    .get() as { total: number };
  return NextResponse.json({
    rodando: coletandoAgora,
    ultima_execucao: ultimaExecucao,
    novas_ultima: novasUltima,
    duplicadas_ultima: duplicadasUltima,
    fontes_ativas: row.total,
    intervalo_segundos: 20,
  });
}

export async function POST(req: Request) {
  const db = getDb();
  const body = (await req.json().catch(() => ({}))) as {
    fonte_id?: string;
    automatico?: boolean;
  };

  if (coletandoAgora && body.automatico) {
    return NextResponse.json({ pulado: true, motivo: "Coleta anterior ainda em andamento.", resultados: [] });
  }

  const todasAtivas = (
    body.fonte_id
      ? db.prepare("SELECT * FROM fontes WHERE id = ?").all(body.fonte_id)
      : db.prepare("SELECT * FROM fontes WHERE tipo = 'rss' AND ativa = 1").all()
  ) as unknown as Fonte[];
  const fontes = body.automatico ? escolherParaCicloAutomatico(todasAtivas) : todasAtivas;

  if (fontes.length === 0) {
    return NextResponse.json({ resultados: [], novas: 0, duplicadas: 0 });
  }

  coletandoAgora = true;
  try {
    // Promobit/Pechinchou: uma de cada vez, com pausa. O resto continua em paralelo.
    const coletarUma = async (f: Fonte) => {
      ultimaTentativa.set(f.id, Date.now());
      return coletarFonteRss(f);
    };
    const seriais = fontes.filter(ehPromobit);
    const paralelas = fontes.filter((f) => !ehPromobit(f));
    const porId = new Map<string, PromiseSettledResult<ResultadoColeta>>();
    const rodadaSerial = (async () => {
      for (let i = 0; i < seriais.length; i++) {
        const f = seriais[i]!;
        if (i > 0) await new Promise((r) => setTimeout(r, PROMOBIT_PAUSA_MANUAL_MS));
        const [r] = await Promise.allSettled([coletarUma(f)]);
        porId.set(f.id, r!);
      }
    })();
    const rodadaParalela = Promise.allSettled(paralelas.map((f) => coletarUma(f))).then((rs) =>
      rs.forEach((r, i) => porId.set(paralelas[i]!.id, r))
    );
    await Promise.all([rodadaSerial, rodadaParalela]);
    const settled = fontes.map((f) => porId.get(f.id)!);
    const resultados: ResultadoColeta[] = settled.map((item, i) => {
      if (item.status === "fulfilled") return item.value;
      return {
        fonte_id: fontes[i].id,
        fonte_nome: fontes[i].nome,
        lidas: 0,
        novas: 0,
        duplicadas: 0,
        filtradas: 0,
        erro: item.reason instanceof Error ? item.reason.message : "Erro inesperado na coleta.",
      };
    });

    const novas = resultados.reduce((acc, r) => acc + (r.novas || 0), 0);
    const duplicadas = resultados.reduce((acc, r) => acc + (r.duplicadas || 0), 0);
    ultimaExecucao = new Date().toISOString();
    novasUltima = novas;
    duplicadasUltima = duplicadas;

    return NextResponse.json({ resultados, novas, duplicadas });
  } finally {
    coletandoAgora = false;
  }
}