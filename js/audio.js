/* ============================================================
   LIVIN SHIT — audio manager. All files in assets/sfx/*.mp3 are
   rendered offline by tools/generate_sfx.py (pure numpy DSP —
   no synth libraries, no external samples, no AI).
   ============================================================ */
window.LS = window.LS || {};
(function () {
  'use strict';
  const LS = window.LS;
  const C = LS.CONFIG;

  const AudioSys = {
    ctx: null,
    master: null,
    buffers: new Map(),
    volume: 0.7,
    unlocked: false,
    failed: false,
    ambient: { current: null, source: null, gain: null },

    init() {
      if (this.ctx) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { this.failed = true; return; }
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.ctx.destination);
      } catch (e) { this.failed = true; }
    },

    unlock() {
      this.init();
      if (!this.ctx || this.failed) return;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.unlocked) {
        this.unlocked = true;
        this.loadAll();
      }
    },

    async loadAll() {
      for (const name of C.SFX) this.load(name);
      for (const key in C.AMBIENTS) this.load(C.AMBIENTS[key], true);
    },

    async load(name, loop = false) {
      if (!this.ctx || this.buffers.has(name)) return;
      try {
        let arr;
        const b64 = (window.LS.SFX_B64 || {})[name];
        if (b64) {
          const bin = atob(b64);
          const u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          arr = u8.buffer;
        } else {
          const res = await fetch('assets/sfx/' + name + '.mp3');
          if (!res.ok) throw new Error('http ' + res.status);
          arr = await res.arrayBuffer();
        }
        const buf = await this.ctx.decodeAudioData(arr);
        this.buffers.set(name, { buf, loop });
      } catch (e) {
        // audio must never break the game
        this.buffers.set(name, null);
      }
    },

    play(name, opts = {}) {
      if (!this.ctx || this.failed || !this.unlocked) return;
      const entry = this.buffers.get(name);
      if (!entry || !entry.buf) return;
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = entry.buf;
        src.playbackRate.value = opts.rate || 1;
        const g = this.ctx.createGain();
        g.gain.value = (opts.vol == null ? 1 : opts.vol);
        src.connect(g); g.connect(this.master);
        src.start();
        return src;
      } catch (e) { /* noop */ }
    },

    setAmbient(name) {
      if (!this.ctx || this.failed || !this.unlocked) { this.ambient.current = name; return; }
      if (this.ambient.current === name) return;
      this.ambient.current = name;
      try {
        if (this.ambient.source) {
          const old = this.ambient;
          const t = this.ctx.currentTime;
          old.gain.gain.linearRampToValueAtTime(0, t + 1.2);
          setTimeout(() => { try { old.source.stop(); } catch (e) {} }, 1400);
          this.ambient.source = null;
        }
        if (!name) return;
        const entry = this.buffers.get(C.AMBIENTS[name]);
        if (!entry || !entry.buf) return;
        const src = this.ctx.createBufferSource();
        src.buffer = entry.buf; src.loop = true;
        const g = this.ctx.createGain();
        g.gain.value = 0;
        g.gain.linearRampToValueAtTime(0.5, this.ctx.currentTime + 2.0);
        src.connect(g); g.connect(this.master);
        src.start();
        this.ambient.source = src;
        this.ambient.gain = g;
      } catch (e) { /* noop */ }
    },

    setVolume(v) {
      this.volume = v;
      if (this.master) this.master.gain.value = v;
    },
  };

  LS.audio = AudioSys;
})();
