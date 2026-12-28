import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  adicionarRegra,
  filtroDdi,
  lerConfigSeg,
  listarEventos,
  listarGruposSeg,
  registrarEvento,
  removerRegra,
  resumoSeguranca,
  salvarConfigSeg,
  salvarGrupoSeg,
} from "@/lib/seguranca-db";
import { ACOES_LOTE, alertar, cancelarLote, chamarWa, enfileirar, regrasComSituacao, tarefasDoLote } from "@/lib/seguranca";
import { lerTelefones } from "@/lib/seguranca-regras";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const lote = q.get("lote");
  if (lote) return NextResponse.json({ tarefas: tarefasDoLote(lote) });
  if (q.get("eventos")) {
    const f = Object.fromEntries(["grupo", "tipo", "ddi", "de", "ate"].map((k) => [k, q.get(k) || ""]));
    return NextResponse.json({ eventos: listarEventos(f) });
  }
  const wa = await chamarWa("/seguranca-estado").catch(() => null);
  return NextResponse.json({
    online: Boolean(wa),
    grupos: wa?.grupos || [],
    contas: wa?.contas || [],
    protecao: listarGruposSeg(),
    regras: regrasComSituacao(),
    config: lerConfigSeg(),
    resumo: resumoSeguranca(),
  });
}

interface Alvo {
  jid: string;
  nome: string;
  instancia: string;
  /** So o que precisa mudar neste grupo (a tela calcula na simulacao). */
  mudancas?: Record<string, unknown>;
}

const erro = (mensagem: string, status = 400) => NextResponse.json({ erro: mensagem }, { status });

const auditar = (detalhe: string, grupo = "") => registrarEvento({ tipo: "config", grupo, resultado: "salvo", detalhe });

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const alvos = (Array.isArray(b.grupos) ? (b.grupos as Alvo[]) : []).filter((g) => /@g\.us$/.test(String(g?.jid)));

  switch (b.acao) {
    case "lote": {
      const tarefas = alvos.flatMap((g) => {
        const m = g.mudancas || {};
        return ACOES_LOTE.filter((a) => typeof m[a] === "boolean" && (a !== "revogar_link" || m[a] === true)).map((a) => ({
          jid: g.jid,
          nome: g.nome,
          instancia: g.instancia,
          acao: a,
          dados: { valor: m[a] },
        }));
      });
      if (!tarefas.length) return erro("Escolha pelo menos um grupo e uma mudanca.");
      if (tarefas.some((t) => t.acao === "revogar_link") && b.confirmar_link !== true) return erro("Confirme a redefinicao dos links.");
      return NextResponse.json({ lote: enfileirar(tarefas) });
    }
    case "cancelar_lote":
      cancelarLote(String(b.lote || ""));
      return NextResponse.json({ ok: true });
    case "proteger":
      for (const g of alvos) salvarGrupoSeg(g.jid, { protegido: b.valor === true });
      return NextResponse.json({ ok: true });
    case "ddi_grupo": {
      const ddi = b.ddi as { modo?: string; ddis?: string } | null;
      for (const g of alvos) salvarGrupoSeg(g.jid, { ddi: ddi && ddi.modo !== "herdar" ? filtroDdi(ddi) : null });
      return NextResponse.json({ ok: true });
    }
    case "regra": {
      const falha = adicionarRegra({
        tipo: b.tipo === "branco" ? "branco" : "negro",
        grupo: String(b.grupo || ""),
        numero: String(b.numero || ""),
        motivo: String(b.motivo || ""),
        expira_em: String(b.expira_em || ""),
      });
      if (falha) return erro(falha);
      auditar(`Numero adicionado na ${b.tipo === "branco" ? "whitelist" : "blacklist"}: ${String(b.numero).slice(0, 60)}`, String(b.grupo || ""));
      return NextResponse.json({ ok: true });
    }
    case "remover_regra":
      removerRegra(String(b.id || ""));
      auditar("Numero retirado das listas");
      return NextResponse.json({ ok: true });
    case "config":
      {
        const { invalidos } = lerTelefones((b.config as { alertas?: { whatsapp_numero?: string } })?.alertas?.whatsapp_numero);
        if (invalidos.length) return erro(`Numero invalido: ${invalidos.join(", ")}. Use DDD + numero e separe por virgula.`);
      }
      auditar("Configuracoes de seguranca alteradas");
      return NextResponse.json({ config: salvarConfigSeg((b.config || {}) as Record<string, unknown>) });
    case "papel":
      try {
        await chamarWa("/papel", { instancia: b.instancia, papel: b.papel });
        return NextResponse.json({ ok: true });
      } catch (e) {
        return erro(e instanceof Error ? e.message : "Falhou.", 502);
      }
    case "testar_alerta": {
      if (!lerConfigSeg().alertas.whatsapp_numero) return erro("Informe e salve pelo menos um numero.");
      const falhas = await alertar("Teste de alerta.");
      return falhas.length ? erro(`Nao saiu por: ${falhas.join(", ")}`, 502) : NextResponse.json({ ok: true });
    }
    default:
      return erro("Acao invalida.");
  }
}
