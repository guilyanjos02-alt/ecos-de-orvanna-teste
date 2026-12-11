// Telas do jogo. Só lê e desenha; toda regra está no motor (agir).
import { novaPartida, agir, placar } from '../motor/index.js';
import { serializar, lerSave } from '../motor/save.js';
import { POVOS, PREMIOS, TEXTOS, ITENS, MONSTROS } from '../motor/dados.js';
import * as H from '../motor/heroi.js';
import { intencao } from '../motor/combate.js';
import { salaAcessivel, andarCompleto } from '../motor/andar.js';
import { ndTexto, xpNecessario, descricaoMonstro } from '../motor/encontro.js';
import { I } from './icones.js';
import { ARTE, arte, AUTORES_ICONES } from './arte.js';
import { ler, gravar, apagar, vibrar, bip, plugin } from './guarda.js';

export const VERSAO = '0.5.1';
const K_SAVE = 'orvanna.save', K_ANT = 'orvanna.save_anterior', K_PERFIL = 'orvanna.perfil';
const SRD = 'This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.';

const PERFIL0 = () => ({ recordes: [], diario: [], codice: [], vistos: [], dicas: [], partidas: 0, erros: [],
  opcoes: { letra: 1, vel: 1, vibrar: true, som: false } });
const S = { tela: 'inicio', estado: null, log: [], logAberto: false, perfil: PERFIL0(), criacao: null, alvo: null,
  ajuda: false, folha: null, novos: [], toast: null, dado: null, dadoVisto: 0, temSave: false, erro: null };

const app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const povoDe = (id) => POVOS.povos.find((p) => p.id === id);
const premioDe = (id) => PREMIOS.premios.find((p) => p.id === id);
const pesoDe = (id) => ITENS.pesos.lista.find((p) => p.id === id);
const hoje = () => new Date().toLocaleDateString('sv-SE');
const PERIGO_TXT = ['Baixo', 'Médio', 'Alto', 'Chefe'];

// ---------- guarda ----------
async function gravarPerfil() { await gravar(K_PERFIL, JSON.stringify(S.perfil)); }
async function gravarPartida() {
  const atual = await ler(K_SAVE);
  if (atual && !lerSave(atual).erro) await gravar(K_ANT, atual); // nunca guarda save com defeito como anterior
  await gravar(K_SAVE, serializar(S.estado));
}
async function abrirSave() {
  for (const [chave, aviso] of [[K_SAVE, null], [K_ANT, 'O save tinha defeito. Abri o save anterior.']]) {
    const t = await ler(chave);
    if (!t) continue;
    const r = lerSave(t);
    if (!r.erro) return { estado: r.estado, aviso };
  }
  return null;
}

// ---------- registro (log) ----------
function nomeMon(ms, i) {
  const m = ms[i]; if (!m) return 'Monstro';
  const iguais = ms.map((x, j) => [x, j]).filter(([x]) => x.nome === m.nome);
  return iguais.length > 1 ? `${m.nome} ${'ABCD'[iguais.findIndex(([, j]) => j === i)]}` : m.nome;
}
function nomeAlvo(alvo, est) {
  if (alvo === 'heroi') return 'Você';
  return est?.combate?.monstros ? nomeMon(est.combate.monstros, alvo) : 'Monstro';
}
function linhas(eventos, antes, depois) {
  const est = depois.combate ? depois : antes;
  const out = [];
  const L = (t, c = '') => out.push({ t, c });
  for (const ev of eventos) {
    switch (ev.tipo) {
      case 'andar': L(`Andar ${ev.andar}${ev.chefe ? ' · andar de chefe' : ''}.`, 'cor-bronze'); break;
      case 'combate': L(`Combate: ${ev.monstros.map((m) => m.nome).join(', ')}.`); break;
      case 'iniciativa': L(`Iniciativa ${ev.heroi} × ${ev.monstros}: ${ev.heroiPrimeiro ? 'você age primeiro' : 'eles agem primeiro'}.`); break;
      case 'turno': L(`Rodada ${ev.rodada + 1}.`, 'suave'); break;
      case 'rolagem':
        if (ev.fuga) L(`Fuga: d20 ${ev.d20} + ${ev.bonus} = ${ev.total} contra CD ${ev.cd} → ${ev.acerto ? 'sai' : 'falha'}.`);
        else if (ev.quem === 'heroi') L(`${ev.fonte ? ev.fonte + ': ' : 'Você: '}d20 ${ev.d20}${ev.vantagem ? ' (vantagem)' : ''} + ${ev.bonus} = ${ev.total} contra CA ${ev.ca} → ${ev.critico ? 'CRÍTICO' : ev.acerto ? 'acerta' : 'erra'}.`, ev.acerto ? 'cor-cura' : '');
        else L(`${nomeAlvo(ev.quem, est)}: d20 ${ev.d20}${ev.desvantagem ? ' (desvantagem)' : ''} + ${ev.bonus} = ${ev.total} contra sua CA ${ev.ca} → ${ev.critico ? 'CRÍTICO' : ev.acerto ? 'acerta' : 'erra'}.`, ev.acerto ? 'cor-perigo' : '');
        break;
      case 'dano':
        if (ev.alvo === 'heroi') L(`Você perde ${ev.valor} PV. Resta ${ev.pv}.`, 'cor-perigo');
        else L(`${ev.fonte ? ev.fonte + ': ' : ''}${nomeAlvo(ev.alvo, est)} perde ${ev.valor} PV${ev.salvou ? ' (resistiu: metade)' : ''}${ev.critico ? ' (crítico)' : ''}.`);
        break;
      case 'derrubado': L(`${nomeAlvo(ev.alvo, est)} cai.`, 'cor-bronze'); break;
      case 'cura': L(`${ev.fonte}: +${ev.valor} PV.`, 'cor-cura'); break;
      case 'reducao': L(`${ev.fonte}: o dano cai ${ev.valor}.`, 'cor-cura'); break;
      case 'efeito': if (ev.nome !== 'Enfraquecer') L(`${ev.nome}${ev.valor ? ` (+${ev.valor} PV temporário)` : ''}.`, 'cor-karma'); break;
      case 'karma':
        if (ev.uso === 'ganho') L(`Karma: ${ev.karma}.`, 'cor-karma');
        else if (ev.uso === 'anular') L('Destino: Karma anula o golpe. O monstro rola de novo.', 'cor-karma');
        else L(`${ev.uso === 'inspiracao' ? 'Inspiração' : 'Karma'}: rola de novo.`, 'cor-karma');
        break;
      case 'fase': L(`${nomeAlvo(ev.alvo, est)} entra na fase 2: +1 ataque.`, 'cor-perigo'); break;
      case 'aviso': L(`${nomeAlvo(ev.alvo, est)} prepara o Golpe Ecoante.`, 'cor-perigo'); break;
      case 'golpeEcoante': L(`${nomeAlvo(ev.alvo, est)} solta o Golpe Ecoante.`, 'cor-perigo'); break;
      case 'vitoria': L(`Vitória. +${ev.xp} XP.`, 'cor-bronze'); break;
      case 'nivel': L(`Nível ${ev.para}.`, 'cor-bronze'); break;
      case 'fuga': L(ev.sucesso ? 'Você foge. A sala fica bloqueada.' : 'A fuga falha. Cada inimigo ataca 1 vez.', ev.sucesso ? '' : 'cor-perigo'); break;
      case 'morte': L(`${ev.quem} derruba você.`, 'cor-perigo'); break;
      case 'tesouro': L(ev.achado === 'pocao' ? 'Tesouro: 1 poção.' : ev.achado === 'frasco' ? 'Tesouro: 1 Frasco de Eco.' : 'Tesouro: vazio.'); break;
      case 'descanso': L(ev.longo ? 'Descanso longo: PV cheio.' : `Descanso curto: +${ev.cura} PV.`, 'cor-cura'); break;
      default: break;
    }
  }
  return out;
}

// ---------- jogar 1 ação ----------
async function jogar(acao) {
  const antes = S.estado;
  const { estado, eventos } = agir(antes, acao);
  if (eventos.length === 1 && eventos[0].tipo === 'erro') { toast(maiuscula(eventos[0].motivo) + '.'); return render(); }
  S.estado = estado;
  S.log.push(...linhas(eventos, antes, estado));
  if (S.log.length > 80) S.log.splice(0, S.log.length - 80);
  efeitos(eventos, antes, estado);
  if (estado.fase !== 'combate') S.alvo = null;
  if (estado.fase === 'morto') await fimDePartida(estado);
  else await gravarPartida();
  render();
}
const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function efeitos(eventos, antes, depois) {
  const o = S.perfil.opcoes, h = depois.heroi, mh = H.pvMax(h);
  let forte = false;
  for (const ev of eventos) {
    if (ev.tipo === 'rolagem' && ev.quem === 'heroi' && !ev.fuga) S.dado = { v: ev.d20, ok: ev.acerto, n: (S.dado?.n ?? 0) + 1 };
    if (ev.tipo === 'rolagem' && ev.critico) forte = true;
    if (ev.tipo === 'dano' && ev.alvo === 'heroi' && ev.valor >= mh * 0.25) forte = true;
  }
  if (forte && o.vibrar) vibrar(60);
  if (o.som && eventos.some((ev) => ev.tipo === 'dano')) bip(forte ? 180 : 330, 70);
  // avisos de fim de combate, nível, tesouro, descanso
  const nivel = eventos.filter((ev) => ev.tipo === 'nivel');
  const vit = eventos.find((ev) => ev.tipo === 'vitoria');
  const tes = eventos.find((ev) => ev.tipo === 'tesouro');
  const desc = eventos.find((ev) => ev.tipo === 'descanso' && !ev.longo);
  if (nivel.length) {
    const a = nivel[0], z = nivel.at(-1);
    const itens = [`PV máximo ${a.pvMax[0]} → ${z.pvMax[1]}`];
    if (z.ataques[1] > a.ataques[0]) itens.push(`Ataques por ação ${a.ataques[0]} → ${z.ataques[1]}`);
    const L0 = a.de, L1 = z.para;
    if (H.prof(L1) > H.prof(L0)) itens.push(`Proficiência +${H.prof(L0)} → +${H.prof(L1)}`);
    if (H.critMin(L1) < H.critMin(L0)) itens.push(`Crítico com ${H.critMin(L1)}–20`);
    if (H.surtoMax({ nivel: L1 }) > H.surtoMax({ nivel: L0 })) itens.push('Surto de Ação: +1 uso');
    if (L0 < 7 && L1 >= 7) itens.push('CA +1');
    if (L0 < 10 && L1 >= 10) itens.push('Guerreiro Heroico: 1º erro do turno rola de novo');
    if (L0 < 13 && L1 >= 13) itens.push('Ataque Estudado: errou, próximo ataque no alvo tem vantagem');
    if (L0 < 18 && L1 >= 18) itens.push('Sobrevivente: cura no início do turno abaixo da metade');
    S.folha = { titulo: `Nível ${L1}`, icone: 'trofeu', linhas: [`+${vit?.xp ?? 0} XP.`, ...itens], botoes: [{ rotulo: 'Seguir', a: 'fecharFolha', forte: true }] };
  } else if (vit) toast(`Vitória. +${vit.xp} XP.`);
  if (tes) toast(tes.achado === 'pocao' ? 'Achou 1 poção.' : tes.achado === 'frasco' ? 'Achou 1 Frasco de Eco.' : 'Sala vazia. Nada aqui.');
  if (desc) toast(`Descanso curto: +${desc.cura} PV. Fôlego +1.`);
  if (eventos.some((ev) => ev.tipo === 'fuga' && ev.sucesso)) toast('Você fugiu. A sala fica fechada neste andar.');
  const pag = eventos.find((ev) => ev.tipo === 'codice');
  if (pag) {
    if (!S.perfil.codice.includes(pag.pagina)) S.perfil.codice.push(pag.pagina);
    toast(`Página nova no Códice: ${paginaDe(pag.pagina)?.titulo ?? ''}.`);
    gravarPerfil();
  }
  const kar = eventos.find((ev) => ev.tipo === 'karma' && ev.uso === 'ganho');
  if (kar) toast(`Karma ${kar.karma} de ${h.karmaMax}.`);
  if (eventos.some((ev) => ev.tipo === 'combate')) S.novos = [];
  if (depois.combate) for (const m of depois.combate.monstros) if (!S.perfil.vistos.includes(m.nome)) { S.perfil.vistos.push(m.nome); S.novos.push(m.nome); gravarPerfil(); }
}

async function fimDePartida(e) {
  const p = S.perfil, h = e.heroi;
  const reg = { nome: h.nome, povo: h.povo, andar: e.andar, nivel: h.nivel, placar: placar(e), quem: e.morte.quem,
    semente: e.semente, data: hoje(), premios: e.premios, pesos: e.pesos, frase: fraseMorte(e) };
  p.diario.unshift(reg); p.diario = p.diario.slice(0, 50);
  p.recordes.push(reg); p.recordes.sort((a, b) => b.placar - a.placar || b.nivel - a.nivel); p.recordes = p.recordes.slice(0, 10);
  S.morte = { ...reg, log: S.log.slice(-30).map((l) => l.t) };
  await gravarPerfil();
  await apagar(K_SAVE); await apagar(K_ANT);
  S.temSave = false;
}
function fraseMorte(e) {
  let x = 0; for (const c of `${e.semente}|${e.andar}`) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return TEXTOS.frasesMorte[x % TEXTOS.frasesMorte.length].replace('{quem}', e.morte.quem);
}
function paginaDe(id) {
  const [povo, n] = id.split('-');
  return TEXTOS.dilemas[povo]?.[Number(n)]?.pagina;
}

// ---------- toast e folha ----------
let tToast = 0;
function toast(t) {
  S.toast = t; clearTimeout(tToast);
  tToast = setTimeout(() => { S.toast = null; const el = document.querySelector('.toast'); if (el) el.remove(); }, 2600);
}

// ---------- peças de tela ----------
const ic = (n) => I[n] ?? '';
const bt = (a, rotulo, { icone, n, forte, grande, off, ajuda, extra = '', cls = '' } = {}) =>
  `<button class="bt ${forte ? 'forte' : ''} ${grande ? 'grande' : ''} ${cls}" data-a="${a}" ${extra} ${ajuda ? `data-ajuda="${ajuda}"` : ''} ${off ? 'disabled' : ''}>${icone ? ic(icone) : ''}<span>${rotulo}</span>${n !== undefined ? `<span class="n">${n}</span>` : ''}</button>`;
const topo = (titulo, volta = 'inicio') =>
  `<div class="hud"><button class="voltar" data-a="ir" data-t="${volta}" aria-label="Voltar">${ic('voltar')}Voltar</button><h2 style="font-size:1.15rem">${titulo}</h2></div>`;

function dica(id) {
  if (S.perfil.dicas.includes(id) || !TEXTOS.dicas[id]) return '';
  return `<div class="dica">${ic('ajuda')}<span>${esc(TEXTOS.dicas[id])}</span><button class="bt" data-a="dica" data-id="${id}">Entendi</button></div>`;
}

function hud(e) {
  const h = e.heroi, mh = H.pvMax(h), pct = Math.max(0, Math.min(100, (h.pv / mh) * 100));
  const xpPct = h.nivel >= 20 ? 100 : Math.min(100, (h.xp / xpNecessario(h.nivel)) * 100);
  const pv = `${h.pv}${h.pvTemp ? `+${h.pvTemp}` : ''}/${mh}`;
  return `<div class="hud" role="status">
    <span class="it">${arte(ARTE.povos[h.povo], 'inline cor-bronze')}<b>${esc(h.nome)}</b>&nbsp;<span class="suave">${esc(povoDe(h.povo).nome)} · Nv ${h.nivel}</span></span>
    <span class="it">${ic('escada')} Andar ${e.andar}</span>
    <button class="bta ${S.ajuda ? 'on' : ''}" data-a="ajudaModo" aria-label="Modo ajuda: toque num botão para ler o que ele faz">${ic('ajuda')}</button>
    <span class="pv"><span class="it cor-cura">${ic('coracao')}<b>${pv}</b></span><span class="barra ${pct <= 35 ? 'baixa' : ''}" aria-label="PV ${pv}"><i style="width:${pct}%"></i></span></span>
    <span class="it" title="Classe de Armadura">${ic('escudo')} CA ${H.ca(h)}</span>
    <span class="it">${ic('pocao')} ${h.pocoes}</span>
    <span class="it">${ic('frasco')} ${h.frascos}</span>
    <span class="it cor-karma">${ic('karma')} ${h.karma}/${h.karmaMax}</span>
    <span class="it">${ic('folego')} ${h.folego}</span>
    <span class="it suave peq" style="flex:1 1 100%">XP ${h.xp}/${h.nivel >= 20 ? '—' : xpNecessario(h.nivel)}<span class="barra" style="display:inline-block;width:40%;height:6px;margin-left:8px;vertical-align:middle"><i style="width:${xpPct}%;background:var(--bronze)"></i></span></span>
  </div>`;
}

// ---------- telas ----------
const TELAS = {
  inicio() {
    const s = S.temSave;
    return `<div class="tela"><div class="capa">
      <div class="marca">${ic('d20')}</div>
      <h1>Ecos de Orvanna</h1>
      <p class="suave">Ruína sem fundo. Um guerreiro. Uma vida.</p>
    </div>
    <div class="base">
      ${s ? bt('continuar', 'Continuar', { icone: 'jogar', forte: true, grande: true, n: s }) : ''}
      ${bt('nova', 'Nova partida', { icone: 'mais', forte: !s, grande: true })}
      ${bt('nova', 'Semente do dia', { icone: 'sol', extra: `data-dia="1"`, n: hoje() })}
      <div class="grade2">
        ${bt('ir', 'Recordes', { icone: 'trofeu', extra: 'data-t="recordes"' })}
        ${bt('ir', 'Diário', { icone: 'diario', extra: 'data-t="diario"' })}
        ${bt('ir', 'Códice', { icone: 'livro', extra: 'data-t="codice"', n: `${S.perfil.codice.length + extrasAbertos().length}/30` })}
        ${bt('ir', 'Opções', { icone: 'opcoes', extra: 'data-t="opcoes"' })}
      </div>
      <button class="voltar" style="align-self:center" data-a="ir" data-t="creditos">Créditos e licença</button>
    </div></div>`;
  },

  criacao() {
    const c = S.criacao;
    const cls = (et) => (et === 'Fácil' ? 'f' : et === 'Normal' ? 'n' : 'd');
    return `<div class="tela">${topo('Novo herói')}
      <div class="corpo">
        <label class="campo"><span>Nome do guerreiro</span><input id="nome" maxlength="18" value="${esc(c.nome)}" autocomplete="off"></label>
        ${c.dia ? `<p class="suave peq">${ic('sol')} Semente do dia: ${esc(c.semente)}. Todo mundo enfrenta a mesma masmorra hoje.</p>` : ''}
        <h3>Povo</h3>
        <div class="povos">${POVOS.povos.map((p) => `
          <button class="povo ${c.povo === p.id ? 'sel' : ''}" data-a="povo" data-id="${p.id}" aria-pressed="${c.povo === p.id}">
            <span class="lin"><span class="povo-nome">${arte(ARTE.povos[p.id])}<b>${esc(p.nome)}</b></span><span class="etq ${cls(p.etiqueta)}">${esc(p.etiqueta)}</span></span>
            <span class="hist">${esc(p.historia)}</span>
            ${p.tracosTexto.length ? p.tracosTexto.map((t) => `<span class="traco">${ic('check')} ${esc(t)}</span>`).join('') : '<span class="traco suave">Sem traço de combate. Só a espada e a teimosia.</span>'}
            ${c.povo === p.id ? `<span class="peq suave">Cultura: ${esc(p.cultura)}</span>` : ''}
          </button>`).join('')}</div>
      </div>
      <div class="base">${bt('comecar', c.povo ? `Entrar como ${esc(povoDe(c.povo).nome)}` : 'Escolha um povo', { icone: 'entrada', forte: true, grande: true, off: !c.povo })}</div>
    </div>`;
  },

  jogo() {
    const e = S.estado;
    if (e.fase === 'morto') return TELAS.morte();
    return ({ mapa: telaMapa, combate: telaCombate, eco: telaEco, peso: telaPeso, premio: telaPremio })[e.fase](e)
      .replace('<div class="tela">', `<div class="tela faixa-${Math.min(4, Math.floor((e.andar - 1) / 5))}${e.combate?.chefe ? ' luta-chefe' : ''}">`);
  },

  morte() {
    const m = S.morte;
    if (!m) { S.tela = 'inicio'; return TELAS.inicio(); }
    return `<div class="tela"><div class="capa">
      <div class="marca cor-perigo">${arte(ARTE.telas.morte)}</div>
      <h1>Fim</h1>
      <p class="texto-eco">${esc(m.frase)}</p>
      <div class="lista" style="width:100%;margin-top:12px">
        <div class="item"><span class="lin"><b>${arte(ARTE.povos[m.povo], 'inline cor-bronze')} ${esc(m.nome)}</b><span>${esc(povoDe(m.povo)?.nome)}</span></span>
        <span class="lin"><span>Derrubado por</span><b>${esc(m.quem)}</b></span><span class="lin"><span>Andar</span><b>${m.andar}</b></span><span class="lin"><span>Nível</span><b>${m.nivel}</b></span>
        <span class="lin"><span>Placar</span><b>${m.placar}</b></span><span class="lin suave peq"><span>Semente</span><span>${esc(m.semente)}</span></span></div>
      </div>
    </div>
    <div class="base">
      ${bt('nova', 'Nova partida', { icone: 'mais', forte: true, grande: true })}
      ${bt('repetir', 'Mesma semente', { icone: 'd20' })}
      <div class="grade2">${bt('copiarMorte', 'Copiar', { icone: 'copiar' })}${bt('ir', 'Início', { icone: 'entrada', extra: 'data-t="inicio"' })}</div>
    </div></div>`;
  },

  recordes() {
    const r = S.perfil.recordes;
    return `<div class="tela">${topo('Recordes')}<div class="corpo">
      ${r.length ? `<div class="lista">${r.map((x, i) => `<div class="item"><span class="lin"><b>${i + 1}. ${arte(ARTE.povos[x.povo], 'inline cor-bronze')} ${esc(x.nome)}</b><b class="cor-bronze">${x.placar}</b></span>
        <span class="suave peq">${esc(povoDe(x.povo)?.nome)} · andar ${x.andar} · nível ${x.nivel}${x.pesos?.length ? ` · ${x.pesos.length} Peso(s)` : ''} · ${x.data}</span></div>`).join('')}</div>`
      : '<p class="vazio">Nenhuma partida terminada. O placar é o andar onde o herói cai (× 1,25 por Peso aceito).</p>'}
    </div></div>`;
  },

  diario() {
    const d = S.perfil.diario;
    return `<div class="tela">${topo('Diário')}<div class="corpo">
      ${d.length ? `<div class="lista">${d.map((x) => `<div class="item"><span class="lin"><b>${arte(ARTE.povos[x.povo], 'inline cor-bronze')} ${esc(x.nome)}, ${esc(povoDe(x.povo)?.nome)}</b><span class="suave">${x.data}</span></span>
        <span>${esc(x.frase)}</span><span class="suave peq">Andar ${x.andar} · nível ${x.nivel} · ${x.premios?.length ? x.premios.map((p) => premioDe(p)?.nome).join(', ') : 'sem prêmio'}</span></div>`).join('')}</div>`
      : '<p class="vazio">O diário guarda as últimas 50 mortes. Ainda está em branco.</p>'}
    </div></div>`;
  },

  codice() {
    const abertas = new Set(S.perfil.codice), extras = extrasAbertos();
    const pags = [];
    TEXTOS.codiceExtra.forEach((p, i) => pags.push({ ...p, ok: extras.includes(i), como: `Vença o chefe do andar ${(i + 1) * 5}.` }));
    for (const povo of POVOS.povos) TEXTOS.dilemas[povo.id].forEach((d, i) =>
      pags.push({ ...d.pagina, ok: abertas.has(`${povo.id}-${i}`), como: `Sala de eco jogando com ${povo.nome}.` }));
    const n = pags.filter((p) => p.ok).length;
    return `<div class="tela">${topo(`Códice · ${n}/30`)}<div class="corpo"><div class="lista">
      ${pags.map((p) => p.ok ? `<div class="item"><b>${arte(ARTE.telas.codice, 'inline cor-bronze')} ${esc(p.titulo)}</b><span>${esc(p.texto)}</span></div>`
        : `<div class="item suave"><span class="lin"><span>${ic('cadeado')} Página fechada</span></span><span class="peq">${esc(p.como)}</span></div>`).join('')}
    </div></div></div>`;
  },

  opcoes() {
    const o = S.perfil.opcoes;
    const seg = (chave, vals) => `<div class="seg">${vals.map(([v, r]) => `<button class="bt ${o[chave] === v ? 'on' : ''}" data-a="opc" data-k="${chave}" data-v="${v}" aria-pressed="${o[chave] === v}">${r}</button>`).join('')}</div>`;
    return `<div class="tela">${topo('Opções')}<div class="corpo">
      <div class="opc"><h3>Tamanho da letra</h3>${seg('letra', [[0.9, 'Pequena'], [1, 'Média'], [1.2, 'Grande']])}</div>
      <div class="opc"><h3>Animação</h3>${seg('vel', [[1, '1×'], [0.5, '2×'], [0.01, 'Sem']])}</div>
      <div class="opc"><h3>Vibração</h3>${seg('vibrar', [[true, 'Ligada'], [false, 'Desligada']])}</div>
      <div class="opc"><h3>Som</h3>${seg('som', [[true, 'Ligado'], [false, 'Desligado']])}</div>
      <div class="opc"><h3>Registro de mortes</h3>${bt('exportarMortes', `Copiar registro (${S.perfil.diario.length})`, { icone: 'copiar', off: !S.perfil.diario.length })}
        <p class="suave peq">Copia as últimas 50 mortes em JSON. Cole num arquivo no Drive para comparar com o robô.</p></div>
      <p class="suave peq">Versão ${VERSAO} · save versão ${S.estado?.versao ?? 1} · ${S.perfil.partidas} partida(s)</p>
    </div></div>`;
  },

  creditos() {
    return `<div class="tela">${topo('Créditos')}<div class="corpo creditos">
      <p><b>Ecos de Orvanna</b> · versão ${VERSAO}. Jogo offline, sem anúncio, sem envio de dados.</p>
      <p>Mundo de Orvanna, textos e regras de jogo: criação própria.</p>
      <p>Ícones de monstros, povos, salas, prêmios e pesos: game-icons.net, licença CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/). Icons made by ${AUTORES_ICONES.join(', ')}. Cor mudada para o jogo.</p>
      <p>Regras de combate e monstros adaptados do SRD 5.2.1.</p>
      <p lang="en">${esc(SRD)}</p>
    </div></div>`;
  },

  erro() {
    return `<div class="tela"><div class="capa"><div class="marca cor-perigo">${ic('alerta')}</div><h2>Algo quebrou</h2>
      <p class="suave">A partida está salva até a última ação. Copie o relatório e mande para o Guilherme corrigir.</p>
      <p class="peq suave" style="overflow-wrap:anywhere">${esc(S.erro?.msg)}</p></div>
      <div class="base">${bt('copiarErro', 'Copiar relatório', { icone: 'copiar', forte: true, grande: true })}${bt('ir', 'Voltar ao início', { icone: 'entrada', extra: 'data-t="inicio"' })}</div></div>`;
  },
};

const extrasAbertos = () => {
  const melhor = Math.max(0, ...S.perfil.recordes.map((r) => r.andar));
  return TEXTOS.codiceExtra.map((_, i) => i).filter((i) => melhor > (i + 1) * 5);
};

function iconeSala(s) {
  if (s.tipo === 'chefe') return { i: ARTE.salas.chefe, t: 'Chefe', c: 'chefe-sala' };
  if (s.tipo === 'tesouro') return { i: ARTE.salas.tesouro, t: 'Tesouro', c: 'cor-bronze' };
  if (s.tipo === 'eco') return { i: ARTE.salas.eco, t: 'Eco', c: 'cor-karma' };
  return { i: ARTE.salas.combate, t: PERIGO_TXT[s.perigo], c: '' };
}

function telaMapa(e) {
  const cel = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    if (x === e.mapa.entrada.x && y === e.mapa.entrada.y) { cel.push(`<div class="sala feita" style="opacity:.8">${arte(ARTE.salas.entrada)}<span>Entrada</span></div>`); continue; }
    const i = e.mapa.salas.findIndex((s) => s.x === x && s.y === y);
    if (i < 0) { cel.push('<div class="sala vazia" aria-hidden="true"></div>'); continue; }
    const s = e.mapa.salas[i], k = iconeSala(s), ok = salaAcessivel(e, i);
    const pips = s.tipo === 'combate' ? `<span class="pips" aria-hidden="true">${[0, 1, 2].map((p) => `<i class="${p <= s.perigo ? 'on' : ''}"></i>`).join('')}</span>` : '';
    const canto = s.estado === 'feita' ? `<span class="canto cor-cura">${ic('check')}</span>` : s.estado === 'bloqueada' ? `<span class="canto cor-perigo">${ic('x')}</span>` : !ok ? `<span class="canto suave">${ic('cadeado')}</span>` : '';
    const estado = s.estado === 'feita' ? 'feita' : s.estado === 'bloqueada' ? 'bloqueada' : ok ? 'aberta' : 'longe';
    const rotulo = `${k.t}${s.tipo === 'combate' ? ' (perigo ' + (s.perigo + 1) + ' de 3)' : ''} · ${estado === 'aberta' ? 'entrar' : estado === 'feita' ? 'feita' : estado === 'bloqueada' ? 'fugiu' : 'fechada'}`;
    cel.push(ok ? `<button class="sala aberta ${k.c}" data-a="sala" data-i="${i}" data-ajuda="pista" aria-label="${rotulo}">${arte(k.i)}<span>${k.t}</span>${pips}${canto}</button>`
      : `<div class="sala ${estado} ${k.c}" aria-label="${rotulo}">${arte(k.i)}<span>${k.t}</span>${pips}${canto}</div>`);
  }
  const fim = andarCompleto(e);
  const prox = e.andar + 1;
  return `<div class="tela">${hud(e)}<div class="corpo">
    ${dica('pistas')}
    <div class="lin" style="display:flex;justify-content:space-between;align-items:baseline"><h2>Andar ${e.andar}</h2><span class="suave peq">${e.andar % 5 === 0 ? 'Andar de chefe' : `Chefe no andar ${Math.ceil(e.andar / 5) * 5}`}${e.pesos.length ? ` · ${e.pesos.length} Peso(s)` : ''}</span></div>
    <div class="mapa">${cel.join('')}</div>
    <p class="suave peq">Toque numa sala com borda dourada. Cada sala abre as vizinhas. ${e.andar % 5 === 0 ? 'O chefe abre por último.' : ''}</p>
  </div>
  <div class="base">${fim ? bt('descer', `Descer ao andar ${prox}`, { icone: 'escada', forte: true, grande: true, n: e.andar % 5 ? 'descanso curto' : '' })
    : bt('nada', 'Escada fechada: resolva todas as salas', { icone: 'cadeado', off: true })}</div></div>`;
}

function alvoAtual(c) {
  if (S.alvo !== null && c.monstros[S.alvo]?.pv > 0) return S.alvo;
  let best = Infinity, t = 0;
  c.monstros.forEach((m, i) => { if (m.pv > 0 && m.pv < best) { best = m.pv; t = i; } });
  return t;
}

function telaCombate(e) {
  const h = e.heroi, c = e.combate, t = c.turno, alvo = alvoAtual(c), mh = H.pvMax(h);
  const mons = c.monstros.map((m, i) => {
    const it = m.pv > 0 ? intencao(m) : null, pct = (m.pv / m.pvMax) * 100;
    const golpe = it?.tipo === 'golpe';
    const tags = [m.chefe ? '<span class="tag">Chefe</span>' : '', m.fase === 2 ? '<span class="tag">Fase 2</span>' : '',
      m.enfraquecido && m.pv > 0 ? '<span class="tag">Enfraquecido</span>' : '', i === alvo && m.pv > 0 ? `<span class="tag alvo">${ic('espada')} Alvo</span>` : ''].join('');
    return `<button class="mon ${i === alvo && m.pv > 0 ? 'alvo' : ''} ${m.pv <= 0 ? 'morto' : ''}" data-a="alvo" data-i="${i}" ${m.pv <= 0 ? 'disabled' : ''} aria-pressed="${i === alvo}">
      ${arte(ARTE.monstros[m.nome] ?? ARTE.padrao, m.chefe ? 'cor-perigo' : '')}<span class="mon-corpo">
      <span class="lin"><span class="nome">${esc(nomeMon(c.monstros, i))}</span><span class="dados">ND ${ndTexto(m)} · CA ${m.ca}</span></span>
      ${S.novos.includes(m.nome) && m.pv > 0 ? `<span class="suave peq">${esc(descricaoMonstro(m))}</span>` : ''}
      <span class="lin"><span class="barra inimigo"><i style="width:${Math.max(0, pct)}%"></i></span><span class="dados" style="min-width:5.5em;justify-content:flex-end">${m.pv > 0 ? `PV ${m.pv}/${m.pvMax}` : 'caído'}</span></span>
      ${it ? `<span class="intencao ${golpe ? 'golpe' : ''}" data-ajuda="${golpe ? 'golpe' : 'intencao'}">${ic(golpe ? 'alerta' : 'espada')} ${golpe ? `Golpe Ecoante · ${it.min}–${it.max} de dano` : `Próximo: ataca ${it.ataques}× · ${it.min}–${it.max} por acerto`}</span>` : ''}
      ${tags ? `<span class="lin" style="justify-content:flex-start;gap:6px;flex-wrap:wrap">${tags}</span>` : ''}
    </span></button>`;
  }).join('');
  const ult = S.log.slice(S.logAberto ? -30 : -2);
  const d = S.dado;
  const anim = d && d.n !== S.dadoVisto; if (d) S.dadoVisto = d.n;
  const podeAtaque = t.ataques > 0 || t.acoes > 0, podeAcao = t.ataques === 0 && t.acoes > 0;
  let base;
  if (c.pendente) {
    const errFuga = c.pendente.tipo === 'fuga';
    base = `<div class="pergunta"><b>${errFuga ? 'A fuga falhou.' : 'Errou o ataque.'} Rolar o d20 de novo?</b>
      <div class="grade2">${h.inspiracao > 0 && !errFuga ? bt('inspiracao', 'Inspiração', { icone: 'raio', ajuda: 'inspiracao', n: h.inspiracao }) : ''}
      ${h.karma > 0 ? bt('karma', 'Karma', { icone: 'karma', ajuda: 'karma', n: `${h.karma}/${h.karmaMax}` }) : ''}
      ${bt('seguir', errFuga ? 'Aceitar a falha' : 'Aceitar o erro', { icone: 'x' })}</div></div>`;
  } else {
    const extra = [];
    if (H.tem(h, 'sopro')) extra.push(bt('sopro', 'Sopro', { icone: 'sopro', n: h.sopro, off: !(h.sopro > 0 && podeAtaque), ajuda: 'sopro', cls: 'mini' }));
    if (H.tem(h, 'adrenalina')) extra.push(bt('adrenalina', 'Adrenalina', { icone: 'adrenalina', n: h.adrenalina, off: !(h.adrenalina > 0 && t.bonus > 0), ajuda: 'adrenalina', cls: 'mini' }));
    base = `${bt('atacar', `Atacar ${esc(nomeMon(c.monstros, alvo))}`, { icone: 'espada', forte: true, grande: true, off: !podeAtaque, ajuda: 'atacar', n: t.ataques > 0 ? `+${t.ataques}` : undefined })}
      <div class="acoes">
        ${bt('folego', 'Fôlego', { icone: 'folego', n: h.folego, off: !(t.bonus > 0 && h.folego > 0), ajuda: 'folego', cls: 'mini' })}
        ${bt('pocao', 'Poção', { icone: 'pocao', n: h.pocoes, off: !(t.bonus > 0 && h.pocoes > 0), ajuda: 'pocao', cls: 'mini' })}
        ${bt('surto', 'Surto', { icone: 'raio', n: h.surto, off: !(h.surto > 0 && !t.surtoUsado), ajuda: 'surto', cls: 'mini' })}
        ${bt('esquivar', 'Esquivar', { icone: 'esquivar', off: !podeAcao, ajuda: 'esquivar', cls: 'mini' })}
        ${bt('frasco', 'Frasco', { icone: 'frasco', n: h.frascos, off: !(h.frascos > 0 && podeAcao), ajuda: 'frasco', cls: 'mini' })}
        ${bt('fugir', 'Fugir', { icone: 'fugir', off: c.chefe || !podeAcao, ajuda: 'fugir', cls: 'mini' })}
        ${extra.join('')}
      </div>`;
  }
  const dicaAqui = dica('intencao') || (h.pv < mh / 2 && h.folego > 0 ? dica('folego') : '') || (S.log.some((l) => l.t.includes('acerta')) ? dica('enfraquecer') : '') || (h.karma > 0 ? dica('karma') : '');
  return `<div class="tela">${hud(e)}<div class="corpo">
    ${dicaAqui}
    <div class="mons">${mons}</div>
  </div><div class="base">
    <div class="turno"><span>Rodada ${c.rodada + 1}</span><span>Ação ${t.acoes > 0 || t.ataques > 0 ? 'livre' : 'usada'}</span><span>Bônus ${t.bonus > 0 ? 'livre' : 'usado'}</span>${h.esquivando ? '<span class="cor-karma">Esquivando</span>' : ''}${H.tem(h, 'pedra') ? `<span data-ajuda="pedra">Pedra ${h.pedra}</span>` : ''}${H.tem(h, 'implacavel') ? `<span data-ajuda="implacavel">Implacável ${h.implacavel}</span>` : ''}</div>
    <div class="rol">${d ? `<div class="dado ${d.ok ? 'ok' : 'no'} ${anim ? 'anim' : ''}" aria-label="Último d20: ${d.v}">${d.v}</div>` : `<div class="dado suave">${ic('d20')}</div>`}
      <button class="registro" data-a="log" aria-expanded="${S.logAberto}" style="flex:1">${ult.map((l, i) => `<span class="${i === ult.length - 1 ? 'ult' : ''} ${l.c}">${esc(l.t)}</span>`).join('')}</button></div>
    ${base}</div></div>`;
}

function telaEco(e) {
  const h = e.heroi, p = povoDe(h.povo), dl = TEXTOS.dilemas[h.povo][e.eco.dilema];
  return `<div class="tela">${hud(e)}<div class="corpo">
    <h2 class="cor-karma">${arte(ARTE.salas.eco, 'inline')} Eco · ${esc(p.nome)}</h2>
    <p class="texto-eco">${esc(dl.texto)}</p>
    <p class="suave peq">Costume do seu povo: ${esc(p.cultura)}</p>
  </div><div class="base"><div class="cartas">
    <button class="carta" data-a="eco" data-o="cultura">${ic('karma')}<span><b>${esc(dl.a)}</b><br><span class="suave peq">Costume do seu povo. +1 Karma (${h.karma}/${h.karmaMax}${h.karma >= h.karmaMax ? ', já cheio' : ''}).</span></span></button>
    <button class="carta" data-a="eco" data-o="codice">${ic('livro')}<span><b>${esc(dl.b)}</b><br><span class="suave peq">Página do Códice: ${esc(dl.pagina.titulo)}.</span></span></button>
  </div></div></div>`;
}

function telaPeso(e) {
  return `<div class="tela">${hud(e)}<div class="corpo">
    <h2>${arte(ARTE.pesos.vigor, 'inline cor-bronze')} Pesos das Profundezas</h2>
    <p>Andar ${e.andar}. Aceite 1 Peso para deixar a ruína mais dura. Cada Peso: placar × 1,25 e monstros com 5% mais força.</p>
    <p class="suave peq">Pesos aceitos: ${e.pesos.length ? e.pesos.map((p) => pesoDe(p).nome).join(', ') : 'nenhum'}. Placar agora: ${placar(e)}.</p>
  </div><div class="base"><div class="cartas">
    ${e.pesoOferta.map((id) => { const p = pesoDe(id); return `<button class="carta" data-a="peso" data-id="${id}">${arte(ARTE.pesos[id])}<span><b>${esc(p.nome)}</b><br><span class="suave peq">${esc(p.texto)}</span></span></button>`; }).join('')}
  </div>${bt('peso', 'Seguir sem Peso', { icone: 'escada' })}</div></div>`;
}

function telaPremio(e) {
  return `<div class="tela">${hud(e)}<div class="corpo">
    <h2 class="cor-bronze">${arte(ARTE.telas.vitoria, 'inline')} Chefe vencido</h2>
    <p>Descanso longo: PV cheio, usos de volta, +1 poção. Escolha 1 prêmio. Ele fica até o fim da partida.</p>
  </div><div class="base"><div class="cartas">
    ${e.premioOferta.map((id) => { const p = premioDe(id); return `<button class="carta" data-a="premio" data-id="${id}">${arte(ARTE.premios[id])}<span><b>${esc(p.nome)}</b><br><span class="suave peq">${esc(p.texto)}</span></span></button>`; }).join('')}
  </div></div></div>`;
}

// ---------- desenhar ----------
function render() {
  const o = S.perfil.opcoes;
  document.documentElement.style.setProperty('--letra', o.letra);
  document.documentElement.style.setProperty('--vel', o.vel);
  let html = (TELAS[S.tela] ?? TELAS.inicio)();
  if (S.folha) {
    const f = S.folha;
    html += `<div class="veu" role="dialog" aria-modal="true"><div class="folha">
      <h2>${f.icone ? ic(f.icone) + ' ' : ''}${esc(f.titulo)}</h2>
      ${f.linhas?.length ? `<ul>${f.linhas.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      ${f.botoes.map((b) => bt(b.a, b.rotulo, { forte: b.forte, grande: true })).join('')}</div></div>`;
  }
  if (S.toast) html += `<div class="toast" role="status">${esc(S.toast)}</div>`;
  app.innerHTML = html;
  const r = app.querySelector('.registro'); if (r) r.scrollTop = r.scrollHeight;
}

// ---------- ações da tela ----------
const COMBATE = ['atacar', 'folego', 'pocao', 'surto', 'esquivar', 'frasco', 'fugir', 'sopro', 'adrenalina', 'inspiracao', 'karma', 'seguir'];
const ACOES = {
  async ir(el) { S.tela = el.dataset.t; S.folha = null; if (S.tela === 'inicio') S.temSave = await resumoSave(); render(); },
  async continuar() {
    const r = await abrirSave();
    if (!r) { toast('Nenhum save legível.'); S.temSave = false; return render(); }
    S.estado = r.estado; S.log = [{ t: `Partida retomada no andar ${r.estado.andar}.`, c: 'suave' }]; S.dado = null; S.tela = 'jogo';
    if (r.aviso) toast(r.aviso);
    render();
  },
  nova(el) {
    const dia = !!el.dataset.dia;
    const semente = dia ? `dia-${hoje()}` : `s-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    S.criacao = { nome: S.criacao?.nome || 'Arren', povo: S.criacao?.povo ?? null, semente, dia };
    S.tela = 'criacao'; render();
  },
  repetir() { S.criacao = { nome: S.morte?.nome ?? 'Arren', povo: S.morte?.povo ?? null, semente: S.morte?.semente, dia: false }; S.tela = 'criacao'; render(); },
  povo(el) { S.criacao.nome = document.getElementById('nome')?.value ?? S.criacao.nome; S.criacao.povo = el.dataset.id; render(); },
  async comecar() {
    const c = S.criacao; c.nome = (document.getElementById('nome')?.value || '').trim() || 'Sem nome';
    S.estado = novaPartida({ semente: c.semente, nome: c.nome, povo: c.povo });
    S.log = [{ t: `Andar 1. ${c.nome} entra na ruína.`, c: 'cor-bronze' }]; S.dado = null; S.alvo = null; S.morte = null;
    S.perfil.partidas++; await gravarPerfil(); await apagar(K_ANT); await gravarPartida();
    S.tela = 'jogo'; S.temSave = true; render();
  },
  sala(el) { return jogar({ tipo: 'entrarSala', sala: Number(el.dataset.i) }); },
  descer() { return jogar({ tipo: 'descer' }); },
  eco(el) { return jogar({ tipo: 'escolherEco', opcao: el.dataset.o }); },
  peso(el) { return jogar({ tipo: 'escolherPeso', id: el.dataset.id ?? null }); },
  premio(el) { return jogar({ tipo: 'escolherPremio', id: el.dataset.id }); },
  alvo(el) {
    const i = Number(el.dataset.i), c = S.estado.combate;
    if (alvoAtual(c) === i) toast(`${nomeMon(c.monstros, i)}: ${descricaoMonstro(c.monstros[i])}`);
    S.alvo = i; render();
  },
  log() { S.logAberto = !S.logAberto; render(); },
  ajudaModo() { S.ajuda = !S.ajuda; toast(S.ajuda ? 'Modo ajuda: toque num botão para ler o que ele faz.' : 'Modo ajuda desligado.'); render(); },
  async dica(el) { S.perfil.dicas.push(el.dataset.id); await gravarPerfil(); render(); },
  fecharFolha() { S.folha = null; render(); },
  async sairSim() { S.folha = null; S.tela = 'inicio'; S.temSave = await resumoSave(); render(); },
  async opc(el) {
    const k = el.dataset.k, raw = el.dataset.v;
    S.perfil.opcoes[k] = raw === 'true' ? true : raw === 'false' ? false : Number(raw);
    await gravarPerfil(); render();
  },
  copiarMorte() {
    const m = S.morte; if (!m) return;
    copiar([`Ecos de Orvanna ${VERSAO} · ${m.data}`, `${m.nome} (${povoDe(m.povo)?.nome}) caiu no andar ${m.andar}, nível ${m.nivel}. Placar ${m.placar}.`,
      `Semente: ${m.semente}`, `Prêmios: ${m.premios.map((p) => premioDe(p)?.nome).join(', ') || 'nenhum'}`, '', ...m.log].join('\n'));
  },
  exportarMortes() { copiar(JSON.stringify({ jogo: 'Ecos de Orvanna', versao: VERSAO, exportado: hoje(), partidas: S.perfil.partidas, mortes: S.perfil.diario }, null, 1)); },
  copiarErro() { copiar(JSON.stringify({ versao: VERSAO, ...S.erro, estado: S.estado ? { andar: S.estado.andar, fase: S.estado.fase, semente: S.estado.semente } : null }, null, 1)); },
};
for (const a of COMBATE) ACOES[a] = () => jogar({ tipo: a, ...(a === 'atacar' ? { alvo: alvoAtual(S.estado.combate) } : {}) });

async function copiar(t) {
  try { await navigator.clipboard.writeText(t); toast('Copiado.'); }
  catch { const x = document.createElement('textarea'); x.value = t; document.body.append(x); x.select(); document.execCommand('copy'); x.remove(); toast('Copiado.'); }
  render();
}

let ocupado = false;
document.addEventListener('click', async (ev) => {
  const aj = S.ajuda && ev.target.closest('[data-ajuda]');
  if (aj && TEXTOS.ajuda[aj.dataset.ajuda]) { ev.preventDefault(); toast(TEXTOS.ajuda[aj.dataset.ajuda]); return render(); }
  const el = ev.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const f = ACOES[el.dataset.a];
  if (!f || ocupado) return;
  ocupado = true;
  try { await f(el); } finally { ocupado = false; }
});
document.addEventListener('input', (ev) => { if (ev.target.id === 'nome' && S.criacao) S.criacao.nome = ev.target.value; });

// ---------- botão Voltar do Android ----------
export async function voltar() {
  if (S.folha) { S.folha = null; return render(); }
  if (S.tela === 'jogo' && S.estado?.fase === 'combate') {
    S.folha = { titulo: 'Sair para o início?', linhas: ['A partida fica salva.'], botoes: [{ rotulo: 'Sair', a: 'sairSim', forte: true }, { rotulo: 'Ficar', a: 'fecharFolha' }] };
    return render();
  }
  if (S.tela === 'inicio') return plugin('App')?.exitApp();
  S.tela = 'inicio'; S.temSave = await resumoSave(); render();
}
plugin('App')?.addListener('backButton', voltar);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') voltar(); });

// ---------- erro ----------
function falha(msg, pilha) {
  S.erro = { msg: String(msg), pilha: String(pilha ?? ''), quando: new Date().toISOString() };
  S.perfil.erros = [...(S.perfil.erros ?? []).slice(-9), S.erro];
  gravarPerfil().catch(() => {});
  S.tela = 'erro'; S.folha = null;
  try { render(); } catch { app.textContent = 'Erro: ' + msg; }
}
window.onerror = (msg, _f, _l, _c, err) => { falha(msg, err?.stack); return true; };
window.onunhandledrejection = (ev) => falha(ev.reason?.message ?? ev.reason, ev.reason?.stack);

// ---------- início ----------
async function resumoSave() {
  const t = await ler(K_SAVE);
  if (!t) return false;
  const r = lerSave(t);
  if (r.erro) return (await ler(K_ANT)) ? 'save anterior' : false;
  return `Andar ${r.estado.andar} · Nv ${r.estado.heroi.nivel}`;
}
async function iniciar() {
  try { const p = JSON.parse((await ler(K_PERFIL)) ?? 'null'); if (p) S.perfil = { ...PERFIL0(), ...p, opcoes: { ...PERFIL0().opcoes, ...p.opcoes } }; }
  catch { /* perfil ilegível: começa limpo */ }
  S.temSave = await resumoSave();
  render();
}
iniciar();
window.__orvanna = { S, VERSAO, MONSTROS, render, jogar }; // inspeção no teste de tela
