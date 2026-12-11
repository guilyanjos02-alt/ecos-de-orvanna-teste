// Gerador de encontro (nota v3, seção 10; regra exata do build() do oráculo, DECISOES.md).
// Monstros: variantes do SRD 5.2 por ND (dados/monstros.json). Modo 'oraculo' = tabela provisória da nota v3 + K v3 (só paridade).
import { ORCAMENTO as O, MONSTROS, K, ITENS } from './dados.js';
import { d } from './rng.js';

export const TABELA = { modo: 'srd' };
const SRD_M = MONSTROS.monstros.filter((l) => l.variantes?.[0]?.srd);
export const tabelaMonstros = () => (TABELA.modo === 'oraculo' ? MONSTROS.monstros : SRD_M);
const tabK = () => (TABELA.modo === 'oraculo' ? K.Koraculo : K.K);
export const PERIGO = ['baixo', 'moderado', 'alto', 'chefe'];

// K do andar: 21+ usa K[19] nos comuns e K[20] nos de chefe.
export function kAndar(f) {
  if (f > 20) f = f % 5 === 0 ? 20 : 19;
  return tabK()[f - 1];
}

export function orcamento(f, perigo) {
  const Lb = Math.min(f, 20), cresce = f > 20 ? O.crescimentoProfundezas ** (f - 20) : 1;
  const b = perigo === 0 ? O.baixo[Lb] : perigo === 1 ? O.moderado[Lb] : perigo === 2 ? O.alto[Lb] : Math.trunc(O.chefeMult * O.alto[Lb]);
  return Math.trunc(b * kAndar(f) * cresce);
}

// XP para subir do nível L: 0,8 × K[L] × (baixo + moderado + alto do nível L).
export const xpNecessario = (L) => Math.trunc(O.xpNivelMult * kAndar(L) * (O.baixo[L] + O.moderado[L] + O.alto[L]));

const maiorQueCabe = (M, cap) => { let c = 0; M.forEach((m, i) => { if (m.xp <= cap) c = i; }); return c; };

// Monstro com os números da variante sorteada (no modo oráculo, a linha do ND).
function criarMonstro(e, M, c) {
  const l = M[c];
  let v = 0, s = l;
  if (TABELA.modo !== 'oraculo') { v = l.variantes.length > 1 ? d(e, l.variantes.length) - 1 : 0; s = l.variantes[v]; }
  return { nd: c, v, ndTxt: l.nd, cr: l.cr, xp: l.xp, nome: s.nome, pv: s.pv, pvMax: s.pv, ca: s.ca, ataque: s.ataque, ataques: s.ataques,
    danoRodada: s.danoRodada, porAcerto: s.danoRodada / s.ataques, enfraquecido: false, chefe: false };
}

export function montarEncontro(e, f, perigo) {
  const pesos = e.pesos ?? [];
  const orc = pesos.length ? Math.trunc(orcamento(f, perigo) * ITENS.pesos.orcamento ** pesos.length) : orcamento(f, perigo);
  const ms = montar(e, orc, perigo);
  if (pesos.includes('vigor')) for (const m of ms) m.pv = m.pvMax = Math.round(m.pv * 1.1);
  return ms;
}

function montar(e, orc, perigo) {
  const M = tabelaMonstros();
  if (perigo === 3) {
    const c = maiorQueCabe(M, orc), m = criarMonstro(e, M, c);
    m.pv = m.pvMax = Math.trunc(m.pv * orc / M[c].xp + 0.5);
    Object.assign(m, { chefe: true, fase: 1, aviso: false, turnos: 0 });
    return [m];
  }
  const ms = []; let sobra = orc;
  while (ms.length < O.maxMonstros && sobra >= M[0].xp) {
    const hi = maiorQueCabe(M, sobra); let lo = 0;
    while (lo < hi && M[lo].xp * 4 < sobra) lo++;
    if (ms.length === 0 && hi - lo > O.degrausAbaixo) lo = hi - O.degrausAbaixo;
    const c = lo + d(e, hi - lo + 1) - 1;
    ms.push(criarMonstro(e, M, c)); sobra -= M[c].xp;
  }
  if (ms.length === 0) { ms.push(criarMonstro(e, M, 0)); sobra = 0; }
  if (sobra > 0) {
    const fator = 1 + sobra / orc;
    for (const m of ms) m.pv = m.pvMax = Math.trunc(m.pv * fator + 0.5);
  }
  return ms;
}

export const xpDoMonstro = (m) => m.xp;
export const danoRodadaND = (m) => m.danoRodada;
export const ndTexto = (m) => m.ndTxt;
export const ndValor = (m) => m.cr;
export const descricaoMonstro = (m) => { const l = tabelaMonstros()[m.nd]; return (TABELA.modo === 'oraculo' ? l : l?.variantes[m.v])?.descricao ?? ''; };
