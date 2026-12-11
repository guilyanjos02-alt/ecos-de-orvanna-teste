// Contrato do motor: agir(estado, acao) → { estado novo, eventos }. Sem DOM, sem Math.random.
// aplicar() muda o estado no lugar (o robô e o equilíbrio usam direto, por velocidade); agir() trabalha numa cópia.
import { semear } from './rng.js';
import { criarHeroi } from './heroi.js';
import { novoAndar, entrarSala, escolherEco, escolherPremio, descer, posChefe, escolherPeso } from './andar.js';
export { placar } from './andar.js';
import { acaoCombate } from './combate.js';

export const VERSAO_SAVE = 1;

export function novaPartida({ semente, nome, povo }) {
  const e = { versao: VERSAO_SAVE, semente, rng: semear(semente), andar: 1, fase: 'mapa',
    heroi: criarHeroi(nome, povo), mapa: null, combate: null, eco: null, premioOferta: [], premios: [],
    codice: [], pesos: [], pesoOferta: [], chefeVencido: false, morte: null };
  novoAndar(e, []);
  return e;
}

const erro = (motivo) => [{ tipo: 'erro', motivo }];

export function aplicar(e, a) {
  const ev = [];
  let r = null;
  if (e.fase === 'morto') r = erro('partida encerrada');
  else if (e.fase === 'combate') r = acaoCombate(e, a, ev);
  else if (e.fase === 'eco') r = a.tipo === 'escolherEco' ? escolherEco(e, a.opcao, ev) : erro('escolha no eco');
  else if (e.fase === 'peso') r = a.tipo === 'escolherPeso' ? escolherPeso(e, a.id ?? null, ev) : erro('aceite ou recuse o Peso');
  else if (e.fase === 'premio') r = a.tipo === 'escolherPremio' ? escolherPremio(e, a.id, ev) : erro('escolha um prêmio');
  else if (a.tipo === 'entrarSala') r = entrarSala(e, a.sala, ev);
  else if (a.tipo === 'descer') r = descer(e, ev);
  else r = erro(`ação inválida no mapa: ${a?.tipo}`);
  if (r) return r;
  if (e.chefeVencido) posChefe(e, ev);
  return ev;
}

export function agir(estado, acao) {
  const novo = structuredClone(estado);
  const eventos = aplicar(novo, acao ?? {});
  if (eventos.length === 1 && eventos[0].tipo === 'erro') return { estado: structuredClone(estado), eventos };
  return { estado: novo, eventos };
}
