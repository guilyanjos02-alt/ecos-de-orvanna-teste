// RNG com semente (sfc32). O estado (4 números de 32 bits) mora em estado.rng.
// As funções avançam estado.rng no lugar: o motor chama-as sobre a cópia do estado que vai devolver.
// Testes podem forçar resultados: estado._dados = [14, 3] (d) e estado._u01 = [0.5] (u01) são usados antes do sfc32.

// Semente em texto → 4 números (hash cyrb128).
export function semear(texto) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < texto.length; i++) {
    const k = texto.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  const e = { rng: [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0] };
  for (let i = 0; i < 15; i++) u32(e); // descarta o começo
  return e.rng;
}

// Próximo número inteiro de 32 bits.
export function u32(estado) {
  let [a, b, c, d] = estado.rng;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  estado.rng = [a >>> 0, b >>> 0, c >>> 0, d >>> 0];
  return t >>> 0;
}

export const u01 = (estado) => (estado._u01?.length ? estado._u01.shift() : u32(estado) / 4294967296); // [0, 1)
export const d = (estado, n) => (estado._dados?.length ? estado._dados.shift() : 1 + Math.floor(u32(estado) / 4294967296 * n));
export const d20 = (estado) => d(estado, 20);
export const somar = (estado, n, lados) => { let s = 0; for (let i = 0; i < n; i++) s += d(estado, lados); return s; };
