(() => {
  'use strict';
  const CHANNEL = 'oep-live-v19';
  const worker = new Worker('live-v19-worker.js');
  const pending = new Map();
  const completed = new Map();
  let ready = false;
  let startupError = null;
  const reply = (target, origin, message) => target?.postMessage({channel: CHANNEL, ...message}, origin || '*');

  worker.onmessage = ({data}) => {
    if (data.type === 'ready') {
      ready = true;
      reply(window.parent, '*', {type: 'ready'});
      return;
    }
    if (data.type === 'startup-error') {
      startupError = String(data.error);
      reply(window.parent, '*', {type: 'error', requestId: null, error: startupError});
      return;
    }
    const request = pending.get(data.requestId);
    if (!request) return;
    pending.delete(data.requestId);
    completed.set(data.requestId, data);
    while (completed.size > 128) completed.delete(completed.keys().next().value);
    reply(request.source, request.origin, data);
  };
  worker.onerror = () => {
    ready = false;
    startupError = 'Live v19 worker failed.';
    for (const [requestId, request] of pending) reply(request.source, request.origin, {type: 'error', requestId, error: startupError});
    pending.clear();
    reply(window.parent, '*', {type: 'error', requestId: null, error: startupError});
  };
  window.addEventListener('message', event => {
    const m = event.data;
    if (event.source !== window.parent || !m || m.channel !== CHANNEL) return;
    if (m.type === 'status') {
      reply(event.source, event.origin, startupError
        ? {type: 'error', requestId: null, error: startupError}
        : {type: ready ? 'ready' : 'starting'});
      return;
    }
    if (m.type !== 'calculate' || typeof m.requestId !== 'string') return;
    if (!ready) {
      reply(event.source, event.origin, {type: 'error', requestId: m.requestId, error: startupError || 'Live v19 engine is still starting.'});
      return;
    }
    if (completed.has(m.requestId)) {
      reply(event.source, event.origin, completed.get(m.requestId));
      return;
    }
    if (pending.has(m.requestId)) return;
    if (pending.size >= 256) {
      reply(event.source, event.origin, {type: 'error', requestId: m.requestId, error: 'Live v19 calculation queue is full.'});
      return;
    }
    pending.set(m.requestId, {source: event.source, origin: event.origin});
    worker.postMessage({type: 'calculate', requestId: m.requestId, osuFile: m.osuFile, modsCsv: m.modsCsv,
      ruleset: m.ruleset ?? 0, mods: m.mods});
  });
})();
