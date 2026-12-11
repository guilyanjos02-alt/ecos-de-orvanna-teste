// Save: o estado inteiro em JSON + versão. Abrir save antigo → migrar; sem migração → erro (a tela avisa e apaga).
import { VERSAO_SAVE } from './index.js';

// Migrações em ordem: MIGRAR[n] leva um estado da versão n para n+1.
const MIGRAR = {
  // v0 (fatia de teste): sem Códice, sem lista de prêmios, sem Pesos.
  0: (e) => ({ ...e, codice: e.codice ?? [], premios: e.premios ?? [], pesos: e.pesos ?? [], pesoOferta: e.pesoOferta ?? [], versao: 1 }),
};

export function serializar(estado) {
  return JSON.stringify({ versao: VERSAO_SAVE, estado });
}

export function lerSave(texto) {
  let dado;
  try { dado = JSON.parse(texto); } catch { return { erro: 'save ilegível' }; }
  if (!dado || typeof dado !== 'object' || !dado.estado || typeof dado.versao !== 'number') return { erro: 'save ilegível' };
  let e = dado.estado, v = dado.versao;
  if (v > VERSAO_SAVE) return { erro: `save de versão nova (${v})` };
  while (v < VERSAO_SAVE) {
    if (!MIGRAR[v]) return { erro: `sem migração da versão ${v}` };
    e = MIGRAR[v](e); v++;
  }
  if (!e.heroi || !e.rng || e.rng.length !== 4 || !e.fase) return { erro: 'save incompleto' };
  return { estado: e, migrado: dado.versao !== VERSAO_SAVE };
}
