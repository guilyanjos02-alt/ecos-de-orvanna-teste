// Guerreiro (Campeão) + povo. Números em dados/guerreiro.json e dados/povos.json (nota v3, seções 2–3).
import { GUERREIRO as G, POVOS, ITENS } from './dados.js';
import { d, somar } from './rng.js';

const ix = (L) => Math.min(Math.max(L, 1), 20) - 1;
export const prof = (L) => G.proficiencia[ix(L)];
export const modFor = (L) => G.modFor[ix(L)];
export const modCon = (L) => G.modCon[ix(L)];
export const nAtaques = (L) => G.ataques[ix(L)];
export const critMin = (L) => G.critMin[ix(L)];

export const povoDe = (h) => POVOS.povos.find((p) => p.id === h.povo);
export const tem = (h, traco) => povoDe(h).tracos.includes(traco);

export function pvMax(h) {
  const L = h.nivel, c = modCon(L);
  return G.pvNivel1 + c + (L - 1) * (G.pvPorNivel + c) + (povoDe(h).pvPorNivel + h.sangue) * L;
}
export const ca = (h) => G.caBase + h.armadura + (h.nivel >= 7 ? G.caBonusNivel7 : 0);
export const bonusAtaque = (h) => prof(h.nivel) + modFor(h.nivel) + h.arma;
export const folegoMax = (h) => G.usosFolego[ix(h.nivel)] + h.folegoExtra;
export const surtoMax = (h) => G.usosSurto[ix(h.nivel)];
export const soproDados = (L) => POVOS.soproDados[ix(L)];

export function criarHeroi(nome, povo) {
  const h = {
    nome, povo, classe: G.id, nivel: 1, xp: 0, pv: 0, pvTemp: 0, dadosVida: 1,
    folego: 0, surto: 0, pocoes: ITENS.pocoesIniciais, frascos: 0,
    karma: 0, karmaMax: ITENS.karmaMax, arma: 0, armadura: 0, folegoExtra: 0, sangue: 0,
    faminto: false, destino: false, esquivando: false,
    sopro: 0, pedra: 0, implacavel: 0, adrenalina: 0, inspiracao: 0,
  };
  h.pv = pvMax(h); h.folego = folegoMax(h); h.surto = surtoMax(h);
  descansoLongoTracos(h);
  return h;
}

// Usos de povo que voltam no descanso longo (o oráculo também enche a Adrenalina aqui).
export function descansoLongoTracos(h) {
  const p = prof(h.nivel);
  h.sopro = tem(h, 'sopro') ? p : 0;
  h.pedra = tem(h, 'pedra') ? p : 0;
  h.implacavel = tem(h, 'implacavel') ? 1 : 0;
  h.adrenalina = tem(h, 'adrenalina') ? p : 0;
  h.inspiracao = tem(h, 'engenhoso') ? 1 : 0;
}

// Chefe derrotado: tudo cheio (nota, seção 6).
export function descansoLongo(h) {
  descansoLongoTracos(h);
  if (h.destino) h.karma = h.karmaMax;
  h.pv = pvMax(h); h.folego = folegoMax(h); h.surto = surtoMax(h); h.dadosVida = h.nivel;
}

// Fim de andar comum: Dados de Vida até 80% dos PV; +1 Retomar; Surto e Adrenalina cheios.
export function descansoCurto(e, h) {
  const mh = pvMax(h), antes = h.pv;
  while (h.dadosVida > 0 && h.pv < 0.8 * mh) { h.dadosVida--; h.pv += d(e, G.dadoVida) + modCon(h.nivel); }
  if (h.pv > mh) h.pv = mh;
  if (h.folego < folegoMax(h)) h.folego++;
  h.surto = surtoMax(h);
  h.adrenalina = tem(h, 'adrenalina') ? prof(h.nivel) : 0;
  if (h.destino) h.karma = h.karmaMax;
  return h.pv - antes;
}

export function curaPocao(e, h) {
  const f = ITENS.pocao.find((x) => h.nivel <= x.ateNivel);
  return somar(e, f.dados, f.lados) + f.mais;
}
export const curaFolego = (e, h) => d(e, G.folego.lados) + h.nivel + 4 * h.folegoExtra;

export function curar(h, n) {
  const antes = h.pv;
  h.pv = Math.min(pvMax(h), h.pv + n);
  return h.pv - antes;
}
