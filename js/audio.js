// Sonido de piano sintetizado con Web Audio (sin muestras: carga al instante).
window.Sound = (() => {
  let ctx, out, wave, noise; const held = new Map();
  let volume = 0.8;
  function init() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume(); return ctx; }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    build(ctx, ctx.destination);
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    ctx.resume();
    return ctx;
  }
  function build(c, dest) {
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    out = c.createGain(); out.gain.value = volume; out.connect(comp).connect(dest);
    const amp = [0, 1, .55, .32, .22, .12, .09, .03, .05, .03, .02, .015, .01];
    wave = c.createPeriodicWave(new Float32Array(amp.length), new Float32Array(amp));
    noise = c.createBuffer(1, c.sampleRate * .03, c.sampleRate);
    const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nd.length);
  }
  function voice(c, midi, vel, t) {
    const f = 440 * 2 ** ((midi - 69) / 12), life = Math.max(.7, 7 - (midi - 30) * .085);
    const g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = .3;
    lp.frequency.setValueAtTime(Math.min(16000, f * (3 + 7 * vel)), t);
    lp.frequency.exponentialRampToValueAtTime(Math.min(8000, f * 2.2), t + life * .5);
    const peak = .34 * vel * (midi < 48 ? 1.15 : 1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + .004);
    g.gain.exponentialRampToValueAtTime(peak * .45, t + .18);
    g.gain.exponentialRampToValueAtTime(.0004, t + life);
    const oscs = [-1.6, 1.6].map(det => { const o = c.createOscillator(); o.setPeriodicWave(wave); o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + life); return o; });
    const n = c.createBufferSource(), ng = c.createGain(); n.buffer = noise; ng.gain.value = .05 * vel; n.connect(ng).connect(out); n.start(t);
    lp.connect(g).connect(out);
    return at => { g.gain.cancelScheduledValues(at); g.gain.setTargetAtTime(0, at, .07); oscs.forEach(o => { try { o.stop(at + .5); } catch {} }); };
  }
  return {
    init, build, voice,
    get ctx() { return ctx; },
    on(id, midi, vel = .75) { init(); this.off(id); held.set(id, voice(ctx, midi, vel, ctx.currentTime)); },
    off(id) { const s = held.get(id); if (s) { s(ctx.currentTime); held.delete(id); } },
    // Nota con duración conocida (acompañamiento y demostración).
    ping(midi, dur, vel = .6) { init(); voice(ctx, midi, vel, ctx.currentTime)(ctx.currentTime + Math.max(.12, dur)); },
    click(strong) {
      init(); const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = strong ? 1760 : 1175; g.gain.setValueAtTime(.16, t); g.gain.exponentialRampToValueAtTime(.001, t + .05);
      o.connect(g).connect(out); o.start(t); o.stop(t + .06);
    },
    silence() { for (const id of [...held.keys()]) this.off(id); },
    set volume(v) { volume = v; if (out) out.gain.value = v; },
  };
})();
