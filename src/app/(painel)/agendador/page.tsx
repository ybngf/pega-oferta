"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { Gaveta } from "@/components/ui/gaveta";
import { CalendarClock, Copy, ImagePlus, Pause, Pencil, Play, Plus, Repeat, Search, Send, Trash2, X } from "lucide-react";

interface Destino {
  jid: string;
  nome: string;
  instancia: string;
}
interface Resultado {
  jid: string;
  nome: string;
  ok: boolean;
  erro?: string;
}
type Status =
  | "agendada"
  | "enviando"
  | "enviada"
  | "parcial"
  | "erro"
  | "cancelada"
  | "perdida"
  | "recorrente"
  | "pausada"
  | "encerrada";
interface Repeticao {
  dias: number[];
  horarios: string[];
  ate: string;
}
interface Mensagem {
  id: string;
  titulo: string;
  texto: string;
  imagem: string;
  destinos: Destino[];
  enviar_em: string;
  status: Status;
  resultado: Resultado[];
  enviada_em: string;
  recorrencia: Repeticao | null;
  origem_id: string;
}
interface GrupoWa {
  jid: string;
  nome: string;
  participantes?: number;
  espelhando?: boolean;
  instancia?: string;
  instancia_nome?: string;
}

const ROTULO: Record<Status, { texto: string; classe: string }> = {
  agendada: { texto: "Agendada", classe: "selo-info" },
  enviando: { texto: "Enviando...", classe: "selo-alerta" },
  enviada: { texto: "Enviada", classe: "selo-ok" },
  parcial: { texto: "Enviada em parte", classe: "selo-alerta" },
  erro: { texto: "Não enviada", classe: "selo-erro" },
  cancelada: { texto: "Cancelada", classe: "selo-alerta" },
  perdida: { texto: "Perdeu o horário", classe: "selo-erro" },
  recorrente: { texto: "Repetindo", classe: "selo-ok" },
  pausada: { texto: "Pausada", classe: "selo-alerta" },
  encerrada: { texto: "Encerrada", classe: "selo-alerta" },
};

const DIAS = [
  { n: 0, curto: "D", nome: "Domingo", abrev: "dom" },
  { n: 1, curto: "S", nome: "Segunda", abrev: "seg" },
  { n: 2, curto: "T", nome: "Terça", abrev: "ter" },
  { n: 3, curto: "Q", nome: "Quarta", abrev: "qua" },
  { n: 4, curto: "Q", nome: "Quinta", abrev: "qui" },
  { n: 5, curto: "S", nome: "Sexta", abrev: "sex" },
  { n: 6, curto: "S", nome: "Sábado", abrev: "sáb" },
];

function descreverRepeticao(r: Repeticao): string {
  const dias =
    r.dias.length === 7
      ? "Todos os dias"
      : r.dias.length === 5 && [1, 2, 3, 4, 5].every((d) => r.dias.includes(d))
      ? "De segunda a sexta"
      : r.dias
          .slice()
          .sort()
          .map((d) => DIAS[d]?.abrev)
          .join(", ");
  const dataFinal = r.ate ? ` · até ${r.ate.split("-").reverse().join("/")}` : "";
  return `${dias} às ${r.horarios.slice().sort().join(", ")}${dataFinal}`;
}

const FUSO = "America/Sao_Paulo";
const MAX_FOTO_BYTES = 3.5 * 1024 * 1024;

function formatar(iso: string): string {
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      timeZone: FUSO,
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/** Valor para o campo de data e hora (horario do Brasil). */
function paraCampo(iso: string): string {
  const p = new Intl.DateTimeFormat("sv-SE", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
  return p.replace(" ", "T");
}

function daquiUmaHora(): string {
  return paraCampo(new Date(Date.now() + 60 * 60_000).toISOString());
}

export default function AgendadorPage() {
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [grupos, setGrupos] = useState<GrupoWa[]>([]);
  const [waOnline, setWaOnline] = useState<boolean | null>(null);
  const [aba, setAba] = useState<"agendadas" | "recorrentes" | "historico">("agendadas");
  const [aberta, setAberta] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [imagem, setImagem] = useState("");
  const [quando, setQuando] = useState(daquiUmaHora());
  const [repetir, setRepetir] = useState(false);
  const [dias, setDias] = useState<number[]>([1, 2, 3, 4, 5]);
  const [horarios, setHorarios] = useState<string[]>(["09:00"]);
  const [ate, setAte] = useState("");
  const [escolhidos, setEscolhidos] = useState<Record<string, Destino>>({});
  const [busca, setBusca] = useState("");
  const arquivoRef = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    const res = await fetch("/api/agendador", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setMensagens(((await res.json()) as { mensagens: Mensagem[] }).mensagens || []);
  }, []);

  const carregarGrupos = useCallback(async () => {
    const res = await fetch("/api/whatsapp/baileys").catch(() => null);
    if (!res?.ok) {
      setWaOnline(false);
      return;
    }
    const d = (await res.json()) as { estado?: string; grupos?: GrupoWa[] };
    setWaOnline(d.estado === "conectado");
    setGrupos((d.grupos || []).filter((g) => /@g\.us$/.test(g.jid)));
  }, []);

  useEffect(() => {
    carregar();
    carregarGrupos();
    const t = setInterval(carregar, 15_000);
    return () => clearInterval(t);
  }, [carregar, carregarGrupos]);

  function aplicarRepeticao(r: Repeticao | null) {
    setRepetir(Boolean(r));
    setDias(r ? r.dias : [1, 2, 3, 4, 5]);
    setHorarios(r && r.horarios.length ? r.horarios : ["09:00"]);
    setAte(r?.ate || "");
  }

  function abrirNova(base?: Mensagem) {
    setEditandoId(null);
    setTitulo(base?.titulo || "");
    setTexto(base?.texto || "");
    setImagem(base?.imagem || "");
    setQuando(daquiUmaHora());
    aplicarRepeticao(base?.recorrencia || null);
    setEscolhidos(Object.fromEntries((base?.destinos || []).map((d) => [d.jid, d])));
    setBusca("");
    setAberta(true);
  }

  function abrirEdicao(m: Mensagem) {
    setEditandoId(m.id);
    setTitulo(m.titulo);
    setTexto(m.texto);
    setImagem(m.imagem);
    setQuando(paraCampo(m.enviar_em));
    aplicarRepeticao(m.recorrencia);
    setEscolhidos(Object.fromEntries(m.destinos.map((d) => [d.jid, d])));
    setBusca("");
    setAberta(true);
  }

  function alternar(g: GrupoWa) {
    setEscolhidos((atual) => {
      const novo = { ...atual };
      if (novo[g.jid]) delete novo[g.jid];
      else novo[g.jid] = { jid: g.jid, nome: g.nome, instancia: g.instancia || "" };
      return novo;
    });
  }

  function lerFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(arquivo.type)) {
      setAviso({ tipo: "erro", texto: "Use uma foto PNG, JPG ou WEBP." });
      return;
    }
    if (arquivo.size > MAX_FOTO_BYTES) {
      setAviso({ tipo: "erro", texto: "A foto passou de 3,5 MB. Escolha uma menor." });
      return;
    }
    const leitor = new FileReader();
    leitor.onload = () => setImagem(String(leitor.result || ""));
    leitor.readAsDataURL(arquivo);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setAviso(null);
    try {
      const res = await fetch(editandoId ? `/api/agendador?id=${encodeURIComponent(editandoId)}` : "/api/agendador", {
        method: editandoId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titulo,
          texto,
          imagem,
          destinos: Object.values(escolhidos),
          ...(repetir ? { repetir: { dias, horarios, ate } } : { quando }),
        }),
      });
      const d = (await res.json().catch(() => ({}))) as { erro?: string };
      if (!res.ok) {
        setAviso({ tipo: "erro", texto: d.erro || "Não foi possível agendar." });
        return;
      }
      setAberta(false);
      setAba(repetir ? "recorrentes" : "agendadas");
      setAviso({ tipo: "ok", texto: editandoId ? "Mensagem atualizada." : repetir ? "Repetição criada." : "Mensagem agendada." });
      await carregar();
    } finally {
      setSalvando(false);
    }
  }

  async function acao(id: string, a: "cancelar" | "enviar_agora" | "pausar" | "retomar") {
    const res = await fetch(`/api/agendador?id=${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: a }),
    });
    const d = (await res.json().catch(() => ({}))) as { erro?: string; detalhe?: string };
    setAviso(
      res.ok
        ? {
            tipo: "ok",
            texto:
              a === "cancelar"
                ? "Mensagem cancelada."
                : a === "pausar"
                ? "Repetição pausada."
                : a === "retomar"
                ? "Repetição retomada."
                : d.detalhe || "Enviando.",
          }
        : { tipo: "erro", texto: d.erro || "Não deu certo." }
    );
    await carregar();
  }

  async function apagar(id: string) {
    if (!window.confirm("Apagar esta mensagem do histórico?")) return;
    const res = await fetch(`/api/agendador?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const d = (await res.json().catch(() => ({}))) as { erro?: string };
    if (!res.ok) setAviso({ tipo: "erro", texto: d.erro || "Não deu para apagar." });
    await carregar();
  }

  const agendadas = useMemo(
    () =>
      mensagens
        .filter((m) => m.status === "agendada" || m.status === "enviando")
        .sort((a, b) => a.enviar_em.localeCompare(b.enviar_em)),
    [mensagens]
  );
  const recorrentes = useMemo(
    () =>
      mensagens
        .filter((m) => m.status === "recorrente" || m.status === "pausada" || m.status === "encerrada")
        .sort((a, b) => a.enviar_em.localeCompare(b.enviar_em)),
    [mensagens]
  );
  const historico = useMemo(
    () =>
      mensagens.filter(
        (m) => !["agendada", "enviando", "recorrente", "pausada", "encerrada"].includes(m.status)
      ),
    [mensagens]
  );
  const lista = aba === "agendadas" ? agendadas : aba === "recorrentes" ? recorrentes : historico;

  const gruposFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return grupos
      .filter((g) => !q || g.nome.toLowerCase().includes(q))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [grupos, busca]);

  const totalEscolhidos = Object.keys(escolhidos).length;

  return (
    <div className="space-y-6">
      <PageHeader
        subtitulo="Escreva uma mensagem, escolha os grupos e o dia e a hora. O sistema envia sozinho no horário combinado (horário de Brasília)."
        acoes={
          <button
            type="button"
            onClick={() => abrirNova()}
            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto transition hover:bg-acao-forte"
          >
            <Plus className="h-4 w-4" />
            <span>Nova mensagem</span>
          </button>
        }
      />

      {waOnline === false && (
        <div className="rounded-[12px] border border-linha bg-alerta-suave px-4 py-3 text-sm text-alerta">
          O WhatsApp está desconectado. As mensagens agendadas só saem com ele conectado (veja em Conexões). Uma mensagem
          que passa mais de 3 horas do horário sem sair não é enviada.
        </div>
      )}

      {aviso && (
        <div
          className={`flex items-center justify-between gap-3 rounded-[12px] border border-linha px-4 py-3 text-sm ${
            aviso.tipo === "ok" ? "bg-ok-suave text-ok" : "bg-erro-suave text-erro"
          }`}
        >
          <span>{aviso.texto}</span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex gap-1 border-b border-linha" role="tablist">
        {(
          [
            { id: "agendadas", rotulo: `Agendadas (${agendadas.length})` },
            { id: "recorrentes", rotulo: `Repetições (${recorrentes.length})` },
            { id: "historico", rotulo: `Histórico (${historico.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={aba === t.id}
            onClick={() => setAba(t.id)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              aba === t.id ? "border-fogo text-tinta" : "border-transparent text-tinta-3 hover:text-tinta"
            }`}
          >
            {t.rotulo}
          </button>
        ))}
      </div>

      {lista.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-linha bg-superficie p-12 text-center">
          <CalendarClock className="h-8 w-8 text-tinta-3" />
          <p className="mt-3 text-sm font-semibold text-tinta">
            {aba === "agendadas"
              ? "Nenhuma mensagem agendada"
              : aba === "recorrentes"
              ? "Nenhuma repetição criada"
              : "Nada no histórico ainda"}
          </p>
          <p className="mt-1 max-w-md text-xs text-tinta-3">
            {aba === "agendadas"
              ? "Clique em Nova mensagem para programar um aviso, um cupom ou uma promoção."
              : aba === "recorrentes"
              ? "Em Nova mensagem, ligue \"Repetir\" para a mensagem sair toda semana nos dias e horários que você escolher."
              : "As mensagens enviadas, canceladas ou que falharam aparecem aqui."}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {lista.map((m) => {
            const r = ROTULO[m.status];
            const aindaAgendada = m.status === "agendada";
            const modelo = m.status === "recorrente" || m.status === "pausada" || m.status === "encerrada";
            return (
              <li key={m.id} className="rounded-[14px] border border-linha bg-superficie p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`selo ${r.classe}`}>{r.texto}</span>
                      {m.recorrencia && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-tinta-2">
                          <Repeat className="h-3.5 w-3.5" /> {descreverRepeticao(m.recorrencia)}
                        </span>
                      )}
                      {m.origem_id && <span className="text-xs text-tinta-3">· veio de uma repetição</span>}
                      <span className="text-sm font-semibold text-tinta">
                        {m.recorrencia
                          ? m.status === "recorrente"
                            ? `Próximo envio: ${formatar(m.enviar_em)}`
                            : m.status === "pausada"
                            ? `Pausada (o próximo seria ${formatar(m.enviar_em)})`
                            : "Passou da data final"
                          : m.status === "enviada" || m.status === "parcial" || m.status === "erro"
                          ? m.enviada_em
                            ? `Enviada em ${formatar(m.enviada_em)}`
                            : `Era para ${formatar(m.enviar_em)}`
                          : formatar(m.enviar_em)}
                      </span>
                      {m.titulo && <span className="text-xs text-tinta-3">· {m.titulo}</span>}
                    </div>
                    <div className="mt-3 flex gap-3">
                      {m.imagem && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.imagem} alt="" className="h-16 w-16 shrink-0 rounded-[8px] border border-linha object-cover" />
                      )}
                      <p className="line-clamp-4 whitespace-pre-line text-sm text-tinta-2">{m.texto}</p>
                    </div>
                    <p className="mt-3 text-xs text-tinta-3">
                      {m.destinos.length} grupo{m.destinos.length === 1 ? "" : "s"}:{" "}
                      {m.destinos
                        .slice(0, 6)
                        .map((d) => d.nome || d.jid)
                        .join(", ")}
                      {m.destinos.length > 6 ? ` e mais ${m.destinos.length - 6}` : ""}
                    </p>
                    {m.resultado.some((x) => !x.ok) && (
                      <ul className="mt-2 space-y-0.5 text-xs text-erro">
                        {m.resultado
                          .filter((x) => !x.ok)
                          .map((x) => (
                            <li key={x.jid}>
                              {x.nome || x.jid}: {x.erro || "falhou"}
                            </li>
                          ))}
                      </ul>
                    )}
                    {m.status === "perdida" && (
                      <p className="mt-2 text-xs text-erro">
                        O servidor ou o WhatsApp ficaram fora do ar por mais de 3 horas depois do horário, então não enviei para
                        não soltar promoção velha. Use Duplicar para marcar de novo.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {modelo && (
                      <>
                        {m.status !== "encerrada" && (
                          <button
                            type="button"
                            onClick={() => acao(m.id, "enviar_agora")}
                            title="Manda uma cópia agora, sem mudar os próximos horários"
                            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                          >
                            <Send className="h-3.5 w-3.5" /> Enviar agora
                          </button>
                        )}
                        {m.status === "recorrente" ? (
                          <button
                            type="button"
                            onClick={() => acao(m.id, "pausar")}
                            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                          >
                            <Pause className="h-3.5 w-3.5" /> Pausar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => acao(m.id, "retomar")}
                            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                          >
                            <Play className="h-3.5 w-3.5" /> Retomar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => abrirEdicao(m)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                        >
                          <Pencil className="h-3.5 w-3.5" /> Editar
                        </button>
                      </>
                    )}
                    {aindaAgendada && (
                      <>
                        <button
                          type="button"
                          onClick={() => acao(m.id, "enviar_agora")}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                        >
                          <Send className="h-3.5 w-3.5" /> Enviar agora
                        </button>
                        <button
                          type="button"
                          onClick={() => abrirEdicao(m)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                        >
                          <Pencil className="h-3.5 w-3.5" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => acao(m.id, "cancelar")}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                        >
                          <X className="h-3.5 w-3.5" /> Cancelar
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => abrirNova(m)}
                      title="Criar uma nova mensagem a partir desta"
                      className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                    >
                      <Copy className="h-3.5 w-3.5" /> Duplicar
                    </button>
                    {m.status !== "enviando" && (
                      <button
                        type="button"
                        onClick={() => apagar(m.id)}
                        title="Apagar"
                        className="grid h-9 w-9 place-items-center rounded-[10px] border border-linha text-tinta-3 hover:text-erro"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Gaveta
        aberta={aberta}
        onFechar={() => setAberta(false)}
        titulo={editandoId ? "Editar mensagem agendada" : "Nova mensagem agendada"}
        subtitulo="Escreva, escolha os grupos e marque o dia e a hora."
      >
        <form onSubmit={salvar} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">Nome para você (opcional)</label>
            <input
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              maxLength={120}
              placeholder="Ex.: Aviso da Black Friday"
              className="campo"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">Mensagem</label>
            <textarea
              required
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={4000}
              rows={7}
              placeholder={"Escreva a mensagem.\nUse *negrito* e _itálico_ do jeito do WhatsApp."}
              className="campo min-h-[140px] resize-y"
            />
            <p className="mt-1 text-right text-[11px] text-tinta-3">{texto.length}/4000</p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">Foto (opcional)</label>
            {imagem ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imagem} alt="" className="h-20 w-20 rounded-[10px] border border-linha object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setImagem("");
                    if (arquivoRef.current) arquivoRef.current.value = "";
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Tirar foto
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => arquivoRef.current?.click()}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-dashed border-linha-forte px-4 text-sm font-semibold text-tinta-2 hover:bg-rebaixo"
              >
                <ImagePlus className="h-4 w-4" /> Escolher foto
              </button>
            )}
            <input
              ref={arquivoRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => lerFoto(e.target.files?.[0])}
            />
            <p className="mt-1 text-[11px] text-tinta-3">Com foto, a mensagem vai como legenda dela.</p>
          </div>

          <div className="space-y-3 rounded-[12px] border border-linha p-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-tinta">
              <input type="checkbox" checked={repetir} onChange={(e) => setRepetir(e.target.checked)} />
              <Repeat className="h-4 w-4" /> Repetir esta mensagem
            </label>

            {!repetir ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">Dia e hora (horário de Brasília)</label>
                <input
                  required
                  type="datetime-local"
                  value={quando}
                  onChange={(e) => setQuando(e.target.value)}
                  className="campo"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-tinta-2">Dias da semana</label>
                  <div className="flex flex-wrap gap-1.5">
                    {DIAS.map((d) => {
                      const ligado = dias.includes(d.n);
                      return (
                        <button
                          key={d.n}
                          type="button"
                          title={d.nome}
                          aria-pressed={ligado}
                          onClick={() => setDias((atual) => (ligado ? atual.filter((x) => x !== d.n) : [...atual, d.n]))}
                          className={`grid h-9 w-9 place-items-center rounded-full border text-xs font-bold transition ${
                            ligado
                              ? "border-fogo bg-fogo text-white"
                              : "border-linha-forte bg-superficie text-tinta-2 hover:bg-rebaixo"
                          }`}
                        >
                          {d.curto}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1.5 flex gap-3 text-[11px]">
                    <button type="button" onClick={() => setDias([1, 2, 3, 4, 5])} className="font-semibold text-fogo hover:underline">
                      Seg a sex
                    </button>
                    <button type="button" onClick={() => setDias([0, 1, 2, 3, 4, 5, 6])} className="font-semibold text-fogo hover:underline">
                      Todos os dias
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-tinta-2">Horários (horário de Brasília)</label>
                  <div className="space-y-2">
                    {horarios.map((h, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input
                          required
                          type="time"
                          value={h}
                          onChange={(e) => setHorarios((atual) => atual.map((x, j) => (j === i ? e.target.value : x)))}
                          className="campo"
                        />
                        {horarios.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setHorarios((atual) => atual.filter((_, j) => j !== i))}
                            aria-label="Tirar horário"
                            className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-linha text-tinta-3 hover:text-erro"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {horarios.length < 12 && (
                    <button
                      type="button"
                      onClick={() => setHorarios((atual) => [...atual, "18:00"])}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-fogo hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Adicionar horário
                    </button>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-tinta-2">Repetir até (opcional)</label>
                  <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="campo" />
                  <p className="mt-1 text-[11px] text-tinta-3">Sem data final, repete até você pausar ou apagar.</p>
                </div>
              </>
            )}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-semibold text-tinta-2">
                Grupos ({totalEscolhidos} escolhido{totalEscolhidos === 1 ? "" : "s"})
              </label>
              {totalEscolhidos > 0 && (
                <button type="button" onClick={() => setEscolhidos({})} className="text-xs font-semibold text-fogo hover:underline">
                  Limpar
                </button>
              )}
            </div>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-3" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar grupo"
                className="campo pl-9"
              />
            </div>
            <div className="max-h-64 overflow-y-auto rounded-[10px] border border-linha">
              {gruposFiltrados.length === 0 ? (
                <p className="p-4 text-center text-xs text-tinta-3">
                  {waOnline === false
                    ? "WhatsApp desconectado: conecte em Conexões para ver os grupos."
                    : "Nenhum grupo encontrado."}
                </p>
              ) : (
                gruposFiltrados.map((g) => (
                  <label
                    key={g.jid}
                    className={`flex cursor-pointer items-center gap-3 border-b border-linha px-3 py-2.5 text-sm last:border-b-0 hover:bg-rebaixo ${
                      g.espelhando ? "opacity-60" : ""
                    }`}
                  >
                    <input type="checkbox" checked={Boolean(escolhidos[g.jid])} onChange={() => alternar(g)} />
                    <span className="min-w-0 flex-1 truncate text-tinta">{g.nome}</span>
                    {g.espelhando && <span className="text-[11px] text-tinta-3">espelhado</span>}
                    {typeof g.participantes === "number" && (
                      <span className="num text-[11px] text-tinta-3">{g.participantes}</span>
                    )}
                  </label>
                ))
              )}
            </div>
            <p className="mt-1 text-[11px] text-tinta-3">
              Os grupos recebem um de cada vez, com uma pausa de poucos segundos entre eles.
            </p>
          </div>

          <button
            type="submit"
            disabled={salvando || totalEscolhidos === 0 || !texto.trim() || (repetir && (dias.length === 0 || horarios.some((h) => !h)))}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
          >
            <CalendarClock className="h-4 w-4" />
            <span>{salvando ? "Salvando..." : editandoId ? "Salvar alterações" : repetir ? "Criar repetição" : "Agendar mensagem"}</span>
          </button>
        </form>
      </Gaveta>
    </div>
  );
}
