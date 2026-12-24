class Agate extends AudioWorkletProcessor {
constructor(options) {
super();
const { bytes, seed } = options.processorOptions;
this.wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
this.wasm.start(sampleRate, seed);
this.port.onmessage = ({ data }) => {
const w = this.wasm;
if (data.line) {
const at = w.line(data.which, data.line.length);
new Float32Array(w.memory.buffer, at, data.line.length).set(data.line);
w.keep();
return;
}
w.air(...data.slice(0, 10));
for (let i = 10; i + 3 < data.length; i += 4) w.cue(data[i], data[i + 1], data[i + 2], data[i + 3]);
};
}
process(_, [out]) {
const n = out[0].length, at = this.wasm.fill(n);
const block = new Float32Array(this.wasm.memory.buffer, at, n * 2);
const left = out[0], right = out[1] || out[0];
for (let i = 0; i < n; i++) { left[i] = block[i * 2]; right[i] = block[i * 2 + 1]; }
return true;
}
}
registerProcessor('agate', Agate);
