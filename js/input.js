// Entradas: micrófono (reconoce un piano acústico), MIDI y teclado de la compu.
window.Input = (() => {
  // ---- Reconocimiento de notas en un espectro (dB por bin) ----
  // Recorre los picos de grave a agudo; a cada nota aceptada le descuenta sus armónicos.
  // expected: notas que la partitura espera ahora; se les exige menos.
  // Umbrales ajustados con grabaciones reales de un piano de cola.
  const K = { h2: .9, h3: .9, rest: .5, gain: 1.5, on: 5, want: 2, re: 9, reWant: 3, margin: 14, low: 5, weak: .03 };
  function detect(db, rate, size, expected = new Set()) {
    const hz = rate / size, n = db.length, mag = new Float32Array(n);
    let max = -200;
    for (let i = Math.ceil(60 / hz), e = Math.min(n, 4500 / hz | 0); i < e; i++) if (db[i] > max) max = db[i];
    if (max < -68) return [];
    for (let i = 0; i < n; i++) mag[i] = 10 ** (db[i] / 20);
    const top = 10 ** (max / 20);
    const around = f => {                      // máximo local cerca de f (±40 cents, al menos 1 bin)
      const c = f / hz, w = Math.max(1, c * .023); let m = 0, at = 0;
      for (let i = Math.max(1, Math.round(c - w)); i <= Math.min(n - 2, Math.round(c + w)); i++) if (mag[i] > m) { m = mag[i]; at = i; }
      return [m, at];
    };
    const peaks = [];
    for (let i = Math.max(2, Math.floor(60 / hz)), e = Math.min(n - 2, 2200 / hz | 0); i < e; i++) {
      if (mag[i] < top * .02 || mag[i] <= mag[i - 1] || mag[i] < mag[i + 1]) continue;
      const a = db[i - 1], b = db[i], c = db[i + 1], off = .5 * (a - c) / (a - 2 * b + c || 1);
      const f = (i + off) * hz, m = 69 + 12 * Math.log2(f / 440), midi = Math.round(m);
      if (Math.abs(m - midi) < .42) peaks.push({ midi, f, m: mag[i] });
    }
    const found = [], used = new Map();        // used: energía ya explicada por armónicos
    for (const pk of peaks) {
      if (found.some(x => x.midi === pk.midi)) continue;
      const want = expected.has(pk.midi);
      const explained = used.get(pk.midi) || 0;
      const rest = pk.m - explained;
      const near = h => { const [v, at] = around(pk.f * h); return v > pk.m * .02 && mag[at] >= mag[at - 1] && mag[at] >= mag[at + 1] ? v : 0; };
      // Grave con fundamental débil: si hay picos a 1,5 y 2,5 veces, la nota real está una octava abajo.
      if (!want && !explained && pk.midi >= 45 && pk.midi < 60 && near(.5) > pk.m * .06 && near(1.5) > pk.m * .15 && near(2.5) > pk.m * .1) {
        accept(pk.midi - 12, pk.f / 2, pk.m); continue;
      }
      // Muchos pianos dan graves cuyo 2.º o 3.er armónico suena más que el fundamental.
      const strong = !explained && pk.midi < 67 && rest > top * K.weak && Math.min(near(2), near(3)) > top * .04 && Math.max(near(2), near(3)) > top * .12;
      if (rest < top * (want ? .04 : .12) && !strong) continue;
      if (explained && rest < pk.m * (want ? .1 : K.rest)) continue;
      if (pk.midi <= 80 && ![2, 3, 4, 5].some(near)) continue;
      accept(pk.midi, pk.f, Math.max(pk.m, near(2) * K.h2, near(3) * K.h3));
    }
    function accept(midi, f, m) {
      found.push({ midi, db: 20 * Math.log10(m) });
      for (let h = 2; h <= 12; h++) {
        const k = Math.round(69 + 12 * Math.log2(f * h / 440));
        used.set(k, (used.get(k) || 0) + m * K.gain / h ** .7);
      }
    }
    // Sin partitura de referencia conviene perder alguna octava antes que inventar notas:
    // se descarta lo que cae justo en un armónico de otra nota más grave, y los graves muy débiles.
    const loud = Math.max(...found.map(n => n.db));
    return found.filter(n => expected.has(n.midi) || (
      !(n.midi < 46 && n.db < loud - K.low) &&
      !found.some(o => [12, 19, 24, 28, 31, 34, 36].includes(n.midi - o.midi) && n.db < o.db + K.margin)
    )).sort((a, b) => b.db - a.db).slice(0, 8);
  }

  // Convierte detecciones cuadro a cuadro en "nota pulsada / nota soltada".
  // Una nota solo cuenta como pulsada si su energía acaba de subir: así los armónicos
  // que asoman mientras otra nota se apaga no pasan, y las notas repetidas sí.
  function tracker(on, off) {
    const s = new Map(), past = [];
    return (found, now, db, hz, expected = new Set()) => {
      const lv = new Float32Array(109);
      for (let m = 24; m < 109; m++) {
        const c = 440 * 2 ** ((m - 69) / 12) * (m < 45 ? 2 : 1) / hz, w = Math.max(1, c * .02); let v = -120;
        for (let i = Math.round(c - w); i <= Math.round(c + w); i++) if (db[i] > v) v = db[i];
        lv[m] = v;
      }
      const rise = m => past.length ? lv[m] - Math.min(...past.slice(-4).map(p => p[m])) : 99;
      const seen = new Set();
      for (const { midi } of found) {
        seen.add(midi);
        const k = s.get(midi) || { seen: 0, gone: 0, active: false, last: -1e9, up: -1e9, peak: -120, min: 0 };
        k.seen++; k.gone = 0;
        const want = expected.has(midi);
        if (k.active) {                          // repetida: tuvo que bajar y volver a subir
          if (lv[midi] > k.peak && now - k.last < 200) k.peak = k.min = lv[midi];
          else if (lv[midi] < k.min) k.min = lv[midi];
          if (now - k.last > 130 && lv[midi] - k.min > (want ? K.reWant : K.re)) k.up = now;
        } else if (rise(midi) > (want ? K.want : K.on)) k.up = now;
        // En un acorde, una octava o quinta queda tapada por la nota grave: alcanza con que esté presente.
        const hidden = want && [12, 19, 24, 28].some(h => now - (s.get(midi - h)?.last ?? -1e9) < 250);
        if ((now - k.up < 100 || hidden) && k.seen >= 2) {
          if (k.active) off(midi);
          Object.assign(k, { active: true, last: now, up: -1e9, peak: lv[midi], min: lv[midi] }); on(midi);
        }
        s.set(midi, k);
      }
      for (const [midi, k] of s) if (!seen.has(midi)) { k.seen = 0; if (++k.gone >= 4) { if (k.active) off(midi); s.delete(midi); } }
      past.push(lv); if (past.length > 6) past.shift();
    };
  }

  let stream, src, timer;
  const mic = {
    active: false, level: 0, expected: () => new Set(),
    async start(on, off) {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotFoundError' });
      const ctx = Sound.init();
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0; src.connect(an);
      const db = new Float32Array(an.frequencyBinCount), step = tracker(on, off);
      mic.active = true;
      timer = setInterval(() => {
        an.getFloatFrequencyData(db);
        const want = mic.expected(), f = detect(db, ctx.sampleRate, an.fftSize, want);
        mic.level = f.length ? Math.min(1, Math.max(0, (f[0].db + 70) / 55)) : 0;
        step(f, performance.now(), db, ctx.sampleRate / an.fftSize, want);
      }, 30);
    },
    stop() {
      clearInterval(timer); src?.disconnect(); stream?.getTracks().forEach(t => t.stop());
      mic.active = false; mic.level = 0;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    },
  };

  const midi = {
    names: [],
    async start(on, off, changed) {
      if (!navigator.requestMIDIAccess) throw Object.assign(new Error(), { name: 'NotSupportedError' });
      const access = await navigator.requestMIDIAccess();
      const bind = () => {
        midi.names = [];
        for (const i of access.inputs.values()) {
          if (i.state !== 'connected') continue;
          midi.names.push(i.name || 'Teclado MIDI');
          i.onmidimessage = ({ data: [st, n, v] }) => {
            const c = st & 0xf0;
            if (c === 0x90 && v) on(n, v / 127); else if (c === 0x80 || c === 0x90) off(n);
          };
        }
        changed();
      };
      access.onstatechange = bind; bind();
    },
  };

  // Teclas físicas de la compu: fila del medio = blancas, fila de arriba = negras.
  const CODES = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon'];
  return { detect, tracker, mic, midi, CODES };
})();
