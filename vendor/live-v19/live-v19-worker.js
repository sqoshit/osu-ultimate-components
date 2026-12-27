'use strict';
// Difficulty math is compiled from the pinned v19 port, not the legacy rosu PP engine.
const encoder = new TextEncoder();
const decoder = new TextDecoder();
let engine = null;
const mapCache = new Map(); // FIFO matches the 16 parsed-map slots in WASM.
const attributeCache = new Map();
const ready = (async () => {
  const response = await fetch('calculator.wasm');
  if (!response.ok) throw new Error('Unable to load the Live v19 WASM binary.');
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer());
  engine = instance.exports;
  postMessage({type: 'ready'});
})().catch(error => {
  postMessage({type: 'startup-error', error: String(error?.message || error)});
});

function modsBits(csv) {
  const mods = String(csv || '').split(',').map(m => m.trim());
  const flags = {EZ: 2, TD: 4, HD: 8, HR: 16, DT: 64, HT: 256, NC: 576, FL: 1024};
  let bits = 0;
  for (const mod of mods) bits |= flags[mod] || 0;
  // The old calculator applies difficulty mods in input order. Retain the
  // HR-before-EZ distinction even for this normally incompatible combination.
  if (mods.includes('HR') && mods.includes('EZ') && mods.indexOf('HR') < mods.indexOf('EZ')) bits |= 1 << 29;
  return bits;
}

function calculate(osuFile, modsCsv) {
  const bytes = encoder.encode(String(osuFile || ''));
  const input = engine.allocate(bytes.length);
  let output = 0, outputLength = 0;
  try {
    new Uint8Array(engine.memory.buffer, input, bytes.length).set(bytes);
    const packed = engine.calculate(input, bytes.length, modsBits(modsCsv));
    output = Number(packed & 0xffffffffn);
    outputLength = Number(packed >> 32n);
    const attributes = JSON.parse(decoder.decode(new Uint8Array(engine.memory.buffer, output, outputLength)));
    if (attributes.error) throw new Error(attributes.error);
    return attributes;
  } finally {
    engine.deallocate(input, bytes.length);
    if (output) engine.deallocate(output, outputLength);
  }
}

function calculateConfigured(osuFile, modsCsv, ruleset = 0, configuredMods = null) {
  const text = String(osuFile || '');
  const mods = Array.isArray(configuredMods) ? configuredMods : String(modsCsv || '').split(',').filter(Boolean);
  if (mods.some(m => ['AS', 'WU', 'WD'].includes(typeof m === 'string' ? m : m?.acronym))) {
    throw new Error('Variable-rate mods are not supported by this calculator.');
  }
  let handle = mapCache.get(text);
  if (!handle) {
    const bytes = encoder.encode(text);
    const input = engine.allocate(bytes.length);
    try {
      new Uint8Array(engine.memory.buffer, input, bytes.length).set(bytes);
      handle = engine.register_map(input, bytes.length);
    } finally { engine.deallocate(input, bytes.length); }
    if (!handle) throw new Error('Invalid or excessively complex osu file.');
    mapCache.set(text, handle);
    while (mapCache.size > 16) mapCache.delete(mapCache.keys().next().value);
  }
  const key = JSON.stringify({mapHandle: handle, ruleset: Number(ruleset), mods});
  if (attributeCache.has(key)) return attributeCache.get(key);
  const bytes = encoder.encode(key);
  const input = engine.allocate(bytes.length);
  let output = 0, outputLength = 0;
  try {
    new Uint8Array(engine.memory.buffer, input, bytes.length).set(bytes);
    const packed = engine.calculate_request(input, bytes.length);
    output = Number(packed & 0xffffffffn);
    outputLength = Number(packed >> 32n);
    const attrs = JSON.parse(decoder.decode(new Uint8Array(engine.memory.buffer, output, outputLength)));
    if (attrs.error) throw new Error(attrs.error);
    attributeCache.set(key, attrs);
    while (attributeCache.size > 256) attributeCache.delete(attributeCache.keys().next().value);
    return attrs;
  } finally {
    engine.deallocate(input, bytes.length);
    if (output) engine.deallocate(output, outputLength);
  }
}

onmessage = async ({data}) => {
  if (data?.type !== 'calculate') return;
  await ready;
  try {
    if (!engine) throw new Error('Live v19 WASM is unavailable.');
    postMessage({type: 'result', requestId: data.requestId,
      attributes: calculateConfigured(data.osuFile, data.modsCsv, data.ruleset ?? 0, data.mods)});
  } catch (error) {
    postMessage({type: 'error', requestId: data.requestId, error: String(error?.message || error)});
  }
};
