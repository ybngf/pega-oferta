import { tickPilotoAutomatico } from "./lib/automacao";
import { getDbGrupos, rodadaDeEnvios } from "./lib/grupos";
import { religarLinksSemLoja } from "./lib/religar-links";
import { sincronizarMembrosCascata } from "./lib/cascata-membros";
import { processarAgendadas } from "./lib/agendador";
import { completarFotosDasOfertas } from "./lib/completar-fotos";
import { processarFilaSeg } from "./lib/seguranca";

// Prepara grupos/nichos e liga as fontes por nicho na primeira vez
try {
  getDbGrupos();
} catch {
  /* banco ainda nao pronto: tenta no proximo uso */
}

const g = globalThis as typeof globalThis & {
  __pilotoTimer?: ReturnType<typeof setInterval>;
  __enviosTimer?: ReturnType<typeof setInterval>;
  __linksTimer?: ReturnType<typeof setInterval>;
  __membrosTimer?: ReturnType<typeof setInterval>;
  __agendadorTimer?: ReturnType<typeof setInterval>;
  __fotosTimer?: ReturnType<typeof setInterval>;
};

// Busca de ofertas: no ritmo que a pessoa configurou
if (!g.__pilotoTimer) {
  g.__pilotoTimer = setInterval(() => {
    tickPilotoAutomatico().catch(() => {});
  }, 30_000);
}

// Envio: relogio proprio, cada grupo no ritmo dele (nao espera a busca terminar)
if (!g.__enviosTimer) {
  g.__enviosTimer = setInterval(() => {
    rodadaDeEnvios()
      .then((r) => {
        if (r.postadas) console.log(`[envios] ${r.notas.join(" | ")}`);
      })
      .catch(() => {});
  }, 20_000);
}

// Ofertas que cairam por link (encurtador novo, vitrine do ML): tenta de novo e devolve pra esteira
if (!g.__linksTimer) {
  g.__linksTimer = setInterval(() => {
    religarLinksSemLoja().catch(() => {});
  }, 60_000);
}

// Links em cascata: mantem a contagem de membros igual a do WhatsApp, pra o link saber quando um grupo encheu
if (!g.__membrosTimer) {
  g.__membrosTimer = setInterval(() => {
    sincronizarMembrosCascata().catch(() => {});
  }, 120_000);
}

// Agendador de mensagens: de 30 em 30 segundos envia o que ja chegou na hora
if (!g.__agendadorTimer) {
  g.__agendadorTimer = setInterval(() => {
    processarAgendadas()
      .then((n) => {
        if (n) console.log(`[agendador] ${n} mensagem(ns) agendada(s) enviada(s)`);
      })
      .catch(() => {});
  }, 30_000);
}

// Ofertas que entraram sem foto: procura a imagem do produto e grava
if (!g.__fotosTimer) {
  g.__fotosTimer = setInterval(() => {
    completarFotosDasOfertas().catch(() => {});
  }, 15_000);
}

// Seguranca dos grupos: fila de acoes, uma por vez e com atraso aleatorio entre elas
const gSeg = globalThis as typeof globalThis & { __segTimer?: ReturnType<typeof setInterval> };
if (!gSeg.__segTimer) {
  gSeg.__segTimer = setInterval(() => {
    processarFilaSeg().catch(() => {});
  }, 1_000);
}
