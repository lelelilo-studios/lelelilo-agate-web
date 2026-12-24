const BUILD = window.__lelelilo_build;
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const canvas = $('lelelilo');
const show = id => { for (const s of ['loading', 'unsupported', 'failed']) $(s).classList.toggle('hidden', s !== id); };
const progress = k => { $('rings').style.setProperty('--k', Math.max(0, Math.min(1, k)).toFixed(3)); };
const fail = e => { console.error(e); $('errtext').textContent = String(e && e.message || e); show('failed'); };
$('again').addEventListener('click', e => { e.preventDefault(); location.reload(); });
const store = {
get(k) { try { return localStorage.getItem(k); } catch { return null; } },
set(k, v) { try { localStorage.setItem(k, v); } catch {  } },
};
async function hasWebGPU() {
if (!navigator.gpu) return 'This browser has no WebGPU.';
try { return await navigator.gpu.requestAdapter() ? null : 'WebGPU is here but found no graphics it can use.'; }
catch (e) { return 'WebGPU could not start: ' + e.message; }
}
const sizes = new Map(), had = new Map();
async function fetched(url, about) {
const res = await fetch(`${url}?v=${BUILD}`);
if (!res.ok) throw new Error(`Could not download the game (${res.status})`);
sizes.set(url, about);
const reader = res.body.getReader(), parts = [];
let got = 0;
for (;;) {
const { done, value } = await reader.read(); if (done) break;
parts.push(value); got += value.length; had.set(url, got);
const all = [...sizes.values()].reduce((a, b) => a + b, 0);
progress([...had.entries()].reduce((a, [u, n]) => a + Math.min(n, sizes.get(u)), 0) / all * 0.85);
}
return new Uint8Array(await new Blob(parts).arrayBuffer());
}
function unpacked(pack) {
const view = new DataView(pack.buffer, pack.byteOffset, pack.byteLength), files = new Map(), text = new TextDecoder();
let at = 8;
for (let i = view.getUint32(4, true); i > 0; i--) {
const n = view.getUint32(at, true), name = text.decode(pack.subarray(at + 4, at + 4 + n));
at += 4 + n;
const size = view.getUint32(at, true);
files.set(name, pack.subarray(at + 4, at + 4 + size));
at += 4 + size;
}
return files;
}
const sound = { ctx: null, node: null, bytes: null, starting: false };
async function wake() {
if (sound.ctx) { if (sound.ctx.state !== 'running' && !document.hidden) sound.ctx.resume().catch(() => {}); return; }
if (sound.starting || !sound.bytes) return;
sound.starting = true;
try {
const Context = window.AudioContext || window.webkitAudioContext;
const ctx = new Context({ latencyHint: 'interactive' });
ctx.resume().catch(() => {});
if (navigator.audioSession) navigator.audioSession.type = 'ambient';
await ctx.audioWorklet.addModule(`sound.js?v=${BUILD}`);
const node = new AudioWorkletNode(ctx, 'agate', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { bytes: sound.bytes, seed: 1 + Math.floor(Math.random() * 1e6) } });
node.connect(ctx.destination);
sound.ctx = ctx; sound.node = node;
voices(ctx, node);
} catch (e) { console.warn('no sound: ' + e.message); }
}
let lines = [];
async function voices(ctx, node) {
const res = await fetch(`voice.pak?v=${BUILD}`).catch(() => null);
if (!res || !res.ok) return;
const files = unpacked(new Uint8Array(await res.arrayBuffer()));
for (const [name, bytes] of files) {
const which = lines.indexOf(name.replace(/\.ogg$/, ''));
if (which < 0) continue;
try {
const heard = await ctx.decodeAudioData(bytes.slice().buffer);
const line = heard.getChannelData(0).slice();
node.port.postMessage({ which, line }, [line.buffer]);
} catch {  }
}
}
const today = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); };
(async () => {
progress(0.02);
const why = await hasWebGPU();
if (why) { $('why').textContent = why; show('unsupported'); return; }
try {
const [module, wasm, files, synth] = await Promise.all([
import(`./pkg/agate.js?v=${BUILD}`), fetched('pkg/agate_bg.wasm', 593290), fetched('game.pak', 1012385), fetched('sound.wasm', 79481),
]);
sound.bytes = synth;
await module.default({ module_or_path: wasm });
lines = module.lines().split(' ');
progress(0.9);
const safe = () => { const s = getComputedStyle($('safe')); return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(v => parseFloat(v) || 0); };
const size = () => [canvas.clientWidth, canvas.clientHeight];
const [w0, h0] = size(), ratio0 = Math.min(devicePixelRatio || 1, 2);
canvas.width = Math.max(1, Math.round(w0 * ratio0)); canvas.height = Math.max(1, Math.round(h0 * ratio0));
const game = await module.Game.open(canvas, files, store.get('agate'), Number(store.get('agate-step')) || 0);
if (params.has('demo')) game.demo();
if (params.has('capture')) {
const [w, h] = [canvas.width, canvas.height];
window.__lelelilo_capture = { width: w, height: h, data: await game.picture(files, w, h, Number(params.get('secs') || 1)) };
}
let busy = false, running = false, drawn = false;
const place = () => { const [w, h] = size(); if (!busy) game.place(w, h, devicePixelRatio || 1, ...safe()); };
const loop = async at => {
if (!running) return;
requestAnimationFrame(loop);
if (busy) return;
if (game.lost()) {
busy = true;
try { await game.mend(files); } catch (e) { running = false; fail(e); }
busy = false;
if (!running && !document.hidden) run(); else if (document.hidden) rest();
return;
}
place();
const ok = game.frame(at);
const said = game.said();
if (sound.node && said.length) sound.node.port.postMessage(said);
const buzz = game.buzz();
if (buzz && navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(buzz);
const kept = game.kept();
if (kept) store.set('agate', kept);
if (ok && !drawn) {
drawn = true;
progress(1);
$('loading').classList.add('gone');
dispatchEvent(new Event('lelelilo-ready'));
}
};
const run = () => { if (running || document.hidden) return; running = true; game.day(today()); requestAnimationFrame(loop); };
const rest = () => {
running = false;
if (!busy) { game.pause(); const kept = game.kept(); if (kept) store.set('agate', kept); }
store.set('agate-step', game.step());
sound.ctx?.suspend().catch(() => {});
};
document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); else { run(); if (sound.ctx) wake(); } });
addEventListener('pagehide', rest);
addEventListener('pageshow', run);
const touch = (e, phase) => {
e.preventDefault();
if (phase === 0) {
wake();
try { canvas.setPointerCapture(e.pointerId); } catch {  }
if (params.has('demo')) game.take_over();
}
const all = phase === 1 && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
for (const p of all.length ? all : [e]) game.touch(e.pointerId, phase, p.clientX, p.clientY);
};
const guarded = phase => e => { if (!busy) touch(e, phase); };
canvas.addEventListener('pointerdown', guarded(0));
canvas.addEventListener('pointermove', e => { if (!busy && (e.buttons || e.pointerType === 'touch')) touch(e, 1); });
canvas.addEventListener('pointerup', guarded(2));
canvas.addEventListener('pointercancel', guarded(3));
addEventListener('touchend', wake, { passive: true });
if (params.has('check')) window.__game = game;
run();
} catch (e) { fail(e); }
})();
