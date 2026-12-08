import type { Metadata } from "next";
import { getDbV3 } from "@/lib/db-v3";
import { REDES } from "@/lib/redes";

export const dynamic = "force-dynamic";

/**
 * Pagina publica de captacao: /grupos
 * Mostra so os segmentos que tem um link em cascata ativo (Meus Grupos -> Links de convite em
 * cascata), entao quando voce cria o grupo de Pet ou de Brinquedos ele aparece sozinho.
 * Para mudar textos, marca ou segmentos, edite as constantes aqui embaixo.
 */

const MARCA = "Promobugs";
/** Link em cascata do grupo geral (campanha "promobugs"). */
const SLUG_GERAL = "promobugs";

const SEGMENTOS: Array<{ slug: string; emoji: string; nome: string; promessa: string }> = [
  { slug: "promobugs-tech-info", emoji: "💻", nome: "Tech & Informática", promessa: "Notebook, SSD, monitor, teclado, mouse e tudo que liga na tomada." },
  { slug: "promobugs-celulares", emoji: "📱", nome: "Celulares", promessa: "Smartphones, tablets, fones, carregadores e acessórios." },
  { slug: "promobugs-games", emoji: "🎮", nome: "Games", promessa: "Consoles, jogos, controles e cadeira gamer pelo menor preço." },
  { slug: "promobugs-casa-e-cozinha", emoji: "🏠", nome: "Casa e Cozinha", promessa: "Air fryer, cafeteira, panelas e o que deixa a casa em dia." },
  { slug: "promobugs-beleza-e-cuidados", emoji: "💄", nome: "Beleza e Cuidados", promessa: "Perfumes, maquiagem, skincare e cuidados pessoais." },
  { slug: "promobugs-moda-e-acessorios", emoji: "👗", nome: "Moda e Acessórios", promessa: "Roupas, tênis, relógios e bolsas com desconto de verdade." },
  { slug: "promobugs-fitness-suplementos", emoji: "💪", nome: "Fitness e Suplementos", promessa: "Whey, creatina, equipamentos e tudo para o treino render mais." },
  { slug: "promobugs-bebes-e-criancas", emoji: "👶", nome: "Bebês e Crianças", promessa: "Fraldas, carrinhos e o que a criançada precisa, sem pagar caro." },
  { slug: "promobugs-brinquedos", emoji: "🧸", nome: "Brinquedos", promessa: "Brinquedos e jogos para presentear (ou para você, sem julgamento)." },
  { slug: "promobugs-pet", emoji: "🐾", nome: "Pet", promessa: "Ração, petiscos e acessórios para o seu melhor amigo." },
  { slug: "promobugs-mercado-bebida", emoji: "🛒", nome: "Mercado e Bebidas", promessa: "Compras do mês, bebidas e itens do dia a dia mais baratos." },
  { slug: "promobugs-ferramentas-reforma", emoji: "🔧", nome: "Ferramentas e Reforma", promessa: "Furadeira, kit de ferramentas e material para obra e reparos." },
  { slug: "promobugs-carro-moto", emoji: "🚗", nome: "Carro e Moto", promessa: "Acessórios, peças, capacetes e cuidados com o seu veículo." },
  { slug: "promobugs-livros", emoji: "📚", nome: "Livros", promessa: "Livros, e-readers e papelaria a preço de promoção." },
  { slug: "promobugs-viagem", emoji: "✈️", nome: "Viagem", promessa: "Passagens, hospedagem, malas e tudo para sair do lugar gastando menos." },
];

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: `${MARCA} · Grupos de ofertas no WhatsApp (grátis)`,
  description:
    "Promoções, cupons e erros de preço da Amazon, Mercado Livre, Shopee e mais, no grupo do que você realmente compra. Grátis, e sai quando quiser.",
  openGraph: {
    title: "Até o mais pão-duro da família entra",
    description: "Grupos grátis de ofertas no WhatsApp, um para cada assunto. Escolha o seu.",
    type: "website",
    locale: "pt_BR",
    siteName: MARCA,
  },
  twitter: { card: "summary_large_image", site: "@bugalerta", title: `${MARCA} · Grupos de ofertas`, description: "Grupos grátis de ofertas no WhatsApp, um para cada assunto." },
};

const link = (slug: string) => `/entrar/${slug}?utm_source=landing`;

export default function GruposPage() {
  const ativos = new Set(
    (getDbV3().prepare("SELECT DISTINCT campanha_slug FROM grupos_cascata WHERE ativo = 1").all() as unknown as {
      campanha_slug: string;
    }[]).map((r) => r.campanha_slug)
  );
  const segmentos = SEGMENTOS.filter((s) => ativos.has(s.slug));
  const temGeral = ativos.has(SLUG_GERAL);
  const destinoPrincipal = temGeral ? link(SLUG_GERAL) : segmentos[0] ? link(segmentos[0].slug) : "#segmentos";

  return (
    <div className="lp min-h-screen bg-fundo text-tinta">
      <style>{`
        html { scroll-behavior: smooth; }
        .lp { padding-bottom: 5.5rem; }
        @media (min-width: 768px) { .lp { padding-bottom: 0; } }
        .lp-sublinhado { background-image: linear-gradient(var(--fogo), var(--fogo)); background-repeat: no-repeat; background-size: 100% 0.28em; background-position: 0 92%; }
        .lp-linha { transition: transform .18s ease, border-color .18s ease, background-color .18s ease; }
        .lp-linha:hover { border-color: var(--fogo); transform: translateY(-2px); }
        .lp-linha:active { transform: translateY(0); }
        .lp-entra { animation: lp-entra .6s cubic-bezier(.2,.7,.2,1) both; }
        .lp-entra-2 { animation-delay: .12s; }
        .lp-entra-3 { animation-delay: .24s; }
        @keyframes lp-entra { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } .lp-entra { animation: none; } .lp-linha { transition: none; } }
      `}</style>

      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <span className="font-display text-xl font-extrabold tracking-tight">{MARCA}</span>
        <span className="whitespace-nowrap rounded-full border border-linha-forte px-3 py-1 text-xs font-semibold text-tinta-2">
          <span className="sm:hidden">100% grátis</span>
          <span className="hidden sm:inline">Grupos grátis no WhatsApp</span>
        </span>
      </header>

      <main>
        {/* ---------- Abertura ---------- */}
        <section className="mx-auto grid max-w-5xl gap-10 px-5 pb-14 pt-6 md:grid-cols-[1.15fr_.85fr] md:items-center md:pb-20 md:pt-12">
          <div>
            <p className="lp-entra mb-4 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-fogo">
              Ofertas · cupons · erros de preço
            </p>
            <h1 className="lp-entra lp-entra-2 font-display text-[2.6rem] font-extrabold leading-[1.02] tracking-tight sm:text-6xl">
              Até o mais <span className="lp-sublinhado">pão-duro</span> da família entra.
            </h1>
            <p className="lp-entra lp-entra-3 mt-5 max-w-xl text-lg leading-relaxed text-tinta-2">
              Promoção boa some em minutos. Aqui ela cai no seu WhatsApp, no grupo do assunto que você realmente compra,
              com o link direto. Sem baixar app, sem pagar nada.
            </p>
            <div className="lp-entra lp-entra-3 mt-8 flex flex-col gap-3 sm:flex-row">
              <a
                href={destinoPrincipal}
                className="hidden h-14 items-center justify-center rounded-[14px] bg-fogo px-7 text-base font-bold text-white shadow-sm transition hover:bg-fogo-forte sm:inline-flex"
              >
                {temGeral ? "Quero o grupo geral" : "Quero entrar"}
              </a>
              <a
                href="#segmentos"
                className="inline-flex h-14 items-center justify-center rounded-[14px] border border-linha-forte bg-superficie px-7 text-base font-semibold text-tinta transition hover:border-fogo"
              >
                Escolher meu assunto ↓
              </a>
            </div>
            <p className="mt-4 text-sm text-tinta-3">Grátis · Sai quando quiser · Só oferta, sem corrente</p>
          </div>

          {/* Como a oferta chega: o mesmo formato das mensagens dos grupos */}
          <div className="lp-entra lp-entra-3" aria-label="Exemplo de oferta no grupo">
            <div className="mx-auto max-w-sm rounded-[22px] border border-linha bg-superficie p-4 shadow-sm md:rotate-[1.5deg]">
              <div className="mb-3 flex items-center gap-2 border-b border-linha pb-3">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-fogo-suave text-base">🔥</span>
                <div className="leading-tight">
                  <p className="text-sm font-bold">{MARCA}</p>
                  <p className="text-xs text-tinta-3">grupo de ofertas</p>
                </div>
              </div>
              <div className="rounded-[14px] rounded-tl-[4px] bg-acao-suave p-3.5 text-[15px] leading-relaxed">
                <p className="font-bold">Fone Bluetooth com cancelamento de ruído</p>
                <p className="mt-2">
                  Por <strong>R$ 89,90</strong> <span className="text-tinta-3 line-through">R$ 199,90</span>
                </p>
                <p>Loja: Amazon</p>
                <p className="break-all text-fogo-forte underline">Pegar oferta: link direto</p>
              </div>
              <p className="mt-3 text-center text-[11px] text-tinta-3">Exemplo ilustrativo de como a oferta chega</p>
            </div>
          </div>
        </section>

        {/* ---------- Teste do Julius ---------- */}
        <section className="border-y border-linha bg-superficie">
          <div className="mx-auto max-w-5xl px-5 py-14 md:py-16">
            <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Passa no teste do Julius?</h2>
            <p className="mt-2 max-w-2xl text-tinta-2">
              Aquele que confere o preço de tudo e acha que pagar cheio é crime. Se ele topa, você também topa.
            </p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2">
              {[
                ["Custa dinheiro?", "Zero. Entrar e ficar é de graça."],
                ["Dá trabalho?", "Um toque para entrar. Um toque para sair, quando quiser."],
                ["Vai lotar meu WhatsApp?", "Cada grupo é de um assunto. Silencie e abra só quando for comprar."],
                ["Vale o tempo?", "Basta uma promoção boa para compensar. E entrar não custa nada."],
              ].map(([pergunta, resposta]) => (
                <li key={pergunta} className="flex gap-4 rounded-[16px] border border-linha bg-fundo p-5">
                  <span aria-hidden className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-fogo text-sm font-bold text-white">
                    ✓
                  </span>
                  <div>
                    <p className="font-bold">{pergunta}</p>
                    <p className="mt-1 text-tinta-2">{resposta}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------- Segmentos ---------- */}
        <section id="segmentos" className="mx-auto max-w-5xl scroll-mt-4 px-5 py-14 md:py-20">
          <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Escolha o seu assunto</h2>
          <p className="mt-2 max-w-2xl text-tinta-2">
            Um grupo para cada tipo de compra. Entre em quantos quiser e saia do que não te interessar.
          </p>

          {segmentos.length === 0 ? (
            <p className="mt-8 rounded-[14px] border border-linha bg-superficie p-6 text-tinta-2">
              Os grupos estão sendo preparados. Volte daqui a pouco.
            </p>
          ) : (
            <ul className="mt-8 grid gap-3 sm:grid-cols-2">
              {segmentos.map((s) => (
                <li key={s.slug}>
                  <a
                    href={link(s.slug)}
                    className="lp-linha flex min-h-[84px] items-center gap-3 rounded-[16px] border border-linha bg-superficie p-3.5 sm:gap-4 sm:p-4"
                  >
                    <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-fogo-suave text-xl sm:h-12 sm:w-12 sm:text-2xl">
                      {s.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold leading-tight">{s.nome}</span>
                      <span className="mt-0.5 block text-sm leading-snug text-tinta-2">{s.promessa}</span>
                    </span>
                    <span className="grid h-9 shrink-0 place-items-center rounded-full bg-acao px-3 text-xs font-bold text-acao-texto sm:px-3.5">
                      <span className="sm:hidden" aria-hidden>
                        →
                      </span>
                      <span className="sr-only sm:not-sr-only">Entrar</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ---------- Fechamento ---------- */}
        {temGeral && (
          <section className="mx-auto max-w-5xl px-5 pb-16">
            <div className="rounded-[24px] bg-acao p-8 text-acao-texto md:flex md:items-center md:justify-between md:gap-8 md:p-10">
              <div>
                <h2 className="font-display text-3xl font-extrabold tracking-tight">Na dúvida, comece pelo geral.</h2>
                <p className="mt-2 max-w-xl opacity-80">
                  Um pouco de tudo, para você sentir como é. Se gostar, entra nos de assunto. Se não, sai com um toque.
                </p>
              </div>
              <a
                href={link(SLUG_GERAL)}
                className="mt-6 inline-flex h-14 shrink-0 items-center justify-center rounded-[14px] bg-fogo px-8 text-base font-bold text-white transition hover:bg-fogo-forte md:mt-0"
              >
                Entrar no grupo geral
              </a>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-linha">
        <div className="mx-auto max-w-5xl space-y-2 px-5 py-8 text-xs leading-relaxed text-tinta-3">
          <p>
            Alguns links são de afiliado: o preço para você é o mesmo e podemos receber uma pequena comissão. Preços,
            cupons e disponibilidade mudam a qualquer momento e valem só no momento da publicação.
          </p>
          <nav aria-label="Redes sociais" className="flex flex-wrap items-center gap-x-4 text-sm">
            <span>Siga o BugAlerta:</span>
            {REDES.map((r) => (
              <a key={r.url} href={r.url} target="_blank" rel="me noopener noreferrer" className="inline-flex min-h-[44px] items-center font-semibold text-tinta-2 underline">
                {r.nome}
              </a>
            ))}
          </nav>
          <p>{MARCA}</p>
        </div>
      </footer>

      {/* Botao fixo no celular: o convite fica sempre ao alcance do polegar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-linha bg-superficie/95 p-3 backdrop-blur md:hidden">
        <a
          href={destinoPrincipal}
          className="flex h-12 items-center justify-center rounded-[12px] bg-fogo text-base font-bold text-white"
        >
          {temGeral ? "Entrar no grupo geral · grátis" : "Entrar nos grupos · grátis"}
        </a>
      </div>
    </div>
  );
}
