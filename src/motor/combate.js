// Combate por turnos (nota v3, seções 2, 5, 7, 8, 12; dúvida de regra → oráculo C).
// Todas as funções mudam o estado recebido (cópia feita em index.js) e empurram eventos em ev.
import { ITENS, MONSTROS } from './dados.js';
import { d, d20, u01 } from './rng.js';
import * as H from './heroi.js';
import { montarEncontro, xpDoMonstro, danoRodadaND, ndValor, xpNecessario } from './encontro.js';

const CH = ITENS.chefe, ROBO = ITENS.robo;
const vivos = (c) => c.monstros.filter((m) => m.pv > 0);
const lround = (x) => Math.floor(x + 0.5); // x ≥ 0: igual ao lround do C

// ---------- intenção visível ----------
export const chanceAcerto = (ataque, ca) => Math.min(0.95, Math.max(0.05, (21 - (ca - ataque)) / 20));

export function intencao(m) {
  if (m.chefe && m.aviso) {
    const media = danoRodadaND(m) * CH.golpeMult;
    return { tipo: 'golpe', ataques: 1, bonus: m.ataque + CH.golpeBonus, media,
      min: lround(media * 0.5), max: lround(media * 1.5), texto: `⚠ Golpe Ecoante · ${lround(media * 0.5)}–${lround(media * 1.5)}` };
  }
  const media = m.porAcerto * (m.chefe ? CH.normalMult : 1);
  return { tipo: 'ataque', ataques: m.ataques, bonus: m.ataque, media,
    min: lround(media * 0.5), max: lround(media * 1.5), texto: `ataca ${m.ataques}× · ${lround(media * 0.5)}–${lround(media * 1.5)}` };
}

// Dano esperado do próximo turno inimigo (o robô decide a cura com ele; nota, seção 8).
export function danoEsperado(e) {
  const ca = H.ca(e.heroi);
  let s = 0;
  for (const m of vivos(e.combate)) { const it = intencao(m); s += it.ataques * it.media * chanceAcerto(it.bonus, ca); }
  return s;
}

// ---------- início e fim ----------
export function iniciarCombate(e, sala, perigo, ev) {
  const h = e.heroi;
  const monstros = montarEncontro(e, e.andar, perigo);
  h.pvTemp = 0; h.esquivando = false;
  const rh = d20(e) + 1, rm = d20(e) + 1;
  e.combate = { sala, chefe: perigo === 3, monstros, rodada: 0, estudado: -1, famintoUsado: false, pendente: null, turno: null };
  e.fase = 'combate';
  ev.push({ tipo: 'combate', monstros: monstros.map((m) => ({ nome: m.nome, pv: m.pv, ca: m.ca })), chefe: perigo === 3 });
  ev.push({ tipo: 'iniciativa', heroi: rh, monstros: rm, heroiPrimeiro: rh >= rm });
  if (rh < rm) { turnoMonstros(e, ev); if (e.fase !== 'combate') return; }
  iniciarTurnoHeroi(e, ev);
}

function iniciarTurnoHeroi(e, ev) {
  const h = e.heroi, c = e.combate, mh = H.pvMax(h);
  h.esquivando = false;
  if (h.nivel >= 18 && h.pv <= Math.trunc(mh / 2) && h.pv > 0) ev.push({ tipo: 'cura', fonte: 'Sobrevivente', valor: H.curar(h, 5 + H.modCon(h.nivel)) });
  c.turno = { acoes: 1, acoesGastas: 0, bonus: 1, ataques: 0, selvagem: true, heroico: h.nivel >= 10, surtoUsado: false };
  ev.push({ tipo: 'turno', rodada: c.rodada });
  c.monstros.forEach((m, i) => { if (m.pv > 0) ev.push({ tipo: 'intencao', alvo: i, texto: intencao(m).texto }); });
}

function talvezFimTurno(e, ev) {
  const c = e.combate;
  if (e.fase !== 'combate' || c.pendente || c.turno.acoes > 0 || c.turno.ataques > 0) return;
  c.rodada++;
  turnoMonstros(e, ev);
  if (e.fase === 'combate') iniciarTurnoHeroi(e, ev);
}

function vitoria(e, ev) {
  const h = e.heroi, c = e.combate;
  if (vivos(c).length > 0) return false;
  const xp = c.monstros.reduce((s, m) => s + xpDoMonstro(m), 0);
  h.xp += xp; h.pvTemp = 0; h.esquivando = false;
  ev.push({ tipo: 'vitoria', xp });
  while (h.nivel < 20 && h.xp >= xpNecessario(h.nivel)) {
    const antes = { nivel: h.nivel, pvMax: H.pvMax(h), ataques: H.nAtaques(h.nivel) };
    h.xp -= xpNecessario(h.nivel); h.nivel++; h.pv += H.pvMax(h) - antes.pvMax; h.dadosVida++;
    ev.push({ tipo: 'nivel', de: antes.nivel, para: h.nivel, pvMax: [antes.pvMax, H.pvMax(h)], ataques: [antes.ataques, H.nAtaques(h.nivel)] });
  }
  e.mapa.salas[c.sala].estado = 'feita';
  const chefe = c.chefe;
  e.combate = null; e.fase = 'mapa';
  if (chefe) e.chefeVencido = true;
  return true;
}

function morte(e, ev, quem) {
  e.fase = 'morto';
  e.morte = { andar: e.andar, nivel: e.heroi.nivel, quem, semente: e.semente };
  ev.push({ tipo: 'morte', quem });
}

// ---------- turno dos monstros ----------
function golpear(e, dano, ctx, ev) {
  const h = e.heroi, mh = H.pvMax(h);
  if (H.tem(h, 'pedra') && h.pedra > 0 && !ctx.reagiu && (dano >= ROBO.pedraPv * mh || dano >= h.pv + h.pvTemp)) {
    h.pedra--; ctx.reagiu = true;
    const r = d(e, 12) + H.modCon(h.nivel);
    ev.push({ tipo: 'reducao', fonte: 'Pedra', valor: Math.min(r, dano) });
    dano = Math.max(0, dano - r);
  }
  if (h.pvTemp > 0) { const a = Math.min(dano, h.pvTemp); h.pvTemp -= a; dano -= a; }
  h.pv -= dano;
  ev.push({ tipo: 'dano', alvo: 'heroi', valor: dano, pv: Math.max(h.pv, 0) });
  if (h.pv <= 0 && h.implacavel > 0) { h.implacavel = 0; h.pv = 1; ev.push({ tipo: 'efeito', alvo: 'heroi', nome: 'Resistência Implacável' }); }
  return h.pv <= 0;
}

// 1 ataque de monstro. Devolve true se o herói morreu.
function ataqueMonstro(e, i, bonus, media, ctx, ev) {
  const h = e.heroi, m = e.combate.monstros[i], ac = H.ca(h), mh = H.pvMax(h);
  const desv = m.enfraquecido || h.esquivando;
  let r = d20(e); if (desv) r = Math.min(r, d20(e));
  if (h.destino && h.karma > 0 && r !== 1 && (r === 20 || r + bonus >= ac) && h.pv + h.pvTemp - media <= ROBO.destinoPv * mh) {
    h.karma--; ev.push({ tipo: 'karma', uso: 'anular', d20: r });
    r = d20(e); if (desv) r = Math.min(r, d20(e));
  }
  m.enfraquecido = false;
  const crit = r === 20, acerto = r !== 1 && (crit || r + bonus >= ac);
  ev.push({ tipo: 'rolagem', quem: i, d20: r, bonus, total: r + bonus, ca: ac, acerto, critico: crit, desvantagem: desv });
  if (!acerto) return false;
  let dano = lround(media * (0.5 + u01(e)));
  if (crit) dano = Math.trunc(dano * MONSTROS.critMult);
  if (golpear(e, dano, ctx, ev)) { morte(e, ev, m.nome); return true; }
  return false;
}

export function turnoMonstros(e, ev) {
  const c = e.combate, ctx = { reagiu: false };
  for (let i = 0; i < c.monstros.length; i++) {
    const m = c.monstros[i];
    if (m.pv <= 0) continue;
    if (m.chefe) {
      m.turnos++;
      if (m.fase === 1 && m.pv <= Math.trunc(m.pvMax / 2)) { m.fase = 2; m.ataques += CH.fase2Ataques; ev.push({ tipo: 'fase', alvo: i, fase: 2 }); }
      if (m.aviso) {
        m.aviso = false;
        ev.push({ tipo: 'golpeEcoante', alvo: i });
        if (ataqueMonstro(e, i, m.ataque + CH.golpeBonus, danoRodadaND(m) * CH.golpeMult, ctx, ev)) return;
        continue;
      }
      for (let k = 0; k < m.ataques; k++) if (ataqueMonstro(e, i, m.ataque, m.porAcerto * CH.normalMult, ctx, ev)) return;
      if (m.turnos % CH.cadaTurnos === CH.avisoTurno) { m.aviso = true; ev.push({ tipo: 'aviso', alvo: i, texto: 'prepara o Golpe Ecoante' }); }
    } else {
      for (let k = 0; k < m.ataques; k++) if (ataqueMonstro(e, i, m.ataque, m.porAcerto, ctx, ev)) return;
    }
  }
}

// ---------- ações do herói ----------
const rolarHeroi = (e) => { let r = d20(e); if (H.tem(e.heroi, 'sorte') && r === 1) r = d20(e); return r; };

function rolagemAtaque(e, t, r) {
  const h = e.heroi, m = e.combate.monstros[t], b = H.bonusAtaque(h);
  const critico = r >= H.critMin(h.nivel), acerto = r !== 1 && (critico || r + b >= m.ca);
  return { tipo: 'rolagem', quem: 'heroi', alvo: t, d20: r, bonus: b, total: r + b, ca: m.ca, acerto, critico };
}

// Gasta 1 ataque (abre uma ação se precisar). Devolve erro ou null.
function gastarAtaque(c, h) {
  const t = c.turno;
  if (t.ataques === 0) {
    if (t.acoes === 0) return 'sem ação';
    t.acoes--; t.acoesGastas++; t.ataques = H.nAtaques(h.nivel);
  }
  t.ataques--;
  return null;
}
function gastarAcaoInteira(c) {
  const t = c.turno;
  if (t.ataques > 0) return 'termine os ataques desta ação';
  if (t.acoes === 0) return 'sem ação';
  t.acoes--; t.acoesGastas++;
  return null;
}

function aplicarAcerto(e, t, rol, ev) {
  const h = e.heroi, c = e.combate, m = c.monstros[t];
  if (!rol.acerto) { if (h.nivel >= 13) c.estudado = t; return; }
  let wd = d(e, 8);
  if (c.turno.selvagem) { c.turno.selvagem = false; wd = Math.max(wd, d(e, 8)); }
  let dano = wd + H.modFor(h.nivel) + 2 + h.arma;
  if (rol.critico) dano += d(e, 8);
  m.pv -= dano; m.enfraquecido = true;
  ev.push({ tipo: 'dano', alvo: t, valor: dano, critico: rol.critico, pv: Math.max(m.pv, 0) });
  ev.push({ tipo: 'efeito', alvo: t, nome: 'Enfraquecer' });
  if (m.pv <= 0) {
    ev.push({ tipo: 'derrubado', alvo: t, nome: m.nome });
    if (h.faminto && !c.famintoUsado) { c.famintoUsado = true; ev.push({ tipo: 'cura', fonte: 'Eco Faminto', valor: H.curar(h, H.prof(h.nivel)) }); }
  }
}

function atacar(e, alvo, ev) {
  const h = e.heroi, c = e.combate;
  const vs = vivos(c);
  let t = alvo;
  if (t === undefined || t === null) { let best = Infinity; c.monstros.forEach((m, i) => { if (m.pv > 0 && m.pv < best) { best = m.pv; t = i; } }); }
  if (!c.monstros[t] || c.monstros[t].pv <= 0) return [{ tipo: 'erro', motivo: 'alvo inválido' }];
  if (!vs.length) return [{ tipo: 'erro', motivo: 'sem inimigo' }];
  const err = gastarAtaque(c, h); if (err) return [{ tipo: 'erro', motivo: err }];
  const vant = h.nivel >= 13 && c.estudado === t;
  if (c.estudado === t) c.estudado = -1;
  let r = rolarHeroi(e); if (vant) r = Math.max(r, rolarHeroi(e));
  let rol = rolagemAtaque(e, t, r); rol.vantagem = vant; ev.push(rol);
  if (!rol.acerto && c.turno.heroico) { c.turno.heroico = false; rol = rolagemAtaque(e, t, rolarHeroi(e)); rol.fonte = 'Guerreiro Heroico'; ev.push(rol); }
  if (!rol.acerto && (h.inspiracao > 0 || h.karma > 0)) { c.pendente = { tipo: 'ataque', alvo: t }; ev.push({ tipo: 'rerrolar', opcoes: opcoesRerrolar(h) }); return null; }
  aplicarAcerto(e, t, rol, ev);
  return null;
}
const opcoesRerrolar = (h, soKarma) => [...(!soKarma && h.inspiracao > 0 ? ['inspiracao'] : []), ...(h.karma > 0 ? ['karma'] : [])];

function rerrolar(e, fonte, ev) {
  const h = e.heroi, c = e.combate, p = c.pendente;
  if (!p) return [{ tipo: 'erro', motivo: 'nada para rolar de novo' }];
  if (fonte === 'seguir') {
    c.pendente = null;
    if (p.tipo === 'ataque') aplicarAcerto(e, p.alvo, { acerto: false }, ev);
    else falhaFuga(e, ev);
    return null;
  }
  if (fonte === 'inspiracao' && (h.inspiracao <= 0 || p.tipo !== 'ataque')) return [{ tipo: 'erro', motivo: 'sem Inspiração' }];
  if (fonte === 'karma' && h.karma <= 0) return [{ tipo: 'erro', motivo: 'sem Karma' }];
  if (fonte === 'inspiracao') h.inspiracao--; else h.karma--;
  ev.push({ tipo: 'karma', uso: fonte });
  if (p.tipo === 'ataque') {
    const rol = rolagemAtaque(e, p.alvo, rolarHeroi(e)); rol.fonte = fonte; ev.push(rol);
    if (!rol.acerto && opcoesRerrolar(h).length) { ev.push({ tipo: 'rerrolar', opcoes: opcoesRerrolar(h) }); return null; }
    c.pendente = null; aplicarAcerto(e, p.alvo, rol, ev);
  } else {
    const r = rolarFuga(e, ev);
    if (r.sucesso) { c.pendente = null; return fugiu(e, ev); }
    if (h.karma > 0) { ev.push({ tipo: 'rerrolar', opcoes: ['karma'] }); return null; }
    c.pendente = null; falhaFuga(e, ev);
  }
  return null;
}

// Dano em todos os vivos, salvaguarda = metade (oráculo: 45%).
function danoArea(e, nDados, lados, fonte, ev) {
  const c = e.combate;
  c.monstros.forEach((m, i) => {
    if (m.pv <= 0) return;
    let dm = 0; for (let q = 0; q < nDados; q++) dm += d(e, lados);
    const salvou = u01(e) < MONSTROS.salvaguardaMetade;
    if (salvou) dm = Math.trunc(dm / 2);
    m.pv -= dm;
    ev.push({ tipo: 'dano', alvo: i, valor: dm, fonte, salvou, pv: Math.max(m.pv, 0) });
    if (m.pv <= 0) ev.push({ tipo: 'derrubado', alvo: i, nome: m.nome });
  });
}

function rolarFuga(e, ev) {
  const h = e.heroi, c = e.combate;
  const cd = 10 + Math.floor(Math.max(...vivos(c).map(ndValor)));
  const r = d20(e), total = r + H.modFor(h.nivel) + H.prof(h.nivel);
  const sucesso = total >= cd;
  ev.push({ tipo: 'rolagem', quem: 'heroi', fuga: true, d20: r, bonus: total - r, total, cd, acerto: sucesso });
  return { sucesso };
}
function fugiu(e, ev) {
  const c = e.combate;
  e.mapa.salas[c.sala].estado = 'bloqueada';
  e.heroi.pvTemp = 0; e.heroi.esquivando = false;
  e.combate = null; e.fase = 'mapa';
  ev.push({ tipo: 'fuga', sucesso: true });
  return null;
}
function falhaFuga(e, ev) {
  ev.push({ tipo: 'fuga', sucesso: false });
  const c = e.combate, ctx = { reagiu: false };
  for (let i = 0; i < c.monstros.length; i++) {
    const m = c.monstros[i];
    if (m.pv > 0 && ataqueMonstro(e, i, m.ataque, m.porAcerto, ctx, ev)) return;
  }
}

// Ação no combate. Devolve [erro] ou null (eventos já em ev).
export function acaoCombate(e, a, ev) {
  const h = e.heroi, c = e.combate, t = c.turno;
  if (c.pendente && !['inspiracao', 'karma', 'seguir'].includes(a.tipo)) return [{ tipo: 'erro', motivo: 'escolha: rolar de novo ou seguir' }];
  let r = null;
  switch (a.tipo) {
    case 'atacar': r = atacar(e, a.alvo, ev); break;
    case 'inspiracao': case 'karma': case 'seguir': r = rerrolar(e, a.tipo, ev); break;
    case 'sopro': {
      if (!H.tem(h, 'sopro') || h.sopro <= 0) return [{ tipo: 'erro', motivo: 'sem Sopro' }];
      const err = gastarAtaque(c, h); if (err) return [{ tipo: 'erro', motivo: err }];
      h.sopro--; danoArea(e, H.soproDados(h.nivel), 10, 'Sopro', ev); break;
    }
    case 'frasco': {
      if (h.frascos <= 0) return [{ tipo: 'erro', motivo: 'sem frasco' }];
      const err = gastarAcaoInteira(c); if (err) return [{ tipo: 'erro', motivo: err }];
      h.frascos--; danoArea(e, 1 + Math.trunc(h.nivel / ITENS.frasco.nivelPorDado), ITENS.frasco.lados, 'Frasco de Eco', ev); break;
    }
    case 'esquivar': {
      const err = gastarAcaoInteira(c); if (err) return [{ tipo: 'erro', motivo: err }];
      h.esquivando = true; ev.push({ tipo: 'efeito', alvo: 'heroi', nome: 'Esquivar' }); break;
    }
    case 'fugir': {
      if (c.chefe) return [{ tipo: 'erro', motivo: 'sem fuga do chefe' }];
      const err = gastarAcaoInteira(c); if (err) return [{ tipo: 'erro', motivo: err }];
      const f = rolarFuga(e, ev);
      if (f.sucesso) return fugiu(e, ev);
      if (h.karma > 0) { c.pendente = { tipo: 'fuga' }; ev.push({ tipo: 'rerrolar', opcoes: ['karma'] }); return null; }
      falhaFuga(e, ev); break;
    }
    case 'surto':
      if (h.surto <= 0 || t.surtoUsado) return [{ tipo: 'erro', motivo: 'sem Surto de Ação' }];
      h.surto--; t.surtoUsado = true; t.acoes++; ev.push({ tipo: 'efeito', alvo: 'heroi', nome: 'Surto de Ação' }); break;
    case 'folego':
      if (t.bonus <= 0) return [{ tipo: 'erro', motivo: 'ação bônus já usada' }];
      if (h.folego <= 0) return [{ tipo: 'erro', motivo: 'sem Retomar o Fôlego' }];
      t.bonus--; h.folego--; ev.push({ tipo: 'cura', fonte: 'Retomar o Fôlego', valor: H.curar(h, H.curaFolego(e, h)) }); break;
    case 'pocao':
      if (t.bonus <= 0) return [{ tipo: 'erro', motivo: 'ação bônus já usada' }];
      if (h.pocoes <= 0) return [{ tipo: 'erro', motivo: 'sem poção' }];
      t.bonus--; h.pocoes--; ev.push({ tipo: 'cura', fonte: 'Poção', valor: H.curar(h, H.curaPocao(e, h)) }); break;
    case 'adrenalina':
      if (!H.tem(h, 'adrenalina') || h.adrenalina <= 0) return [{ tipo: 'erro', motivo: 'sem Adrenalina' }];
      if (t.bonus <= 0) return [{ tipo: 'erro', motivo: 'ação bônus já usada' }];
      t.bonus--; h.adrenalina--; h.pvTemp = H.prof(h.nivel); ev.push({ tipo: 'efeito', alvo: 'heroi', nome: 'Adrenalina', valor: h.pvTemp }); break;
    case 'fimTurno':
      t.acoes = 0; t.ataques = 0; break;
    default: return [{ tipo: 'erro', motivo: `ação inválida no combate: ${a.tipo}` }];
  }
  if (r) return r;
  if (e.fase === 'combate' && !vitoria(e, ev)) talvezFimTurno(e, ev);
  return null;
}
