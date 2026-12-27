(function (global) {
  "use strict";

  // Music and effects share this graph clock. Rendering never starts sounds:
  // an independent timer queues their exact AudioContext sample deadlines.
  class AudioTimeline {
    constructor(context, options = {}) {
      this.context = context;
      this.events = [];
      this.nextEvent = 0;
      this.rate = 1;
      this.mapAnchor = 0;
      this.contextAnchor = context.currentTime;
      this.timelineOffset = 0;
      this.running = false;
      this.source = null;
      this.timer = null;
      this.presentation = null;
      this.now = options.now || (() => global.performance.now());
      this.onEvent = options.onEvent || (() => {});
      this.onTick = options.onTick || (() => {});
      this.onLate = options.onLate || (() => {});
      this.onEnded = options.onEnded || (() => {});
      this.lookahead = Number(options.lookaheadMs ?? 1000) / 1000;
      this.mediaLookahead = Number(options.mediaLookaheadMs ?? 300) / 1000;
      this.setTimer = options.setTimer || global.setInterval.bind(global);
      this.clearTimer = options.clearTimer || global.clearInterval.bind(global);
    }

    setEvents(events, offsetMs = this.timelineOffset) {
      this.events = events || [];
      this.timelineOffset = Number(offsetMs) || 0;
      const now = this.position() + this.timelineOffset;
      this.nextEvent = this.lowerBound(now + (this.running ? 0.001 : 0));
    }

    lowerBound(time) {
      let lo = 0, hi = this.events.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (this.events[mid].time < time) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }

    start({ buffer = null, output = null, offsetMs = 0, rate = 1, startDelayMs = 20, positionProvider = null } = {}) {
      this.stop();
      this.mapAnchor = Math.max(0, Number(offsetMs) || 0);
      this.rate = Math.max(0.01, Number(rate) || 1);
      this.contextAnchor = this.context.currentTime + Math.max(0, startDelayMs) / 1000;
      this.nextEvent = this.lowerBound(this.mapAnchor + this.timelineOffset);
      this.running = true;
      this.positionProvider = positionProvider;
      if (buffer && output && this.mapAnchor < buffer.duration * 1000) {
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = this.rate;
        source.connect(output);
        source.onended = () => {
          try { source.disconnect(); } catch { /* already disconnected */ }
          if (this.source !== source) return;
          this.source = null;
          this.onEnded();
        };
        this.source = source;
        source.start(this.contextAnchor, this.mapAnchor / 1000);
      }
      this.pump();
      this.timer = this.setTimer(() => this.pump(), 25);
    }

    outputTime() {
      let graphTime = this.context.currentTime;
      if (this.context.state === "running" && typeof this.context.getOutputTimestamp === "function") {
        const stamp = this.context.getOutputTimestamp();
        const now = this.now();
        // Use device output position instead of guessing an offset from FPS.
        if (stamp.contextTime > 0 && stamp.performanceTime > 0) {
          graphTime = Math.min(graphTime, stamp.contextTime + Math.max(0, now - stamp.performanceTime) / 1000);
        }
      }
      return graphTime;
    }

    position(audible = false) {
      if (!this.running) return this.mapAnchor;
      const graphNow = this.context.currentTime;
      const graphTime = audible ? this.outputTime() : graphNow;
      if (this.positionProvider) {
        const position = Number(this.positionProvider());
        // Media position drives graph scheduling; rendering follows the same
        // samples at the device output, just as it does for decoded music.
        const outputDelay = audible ? Math.max(0, graphNow - graphTime) * 1000 * this.rate : 0;
        const observed = Number.isFinite(position) ? Math.max(this.mapAnchor, position - outputDelay) : this.mapAnchor;
        return audible ? this.presentationPosition(observed) : observed;
      }
      const observed = this.mapAnchor + Math.max(0, graphTime - this.contextAnchor) * 1000 * this.rate;
      return audible ? this.presentationPosition(observed) : observed;
    }

    presentationPosition(observed) {
      const now = this.now(), previous = this.presentation;
      // Output timestamps/media currentTime arrive in audio quanta, not display
      // frames. Follow their phase with a continuous visual clock; sound events
      // keep using the untouched graph clock. No FPS-dependent lead or offset.
      if (!previous || this.context.state !== "running" || observed <= this.mapAnchor) {
        this.presentation = { time: now, position: observed };
        return observed;
      }
      const elapsed = Math.max(0, now - previous.time), advance = elapsed * this.rate;
      const predicted = previous.position + advance, error = observed - predicted;
      if (elapsed > 250 || Math.abs(error) > 80) {
        this.presentation = { time: now, position: observed };
        return observed;
      }
      const correction = error * (1 - Math.exp(-elapsed / 120));
      const position = predicted + Math.max(-advance * .08, Math.min(advance * .08, correction));
      previous.time = now; previous.position = position;
      return position;
    }

    contextTimeAt(eventTime) {
      if (this.positionProvider) return this.context.currentTime + (eventTime - this.timelineOffset - this.position()) / (1000 * this.rate);
      return this.contextAnchor + (eventTime - this.timelineOffset - this.mapAnchor) / (1000 * this.rate);
    }

    pump() {
      if (!this.running || this.context.state !== "running") return;
      const now = this.context.currentTime;
      // Native stretching settles its clock after startup/seek. A full second
      // queued against that initial estimate can preserve a stale offset.
      // Keep enough headroom for 200ms tasks, then read the live media clock.
      const horizon = now + (this.positionProvider ? Math.min(this.lookahead, this.mediaLookahead) : this.lookahead);
      while (this.nextEvent < this.events.length) {
        const event = this.events[this.nextEvent];
        const when = this.contextTimeAt(event.time);
        if (when > horizon) break;
        this.nextEvent += 1;
        // Long suspension must never burst old notes on the next frame.
        if (when < now) { this.onLate(event, (now - when) * 1000); continue; }
        this.onEvent(event, when, 0);
      }
      this.onTick(this.position(), this);
    }

    stop() {
      const position = this.position();
      if (this.timer !== null) this.clearTimer(this.timer);
      this.timer = null;
      this.running = false;
      this.presentation = null;
      this.positionProvider = null;
      const source = this.source;
      this.source = null;
      if (source) {
        source.onended = null;
        try { source.stop(); source.disconnect(); } catch { /* ended source */ }
      }
      this.mapAnchor = position;
      return position;
    }
  }

  const api = Object.freeze({ AudioTimeline });
  global.VipAudioTimeline = api;
  if (typeof module === "object" && module?.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
