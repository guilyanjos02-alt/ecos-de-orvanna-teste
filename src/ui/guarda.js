// Onde guardar: no APK, @capacitor/preferences (o Android pode limpar o localStorage do WebView); no navegador, localStorage.
// capacitor.js (cópia de @capacitor/core, carregada no index.html) dá o registerPlugin; só no aparelho usa o nativo.
const cache = {};
export const plugin = (nome) => {
  const C = window.Capacitor;
  if (!C?.isNativePlatform?.() || !C.registerPlugin) return null;
  return (cache[nome] ??= C.registerPlugin(nome));
};
const pref = () => plugin('Preferences');

export async function ler(chave) {
  const p = pref();
  if (p) return (await p.get({ key: chave })).value ?? null;
  return localStorage.getItem(chave);
}
export async function gravar(chave, valor) {
  const p = pref();
  if (p) return p.set({ key: chave, value: valor });
  localStorage.setItem(chave, valor);
}
export async function apagar(chave) {
  const p = pref();
  if (p) return p.remove({ key: chave });
  localStorage.removeItem(chave);
}

// Vibração curta (crítico, golpe forte).
export function vibrar(ms = 40) {
  const h = plugin('Haptics');
  if (h) h.impact({ style: ms > 50 ? 'HEAVY' : 'MEDIUM' }).catch(() => {});
  else navigator.vibrate?.(ms);
}

// Som curto (desligado por padrão).
let ctx = null;
export function bip(freq = 440, ms = 60) {
  try {
    ctx ??= new AudioContext();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq; g.gain.value = 0.05;
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + ms / 1000);
  } catch { /* sem áudio */ }
}
