// Andar: mapa de salas em grade, tesouro, sala de eco, descanso, prêmio de chefe (nota v3, seções 4, 6, 9).
import { ITENS, PREMIOS } from './dados.js';
import { d, u01 } from './rng.js';
import * as H from './heroi.js';
import { iniciarCombate } from './combate.js';

export const LARG = 3, ALT = 3;
const ENTRADA = { x: 1, y: 2 };
const VIZ = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function embaralhar(e, v) {
  for (let i = v.length - 1; i > 0; i--) { const j = d(e, i + 1) - 1; [v[i], v[j]] = [v[j], v[i]]; }
  return v;
}

// Salas: 3 combates (ou 2 + chefe), 1 tesouro, eco em 50% dos andares. Chefe fica na última casa aberta.
export function novoAndar(e, ev) {
  const f = e.andar, chefe = f % 5 === 0;
  const tipos = embaralhar(e, chefe ? [0, 1] : [0, 1, 2]).map((p) => ({ tipo: 'combate', perigo: p }));
  tipos.push({ tipo: 'tesouro' });
  if (u01(e) < ITENS.ecoChance && !(e.pesos ?? []).includes('mudez')) tipos.push({ tipo: 'eco' });
  embaralhar(e, tipos);
  if (chefe) tipos.push({ tipo: 'chefe', perigo: 3 });
  const ocupadas = [ENTRADA];
  const salas = [];
  for (const t of tipos) {
    const livres = [];
    for (const o of ocupadas) for (const [dx, dy] of VIZ) {
      const x = o.x + dx, y = o.y + dy;
      if (x < 0 || y < 0 || x >= LARG || y >= ALT || ocupadas.some((p) => p.x === x && p.y === y)) continue;
      if (!livres.some((p) => p.x === x && p.y === y)) livres.push({ x, y });
    }
    const pos = livres[d(e, livres.length) - 1];
    ocupadas.push(pos);
    salas.push({ ...t, x: pos.x, y: pos.y, estado: 'fechada' });
  }
  e.mapa = { entrada: ENTRADA, salas };
  e.fase = 'mapa'; e.chefeVencido = false; e.eco = null;
  ev.push({ tipo: 'andar', andar: f, chefe, salas: salas.length });
}

const resolvida = (s) => s.estado !== 'fechada';
const vizinhas = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;

export function salaAcessivel(e, i) {
  const s = e.mapa.salas[i];
  if (!s || resolvida(s)) return false;
  if (s.tipo === 'chefe' && e.mapa.salas.some((o) => o !== s && !resolvida(o))) return false;
  return vizinhas(s, e.mapa.entrada) || e.mapa.salas.some((o) => resolvida(o) && vizinhas(o, s));
}
export const andarCompleto = (e) => e.mapa.salas.every(resolvida);

export function entrarSala(e, i, ev) {
  if (!salaAcessivel(e, i)) return [{ tipo: 'erro', motivo: 'sala fora de alcance' }];
  const s = e.mapa.salas[i], h = e.heroi;
  ev.push({ tipo: 'sala', sala: i, tipoSala: s.tipo });
  if (s.tipo === 'combate' || s.tipo === 'chefe') { iniciarCombate(e, i, s.perigo, ev); return null; }
  if (s.tipo === 'tesouro') {
    const r = u01(e), mult = (e.pesos ?? []).includes('escassez') ? 0.9 : 1;
    const pp = ITENS.tesouro.pocao * mult, pf = ITENS.tesouro.frasco * mult;
    const achado = r < pp ? 'pocao' : r < pp + pf ? 'frasco' : 'nada';
    if (achado === 'pocao') h.pocoes++;
    if (achado === 'frasco') h.frascos++;
    s.estado = 'feita';
    ev.push({ tipo: 'tesouro', achado });
    return null;
  }
  // sala de eco: dilema de 2 escolhas
  e.fase = 'eco'; e.eco = { sala: i, dilema: d(e, 3) - 1 };
  ev.push({ tipo: 'eco', povo: h.povo, dilema: e.eco.dilema });
  return null;
}

// (A) cultura do povo → +1 Karma; (B) Códice → 1 página.
export function escolherEco(e, opcao, ev) {
  if (!['cultura', 'codice'].includes(opcao)) return [{ tipo: 'erro', motivo: 'escolha cultura ou codice' }];
  const h = e.heroi;
  if (opcao === 'cultura') {
    if (h.karma < h.karmaMax) h.karma++;
    ev.push({ tipo: 'karma', uso: 'ganho', karma: h.karma });
  } else {
    const pagina = `${h.povo}-${e.eco.dilema}`;
    if (!e.codice.includes(pagina)) e.codice.push(pagina);
    ev.push({ tipo: 'codice', pagina });
  }
  e.mapa.salas[e.eco.sala].estado = 'feita';
  e.eco = null; e.fase = 'mapa';
  return null;
}

// Chefe derrotado: descanso longo, +1 poção, 3 prêmios para escolher 1.
export function posChefe(e, ev) {
  const h = e.heroi;
  H.descansoLongo(h); h.pocoes++;
  e.chefeVencido = false;
  ev.push({ tipo: 'descanso', longo: true, pv: h.pv });
  const ok = PREMIOS.premios.filter((p) => premioValido(h, p.id)).map((p) => p.id);
  for (let i = ok.length - 1; i > 0; i--) { const j = d(e, i + 1) - 1; [ok[i], ok[j]] = [ok[j], ok[i]]; }
  e.premioOferta = ok.slice(0, 3);
  e.fase = e.premioOferta.length ? 'premio' : 'mapa';
  ev.push({ tipo: 'premios', oferta: e.premioOferta });
}

export function premioValido(h, id) {
  switch (id) {
    case 'arma': return h.arma < 3;
    case 'armadura': return h.armadura < 3;
    case 'folego': return h.folegoExtra < 2;
    case 'sangue': return h.sangue < 8;
    case 'faminto': return !h.faminto;
    case 'destino': return !h.destino;
    default: return true;
  }
}

export function escolherPremio(e, id, ev) {
  if (!e.premioOferta.includes(id)) return [{ tipo: 'erro', motivo: 'prêmio fora da oferta' }];
  const h = e.heroi;
  if (id === 'arma') h.arma++;
  else if (id === 'armadura') h.armadura++;
  else if (id === 'bolsa') h.pocoes += 4;
  else if (id === 'folego') { h.folegoExtra++; h.folego++; }
  else if (id === 'sangue') { const antes = H.pvMax(h); h.sangue += 4; h.pv += H.pvMax(h) - antes; }
  else if (id === 'faminto') h.faminto = true;
  else if (id === 'destino') { h.destino = true; h.karmaMax += 1; h.karma = h.karmaMax; }
  e.premios.push(id); e.premioOferta = []; e.fase = 'mapa';
  ev.push({ tipo: 'premio', id });
  return null;
}

export function descer(e, ev) {
  if (!andarCompleto(e)) return [{ tipo: 'erro', motivo: 'a escada abre depois de todas as salas' }];
  const h = e.heroi;
  if (e.andar % 5 !== 0) ev.push({ tipo: 'descanso', longo: false, cura: H.descansoCurto(e, h), pv: h.pv });
  e.andar++;
  const oferta = ofertaPeso(e);
  if (oferta.length) { e.pesoOferta = oferta; e.fase = 'peso'; ev.push({ tipo: 'pesos', oferta }); return null; }
  novoAndar(e, ev);
  return null;
}

// Profundezas (nota v3, seção 13): nos andares 21, 25, 30… o jogador pode aceitar 1 Peso.
export function ofertaPeso(e) {
  const f = e.andar;
  if (f < 21 || !(f === 21 || f % 5 === 0)) return [];
  return ITENS.pesos.lista.map((p) => p.id).filter((id) => !e.pesos.includes(id));
}

export function escolherPeso(e, id, ev) {
  if (id !== null && !e.pesoOferta.includes(id)) return [{ tipo: 'erro', motivo: 'Peso fora da oferta' }];
  if (id) { e.pesos.push(id); ev.push({ tipo: 'peso', id }); }
  e.pesoOferta = [];
  novoAndar(e, ev);
  return null;
}

// Placar = andar × 1,25 por Peso aceito.
export const placar = (e) => Math.round(e.andar * ITENS.pesos.placar ** e.pesos.length);
