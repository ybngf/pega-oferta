"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/page-header";

interface Grupo {
  jid: string;
  nome: string;
  participantes: number;
  instancia: string;
  souAdmin: boolean;
  olheira: boolean;
  so_admins_enviam: boolean;
  so_admins_editam: boolean;
  so_admins_adicionam: boolean;
  aprovacao_entrada: boolean;
}
interface Conta {
  id: string;
  nome: string;
  estado: string;
  numero: string | null;
  papel: "normal" | "scout";
}
interface Ddi {
  modo: string;
  ddis: string[] | string;
}
interface Config {
  ddi: Ddi;
  acao_entrada: string;
  pedidos: string;
  pico: { entradas: number; minutos: number; estrangeiros: number; grupos: number; acao: string };
  atraso_min: number;
  atraso_max: number;
  alertas: { telegram_conexao_id: string; webhook_url: string; whatsapp_numero: string };
  olheira: { blacklist_auto: boolean; apagar: boolean; remover: boolean };
}
interface Regra {
  id: string;
  tipo: "branco" | "negro";
  grupo: string;
  telefone: string;
  lid: string;
  motivo: string;
  expira_em: string;
  vencida: boolean;
}
interface Dados {
  online: boolean;
  grupos: Grupo[];
  contas: Conta[];
  protecao: Array<{ jid: string; protegido: boolean; ddi: Ddi | null }>;
  regras: Regra[];
  config: Config;
  resumo: { protegidos: number; bloqueadas_7d: number; incidentes_7d: number };
  telegrams: Array<{ id: string; nome: string }>;
}
interface Tarefa {
  id: string;
  jid: string;
  nome: string;
  acao: string;
  status: string;
  tentativas: number;
  erro: string;
}
interface Evento {
  id: string;
  em: string;
  tipo: string;
  grupo_nome: string;
  grupo: string;
  telefone: string;
  lid: string;
  origem: string;
  resultado: string;
  detalhe: string;
  critico: number;
  tem_midia: number;
}

type Campo = "so_admins_enviam" | "so_admins_editam" | "so_admins_adicionam" | "aprovacao_entrada";

const AJUSTES: Array<{ id: Campo; nome: string }> = [
  { id: "so_admins_enviam", nome: "Só admins enviam mensagens" },
  { id: "so_admins_editam", nome: "Só admins editam os dados do grupo" },
  { id: "so_admins_adicionam", nome: "Só admins adicionam membros" },
  { id: "aprovacao_entrada", nome: "Aprovar novos membros" },
];
const NOMES: Record<string, string> = {
  ...Object.fromEntries(AJUSTES.map((a) => [a.id, a.nome])),
  revogar_link: "Redefinir link de convite",
  remover: "Remover",
  aprovar: "Aprovar entrada",
  rejeitar: "Rejeitar entrada",
};
const STATUS: Record<string, string> = {
  pendente: "Na fila",
  executando: "Fazendo…",
  ok: "Feito",
  erro: "Falhou",
  cancelada: "Cancelado",
};

const botao = "inline-flex h-10 items-center rounded-[10px] border border-linha px-4 text-sm font-semibold text-tinta transition hover:bg-superficie disabled:opacity-40";
const principal = "inline-flex h-10 items-center rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto transition hover:bg-acao-forte disabled:opacity-40";
const campo = "h-10 rounded-[10px] border border-linha bg-superficie px-3 text-sm text-tinta";
const caixa = "rounded-[14px] border border-linha bg-superficie p-4";

async function enviar(corpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch("/api/seguranca", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const d = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(d.erro || "Não deu certo."));
  return d;
}

export default function SegurancaPage() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [aba, setAba] = useState<"grupos" | "listas" | "historico" | "config">("grupos");
  const [aviso, setAviso] = useState("");

  const carregar = useCallback(async () => {
    const res = await fetch("/api/seguranca", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setDados((await res.json()) as Dados);
    else setAviso("Não consegui carregar os dados de segurança.");
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const agir = useCallback(
    async (corpo: Record<string, unknown>, ok = "Salvo.") => {
      try {
        const d = await enviar(corpo);
        setAviso(ok);
        await carregar();
        return d;
      } catch (e) {
        setAviso(e instanceof Error ? e.message : "Não deu certo.");
        return null;
      }
    },
    [carregar]
  );

  if (!dados) return <p className="text-sm text-tinta-3">{aviso || "Carregando…"}</p>;
  const olheiras = dados.contas.filter((c) => c.papel === "scout");

  return (
    <div className="space-y-6">
      <PageHeader subtitulo="Feche os grupos, controle quem entra e seja avisado quando algo estranho acontecer." />

      {!dados.online && (
        <div className="rounded-[12px] border border-linha bg-alerta-suave px-4 py-3 text-sm text-alerta">
          O serviço do WhatsApp está fora do ar: os grupos não aparecem e nada é monitorado.
        </div>
      )}
      {aviso && (
        <button type="button" onClick={() => setAviso("")} className={`${caixa} w-full text-left text-sm text-tinta`}>
          {aviso}
        </button>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Grupos protegidos", dados.resumo.protegidos],
          ["Entradas barradas (7 dias)", dados.resumo.bloqueadas_7d],
          ["Incidentes (7 dias)", dados.resumo.incidentes_7d],
          [
            "Olheira",
            !olheiras.length ? "Não configurada" : olheiras.some((c) => c.estado === "conectado") ? "Ligada" : "Desconectada",
          ],
        ].map(([rotulo, valor]) => (
          <div key={rotulo} className={caixa}>
            <p className="text-xs text-tinta-3">{rotulo}</p>
            <p className="mt-1 text-xl font-semibold text-tinta">{valor}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-1 border-b border-linha" role="tablist">
        {(
          [
            ["grupos", "Grupos"],
            ["listas", "Listas e DDI"],
            ["historico", "Histórico"],
            ["config", "Configurações"],
          ] as const
        ).map(([id, nome]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={aba === id}
            onClick={() => setAba(id)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold ${aba === id ? "border-fogo text-tinta" : "border-transparent text-tinta-3"}`}
          >
            {nome}
          </button>
        ))}
      </div>

      {aba === "grupos" && <Grupos dados={dados} agir={agir} recarregar={carregar} />}
      {aba === "listas" && <Listas dados={dados} agir={agir} />}
      {aba === "historico" && <Historico grupos={dados.grupos} />}
      {aba === "config" && <Configuracoes dados={dados} agir={agir} />}
    </div>
  );
}

type Agir = (corpo: Record<string, unknown>, ok?: string) => Promise<Record<string, unknown> | null>;

function Grupos({ dados, agir, recarregar }: { dados: Dados; agir: Agir; recarregar: () => Promise<void> }) {
  const [marcados, setMarcados] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [mudancas, setMudancas] = useState<Partial<Record<Campo, boolean>>>({});
  const [link, setLink] = useState(false);
  const [previa, setPrevia] = useState<null | { alvos: Array<Grupo & { mudancas: Record<string, boolean> }>; fora: Array<[Grupo, string]> }>(null);
  const [lote, setLote] = useState("");
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);

  const visiveis = dados.grupos.filter((g) => g.nome.toLowerCase().includes(busca.trim().toLowerCase()));
  const escolhidos = dados.grupos.filter((g) => marcados.includes(g.jid));
  const protecao = new Map(dados.protecao.map((p) => [p.jid, p]));
  const terminou = tarefas.length > 0 && tarefas.every((t) => !["pendente", "executando"].includes(t.status));

  useEffect(() => {
    if (!lote || terminou) return;
    const ler = async () => {
      const res = await fetch(`/api/seguranca?lote=${encodeURIComponent(lote)}`, { cache: "no-store" }).catch(() => null);
      if (res?.ok) setTarefas(((await res.json()) as { tarefas: Tarefa[] }).tarefas);
    };
    ler();
    const t = setInterval(ler, 2000);
    return () => clearInterval(t);
  }, [lote, terminou]);

  useEffect(() => {
    if (terminou) recarregar();
  }, [terminou, recarregar]);

  function simular(pedido: Partial<Record<Campo, boolean>>, redefinir: boolean) {
    const alvos: Array<Grupo & { mudancas: Record<string, boolean> }> = [];
    const fora: Array<[Grupo, string]> = [];
    for (const g of escolhidos) {
      if (!g.souAdmin) {
        fora.push([g, "sua conta não é admin"]);
        continue;
      }
      const m: Record<string, boolean> = {};
      for (const { id } of AJUSTES) if (pedido[id] !== undefined && g[id] !== pedido[id]) m[id] = pedido[id]!;
      if (redefinir) m.revogar_link = true;
      if (Object.keys(m).length) alvos.push({ ...g, mudancas: m });
      else fora.push([g, "já está assim"]);
    }
    setPrevia({ alvos, fora });
  }

  async function aplicar() {
    if (!previa) return;
    const redefine = previa.alvos.some((g) => g.mudancas.revogar_link);
    if (redefine && !window.confirm(`Redefinir o link de ${previa.alvos.length} grupo(s)? Os links antigos param de funcionar e não voltam.`)) return;
    const d = await agir({ acao: "lote", grupos: previa.alvos, confirmar_link: redefine }, "Fila criada. Acompanhe abaixo.");
    if (d) {
      setTarefas([]);
      setLote(String(d.lote));
      setPrevia(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input className={campo} placeholder="Buscar grupo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button type="button" className={botao} onClick={() => setMarcados(visiveis.map((g) => g.jid))}>
          Selecionar todos
        </button>
        <button type="button" className={botao} onClick={() => setMarcados([])}>
          Limpar
        </button>
        <span className="text-sm text-tinta-3">{escolhidos.length} selecionado(s)</span>
      </div>

      <ul className={`${caixa} max-h-80 space-y-2 overflow-y-auto`}>
        {visiveis.length === 0 && <li className="text-sm text-tinta-3">Nenhum grupo encontrado.</li>}
        {visiveis.map((g) => (
          <li key={g.jid}>
            <label className="flex flex-wrap items-center gap-2 text-sm text-tinta">
              <input
                type="checkbox"
                checked={marcados.includes(g.jid)}
                onChange={() => setMarcados((a) => (a.includes(g.jid) ? a.filter((j) => j !== g.jid) : [...a, g.jid]))}
              />
              <span className="font-semibold">{g.nome}</span>
              <span className="text-tinta-3">{g.participantes} membros</span>
              {!g.souAdmin && <span className="selo selo-alerta">sem admin</span>}
              {protecao.get(g.jid)?.protegido && <span className="selo selo-ok">monitorado</span>}
              {protecao.get(g.jid)?.ddi && <span className="selo selo-alerta">DDI próprio</span>}
              {g.olheira && <span className="selo selo-ok">com olheira</span>}
              {g.so_admins_enviam && <span className="text-xs text-tinta-3">fechado</span>}
              {g.aprovacao_entrada && <span className="text-xs text-tinta-3">com aprovação</span>}
            </label>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={principal} disabled={!escolhidos.length} onClick={() => agir({ acao: "proteger", valor: true, grupos: escolhidos }, "Monitoramento ligado.")}>
          Monitorar
        </button>
        <button type="button" className={botao} disabled={!escolhidos.length} onClick={() => agir({ acao: "proteger", valor: false, grupos: escolhidos }, "Monitoramento desligado.")}>
          Parar de monitorar
        </button>
        <button type="button" className={`${botao} text-erro`} disabled={!escolhidos.length} onClick={() => simular({ aprovacao_entrada: true }, true)}>
          Botão de pânico
        </button>
      </div>

      <div className={`${caixa} space-y-3`}>
        <p className="text-sm font-semibold text-tinta">Permissões em lote</p>
        {AJUSTES.map((a) => (
          <label key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-sm text-tinta">
            {a.nome}
            <select
              className={campo}
              value={mudancas[a.id] === undefined ? "" : mudancas[a.id] ? "sim" : "nao"}
              onChange={(e) => {
                setPrevia(null);
                setMudancas((m) => ({ ...m, [a.id]: e.target.value ? e.target.value === "sim" : undefined }));
              }}
            >
              <option value="">Não mexer</option>
              <option value="sim">Ativar</option>
              <option value="nao">Desativar</option>
            </select>
          </label>
        ))}
        {["Impedir membros de compartilhar o link/QR", "Desativar “Enviar histórico de mensagens”"].map((n) => (
          <p key={n} className="flex flex-wrap justify-between gap-2 text-sm text-tinta-3">
            {n}
            <span>Não disponível nesta versão: ajuste no celular</span>
          </p>
        ))}
        <label className="flex items-center gap-2 text-sm text-tinta">
          <input type="checkbox" checked={link} onChange={(e) => { setPrevia(null); setLink(e.target.checked); }} />
          Redefinir o link de convite (pede confirmação)
        </label>
        <button type="button" className={principal} disabled={!escolhidos.length} onClick={() => simular(mudancas, link)}>
          Simular
        </button>
      </div>

      {previa && (
        <div className={`${caixa} space-y-2 text-sm text-tinta`}>
          <p className="font-semibold">
            {previa.alvos.length} grupo(s) serão alterados; {previa.fora.length} ficam como estão.
          </p>
          {previa.alvos.map((g) => (
            <p key={g.jid}>
              {g.nome}: {Object.entries(g.mudancas).map(([k, v]) => `${NOMES[k]}${k === "revogar_link" ? "" : v ? " (ativar)" : " (desativar)"}`).join(", ")}
            </p>
          ))}
          {previa.fora.map(([g, porque]) => (
            <p key={g.jid} className="text-tinta-3">
              {g.nome}: {porque}
            </p>
          ))}
          <button type="button" className={principal} disabled={!previa.alvos.length} onClick={aplicar}>
            Aplicar
          </button>
        </div>
      )}

      {lote && (
        <div className={`${caixa} space-y-2 text-sm text-tinta`}>
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">
              {tarefas.filter((t) => t.status === "ok").length} de {tarefas.length} feitos ·{" "}
              {tarefas.filter((t) => t.status === "erro").length} com erro
            </p>
            {!terminou && (
              <button type="button" className={botao} onClick={() => agir({ acao: "cancelar_lote", lote }, "Fila cancelada.")}>
                Cancelar o que falta
              </button>
            )}
          </div>
          {tarefas.map((t) => (
            <p key={t.id} className={t.status === "erro" ? "text-erro" : ""}>
              {t.nome || t.jid} · {NOMES[t.acao] || t.acao}: {STATUS[t.status] || t.status}
              {t.erro ? ` (${t.erro}${t.status === "pendente" ? `, tentativa ${t.tentativas}` : ""})` : ""}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function Listas({ dados, agir }: { dados: Dados; agir: Agir }) {
  const vazio = { tipo: "negro", grupo: "", numero: "", motivo: "", expira_em: "" };
  const [nova, setNova] = useState(vazio);
  const [ddi, setDdi] = useState({ grupo: "", modo: dados.config.ddi.modo, ddis: String(dados.config.ddi.ddis) });
  const nomeDe = (jid: string) => (jid ? dados.grupos.find((g) => g.jid === jid)?.nome || jid : "Todos os grupos");
  const opcoes = dados.grupos.map((g) => (
    <option key={g.jid} value={g.jid}>
      {g.nome}
    </option>
  ));

  function escolherGrupoDdi(grupo: string) {
    const proprio = dados.protecao.find((p) => p.jid === grupo)?.ddi;
    const base = grupo ? proprio : dados.config.ddi;
    setDdi({ grupo, modo: base?.modo ?? "herdar", ddis: String(base?.ddis ?? "") });
  }

  async function salvarDdi() {
    if (ddi.grupo) await agir({ acao: "ddi_grupo", grupos: [{ jid: ddi.grupo }], ddi });
    else await agir({ acao: "config", config: { ddi } });
  }

  return (
    <div className="space-y-4">
      <div className={`${caixa} space-y-3`}>
        <p className="text-sm font-semibold text-tinta">Filtro por país (DDI)</p>
        <div className="flex flex-wrap gap-2">
          <select className={campo} value={ddi.grupo} onChange={(e) => escolherGrupoDdi(e.target.value)}>
            <option value="">Todos os grupos</option>
            {opcoes}
          </select>
          <select className={campo} value={ddi.modo} onChange={(e) => setDdi({ ...ddi, modo: e.target.value })}>
            {ddi.grupo && <option value="herdar">Seguir a regra geral</option>}
            <option value="desligado">Sem filtro</option>
            <option value="bloquear">Bloquear estes DDIs</option>
            <option value="permitir">Permitir só estes DDIs</option>
          </select>
          <input className={campo} placeholder="+55, +351" value={ddi.ddis} onChange={(e) => setDdi({ ...ddi, ddis: e.target.value })} />
          <button type="button" className={principal} onClick={salvarDdi}>
            Salvar
          </button>
        </div>
      </div>

      <form
        className={`${caixa} flex flex-wrap items-end gap-2`}
        onSubmit={async (e) => {
          e.preventDefault();
          const expira_em = nova.expira_em ? `${nova.expira_em}T23:59:59-03:00` : "";
          if (await agir({ acao: "regra", ...nova, expira_em }, "Número salvo.")) setNova(vazio);
        }}
      >
        <select className={campo} value={nova.tipo} onChange={(e) => setNova({ ...nova, tipo: e.target.value })}>
          <option value="negro">Bloquear (blacklist)</option>
          <option value="branco">Liberar / oficial (whitelist)</option>
        </select>
        <select className={campo} value={nova.grupo} onChange={(e) => setNova({ ...nova, grupo: e.target.value })}>
          <option value="">Todos os grupos</option>
          {opcoes}
        </select>
        <input className={campo} required placeholder="+55 11 98888-7777" value={nova.numero} onChange={(e) => setNova({ ...nova, numero: e.target.value })} />
        <input className={campo} placeholder="Motivo" value={nova.motivo} onChange={(e) => setNova({ ...nova, motivo: e.target.value })} />
        <label className="text-xs text-tinta-3">
          Vale até (vazio = sempre)
          <input type="date" className={`${campo} block`} value={nova.expira_em} onChange={(e) => setNova({ ...nova, expira_em: e.target.value })} />
        </label>
        <button type="submit" className={principal}>
          Adicionar
        </button>
      </form>

      <ul className={`${caixa} space-y-2 text-sm text-tinta`}>
        {dados.regras.length === 0 && <li className="text-tinta-3">Nenhum número nas listas.</li>}
        {dados.regras.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className={`selo ${r.tipo === "negro" ? "selo-erro" : "selo-ok"}`}>{r.tipo === "negro" ? "bloqueado" : "oficial"}</span>{" "}
              {r.telefone || `LID ${r.lid}`} · {nomeDe(r.grupo)}
              {r.motivo ? ` · ${r.motivo}` : ""}
              {r.expira_em ? ` · ${r.vencida ? "venceu" : "até"} ${new Date(r.expira_em).toLocaleDateString("pt-BR")}` : ""}
            </span>
            <button type="button" className={botao} onClick={() => agir({ acao: "remover_regra", id: r.id }, "Removido.")}>
              Tirar
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Historico({ grupos }: { grupos: Grupo[] }) {
  const [filtro, setFiltro] = useState({ grupo: "", tipo: "", ddi: "", de: "", ate: "" });
  const [eventos, setEventos] = useState<Evento[]>([]);

  useEffect(() => {
    const ler = async () => {
      const q = new URLSearchParams({ eventos: "1", ...filtro });
      const res = await fetch(`/api/seguranca?${q}`, { cache: "no-store" }).catch(() => null);
      if (res?.ok) setEventos(((await res.json()) as { eventos: Evento[] }).eventos);
    };
    ler();
    const t = setInterval(ler, 10_000);
    return () => clearInterval(t);
  }, [filtro]);

  const mudar = (k: keyof typeof filtro, v: string) => setFiltro((f) => ({ ...f, [k]: v }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <select className={campo} value={filtro.grupo} onChange={(e) => mudar("grupo", e.target.value)}>
          <option value="">Todos os grupos</option>
          {grupos.map((g) => (
            <option key={g.jid} value={g.jid}>
              {g.nome}
            </option>
          ))}
        </select>
        <select className={campo} value={filtro.tipo} onChange={(e) => mudar("tipo", e.target.value)}>
          <option value="">Todos os tipos</option>
          <option value="entrada">Entradas</option>
          <option value="pedido">Pedidos de entrada</option>
          <option value="incidente">Incidentes</option>
          <option value="anti_raid">Ataques (pico)</option>
          <option value="acao">Ações nos grupos</option>
          <option value="config">Mudanças nas regras</option>
        </select>
        <input className={campo} placeholder="DDI (+62)" value={filtro.ddi} onChange={(e) => mudar("ddi", e.target.value)} />
        <input type="date" className={campo} value={filtro.de} onChange={(e) => mudar("de", e.target.value)} aria-label="De" />
        <input type="date" className={campo} value={filtro.ate} onChange={(e) => mudar("ate", e.target.value)} aria-label="Até" />
      </div>
      <ul className="space-y-2">
        {eventos.length === 0 && <li className={`${caixa} text-sm text-tinta-3`}>Nada registrado com esse filtro.</li>}
        {eventos.map((e) => (
          <li key={e.id} className={`${caixa} text-sm text-tinta`}>
            <span className={`selo ${e.critico ? "selo-erro" : "selo-ok"}`}>{e.resultado || e.tipo}</span>{" "}
            <span className="font-semibold">{e.tipo.replace("_", " ")}</span> · {new Date(e.em).toLocaleString("pt-BR")}
            {e.grupo_nome ? ` · ${e.grupo_nome}` : ""}
            {e.telefone || e.lid ? ` · ${e.telefone || `LID ${e.lid}`}` : ""}
            {e.telefone && e.lid ? ` (LID ${e.lid})` : ""}
            {e.origem ? ` · ${e.origem}` : ""}
            {e.detalhe && <p className="mt-1 whitespace-pre-wrap break-words text-tinta-2">{e.detalhe}</p>}
            {Boolean(e.tem_midia) && (
              <a className="mt-1 inline-block underline" href={`/api/seguranca/midia?id=${e.id}`}>
                Baixar evidência
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Configuracoes({ dados, agir }: { dados: Dados; agir: Agir }) {
  const [c, setC] = useState<Config>(dados.config);
  const numero = (rotulo: string, valor: number, mudar: (n: number) => void) => (
    <label className="text-xs text-tinta-3">
      {rotulo}
      <input type="number" min={0} className={`${campo} block w-32`} value={valor} onChange={(e) => mudar(Number(e.target.value))} />
    </label>
  );
  const chave = (rotulo: string, k: keyof Config["olheira"]) => (
    <label className="flex items-center gap-2 text-sm text-tinta">
      <input type="checkbox" checked={c.olheira[k]} onChange={(e) => setC({ ...c, olheira: { ...c.olheira, [k]: e.target.checked } })} />
      {rotulo}
    </label>
  );
  // O filtro de DDI geral e editado na outra aba: aqui nao vai junto
  const { ddi: _ddi, ...semDdi } = c;

  return (
    <div className="space-y-4">
      <div className={`${caixa} space-y-3`}>
        <p className="text-sm font-semibold text-tinta">Entradas (vale nos grupos monitorados)</p>
        <label className="flex flex-wrap items-center justify-between gap-2 text-sm text-tinta">
          Quando quem entra viola uma regra
          <select className={campo} value={c.acao_entrada} onChange={(e) => setC({ ...c, acao_entrada: e.target.value })}>
            <option value="observar">Só registrar</option>
            <option value="avisar">Avisar</option>
            <option value="remover">Remover</option>
            <option value="remover_avisar">Remover e avisar</option>
          </select>
        </label>
        <label className="flex flex-wrap items-center justify-between gap-2 text-sm text-tinta">
          Pedidos de entrada
          <select className={campo} value={c.pedidos} onChange={(e) => setC({ ...c, pedidos: e.target.value })}>
            <option value="observar">Só registrar</option>
            <option value="decidir">Aprovar ou rejeitar pelas regras</option>
          </select>
        </label>
        <p className="text-sm font-semibold text-tinta">Pico de entradas (anti-raid)</p>
        <div className="flex flex-wrap gap-3">
          {numero("Entradas (X)", c.pico.entradas, (n) => setC({ ...c, pico: { ...c.pico, entradas: n } }))}
          {numero("Em minutos (Y)", c.pico.minutos, (n) => setC({ ...c, pico: { ...c.pico, minutos: n } }))}
          {numero("Ou estrangeiros", c.pico.estrangeiros, (n) => setC({ ...c, pico: { ...c.pico, estrangeiros: n } }))}
          {numero("Em quantos grupos", c.pico.grupos, (n) => setC({ ...c, pico: { ...c.pico, grupos: n } }))}
          <label className="text-xs text-tinta-3">
            O que fazer
            <select className={`${campo} block`} value={c.pico.acao} onChange={(e) => setC({ ...c, pico: { ...c.pico, acao: e.target.value } })}>
              <option value="alertar">Só alertar</option>
              <option value="aprovacao">Alertar e ligar aprovação</option>
              <option value="aprovacao_link">Aprovação + redefinir link (sem volta)</option>
            </select>
          </label>
        </div>
        <p className="text-sm font-semibold text-tinta">Intervalo entre ações (proteção contra bloqueio)</p>
        <div className="flex flex-wrap gap-3">
          {numero("Mínimo (s)", c.atraso_min, (n) => setC({ ...c, atraso_min: n }))}
          {numero("Máximo (s)", c.atraso_max, (n) => setC({ ...c, atraso_max: n }))}
        </div>
      </div>

      <div className={`${caixa} space-y-3`}>
        <p className="text-sm font-semibold text-tinta">Conta olheira</p>
        <p className="text-sm text-tinta-3">
          Conecte um segundo número em Conexões, coloque-o nos grupos como membro comum e marque aqui. Ela nunca envia ofertas.
        </p>
        {dados.contas.map((conta) => (
          <label key={conta.id} className="flex flex-wrap items-center justify-between gap-2 text-sm text-tinta">
            {conta.nome} {conta.numero ? `(+${conta.numero})` : ""} · {conta.estado}
            <select
              className={campo}
              disabled={conta.id === "principal"}
              value={conta.papel}
              onChange={(e) => agir({ acao: "papel", instancia: conta.id, papel: e.target.value }, "Papel salvo.")}
            >
              <option value="normal">Conta normal</option>
              <option value="scout">Olheira</option>
            </select>
          </label>
        ))}
        <p className="text-sm text-tinta">Quando a olheira pegar uma mensagem invisível, além de registrar e alertar:</p>
        {chave("Apagar a mensagem com a conta admin", "apagar")}
        {chave("Remover o invasor", "remover")}
        {chave("Colocar na blacklist geral", "blacklist_auto")}
      </div>

      <div className={`${caixa} space-y-3`}>
        <p className="text-sm font-semibold text-tinta">Alertas</p>
        <div className="flex flex-wrap gap-2">
          <select className={campo} value={c.alertas.telegram_conexao_id} onChange={(e) => setC({ ...c, alertas: { ...c.alertas, telegram_conexao_id: e.target.value } })}>
            <option value="">Sem Telegram</option>
            {dados.telegrams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </select>
          <input className={campo} placeholder="URL do webhook" value={c.alertas.webhook_url} onChange={(e) => setC({ ...c, alertas: { ...c.alertas, webhook_url: e.target.value } })} />
          <input className={campo} placeholder="WhatsApp do operador" value={c.alertas.whatsapp_numero} onChange={(e) => setC({ ...c, alertas: { ...c.alertas, whatsapp_numero: e.target.value } })} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={principal} onClick={() => agir({ acao: "config", config: semDdi })}>
          Salvar configurações
        </button>
        <button type="button" className={botao} onClick={() => agir({ acao: "testar_alerta" }, "Alerta de teste enviado.")}>
          Testar alerta (usa o que está salvo)
        </button>
      </div>
    </div>
  );
}
