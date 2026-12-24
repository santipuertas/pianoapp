// Teoría y formatos: nombres de notas, ABC <-> notas, archivos MIDI.
window.Music = (() => {
  const LATIN = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
  const ENGLISH = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const isBlack = m => [1, 3, 6, 8, 10].includes(m % 12);
  const name = (m, style) => style === 'none' ? '' : (style === 'en' ? ENGLISH : LATIN)[m % 12];

  // ---- ABC: separar por voces para poder re-maquetar los compases ----
  function parseVoices(abc) {
    const header = [], voices = new Map(), defs = new Map();
    let inBody = false, cur = '1';
    const add = t => voices.set(cur, (voices.get(cur) || '') + ' ' + t);
    for (let line of abc.replace(/\r/g, '').split('\n')) {
      line = line.trim();
      if (!line) { if (inBody) break; continue; }
      if (line.startsWith('%%')) { if (!inBody) header.push(line); continue; }
      line = line.replace(/%.*$/, '').trim();
      if (!line) continue;
      const v = line.match(/^V:\s*(\S+)\s*(.*)$/);
      if (v) { cur = v[1]; if (v[2] || !defs.has(cur)) defs.set(cur, v[2] || defs.get(cur) || ''); continue; }
      if (!inBody) {
        if (/^[A-Za-z]:/.test(line)) header.push(line);
        if (/^K:/.test(line)) inBody = true;
        continue;
      }
      if (/^[wWs]:/.test(line)) continue;
      if (/^[KMLQ]:/.test(line)) { add(`[${line}]`); continue; }
      if (/^[A-Za-z]:/.test(line)) continue;
      const iv = line.match(/^\[V:\s*(\S+?)\s*\]\s*(.*)$/);
      if (iv) { cur = iv[1]; if (!defs.has(cur)) defs.set(cur, ''); line = iv[2]; }
      add(line.replace(/\\$/, ''));
    }
    if (!inBody || !voices.size) throw new Error('No encontré música en ese texto. Tiene que ser notación ABC, con una línea K: (tonalidad).');
    return { header, defs, voices };
  }
  const splitBars = t => {
    const out = []; let last = 0, m; const re = /::|:?\|+[\]:]?(?:\s*\[?\d)?/g;
    while ((m = re.exec(t))) { out.push(t.slice(last, re.lastIndex)); last = re.lastIndex; }
    if (t.slice(last).trim()) out.push(t.slice(last));
    return out.filter(b => b.trim());
  };
  // perLine = 0: todo en un renglón (la tira). Si no, tantos compases por renglón.
  function layout(abc, perLine, bare) {
    const { header, defs, voices } = parseVoices(abc);
    let h = header;
    if (bare) h = ['%%printtempo 0', ...header.filter(l => !/^[TCOARSNZBDFGH]:/.test(l))];
    if (!h.some(l => /^X:/.test(l))) h = ['X:1', ...h];
    const k = h.findIndex(l => /^K:/.test(l)), multi = voices.size > 1 || defs.size > 0;
    const vdefs = multi ? [...voices.keys()].map(id => `V:${id} ${defs.get(id) || ''}`) : [];
    const out = [...h.slice(0, k), ...vdefs, ...h.slice(k)];
    const bars = [...voices].map(([id, t]) => [id, splitBars(t)]);
    const n = Math.max(...bars.map(b => b[1].length)), step = perLine || n;
    for (let i = 0; i < n; i += step)
      for (const [id, b] of bars) {
        const line = b.slice(i, i + step).join(' ').trim();
        if (line) { if (multi) out.push(`V:${id}`); out.push(line); }
      }
    return { abc: out.join('\n'), bars: n };
  }

  // ---- Notas -> ABC. Tiempos en semicorcheas enteras: {midi, s, d, hand?} ----
  const SHARPS = 'FCGDAEB', FLATS = 'BEADGCF';
  const KEYS = { '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F', 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B' };
  function guessKey(notes) {
    let best = 0, score = -1;
    for (const f of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
      const tonic = ((f * 7) % 12 + 12) % 12, pcs = [0, 2, 4, 5, 7, 9, 11].map(x => (x + tonic) % 12);
      const s = notes.filter(n => pcs.includes(n.midi % 12)).length;
      if (s > score) { score = s; best = f; }
    }
    return best;
  }
  function handToAbc(notes, fifths, bar, beat, bars) {
    const table = fifths < 0 ? 'C _D D _E E F _G G _A A _B B' : 'C ^C D ^D E F ^F G ^G A ^A B';
    const spell = table.split(' ');
    const sig = {};
    [...(fifths < 0 ? FLATS : SHARPS)].slice(0, Math.abs(fifths)).forEach(l => sig[l] = fifths < 0 ? '_' : '^');
    let state = {}, pos = 0, out = '';
    const pitch = m => {
      const sp = spell[m % 12], letter = sp.slice(-1), acc = sp.length > 1 ? sp[0] : '=', o = Math.floor(m / 12) - 1;
      const id = letter + o, now = state[id] || sig[letter] || '=';
      const mark = acc === now ? '' : acc;
      state[id] = acc;
      return mark + (o >= 5 ? letter.toLowerCase() + "'".repeat(o - 5) : letter + ','.repeat(4 - o));
    };
    const emit = (ms, len) => {
      while (len > 0) {
        const p = pos % bar, room = Math.min(len, bar - p, p % beat ? beat - p % beat : bar);
        const d = [16, 12, 8, 6, 4, 3, 2, 1].find(x => x <= room);
        len -= d; pos += d;
        out += (ms ? (ms.length > 1 ? `[${ms.map(pitch).join('')}]` : pitch(ms[0])) : 'z') + (d > 1 ? d : '') + (ms && len ? '-' : '');
        if (pos % bar === 0) { out += pos >= bars * bar ? ' |]' : ' | '; state = {}; }
        else if (pos % beat === 0) out += ' ';
      }
    };
    const groups = new Map();
    for (const n of notes) { const g = groups.get(n.s) || { ms: new Set(), d: 0 }; g.ms.add(n.midi); g.d = Math.max(g.d, n.d); groups.set(n.s, g); }
    const starts = [...groups.keys()].sort((a, b) => a - b);
    starts.forEach((s, i) => {
      if (s > pos) emit(null, s - pos);
      const next = starts[i + 1] ?? Infinity, g = groups.get(s);
      let d = Math.max(1, Math.min(g.d, next - s));
      if (next - s - d > 0 && next - s - d < 2) d = next - s;   // tapa silencios mínimos: se lee mejor
      emit([...g.ms].sort((a, b) => a - b), d);
    });
    if (pos < bars * bar) emit(null, bars * bar - pos);
    return out;
  }
  function notesToAbc(notes, { title, by = '', bpm = 90, num = 4, den = 4 }) {
    const bar = num * 16 / den, beat = den === 8 && num % 3 === 0 ? 6 : 16 / den >= 1 ? 16 / den : 1;
    const end = Math.max(1, ...notes.map(n => n.s + Math.min(n.d, bar))), bars = Math.ceil(end / bar);
    const f = guessKey(notes), hand = h => notes.filter(n => (n.hand || (n.midi >= 60 ? 'R' : 'L')) === h);
    const clean = t => String(t).replace(/[\r\n%]/g, ' ').trim();
    return `X:1\nT:${clean(title)}\n${by ? `C:${clean(by)}\n` : ''}M:${num}/${den}\nL:1/16\nQ:1/4=${Math.round(bpm)}\n%%score {R L}\nV:R clef=treble\nV:L clef=bass\nK:${KEYS[f]}\nV:R\n${handToAbc(hand('R'), f, bar, beat, bars)}\nV:L\n${handToAbc(hand('L'), f, bar, beat, bars)}`;
  }

  // ---- Archivo .mid -> notas ----
  function parseMidi(buf) {
    const d = new DataView(buf); let p = 0;
    const str = n => { let s = ''; while (n--) s += String.fromCharCode(d.getUint8(p++)); return s; };
    const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = v << 7 | b & 127; } while (b & 128); return v; };
    if (str(4) !== 'MThd') throw new Error('Ese archivo no parece un MIDI.');
    const hl = d.getUint32(p); p += 4; const start = p; p += 2;
    const nt = d.getUint16(p); p += 2; const div = d.getUint16(p); p = start + hl;
    if (div & 0x8000) throw new Error('Ese MIDI usa un formato de tiempo (SMPTE) que no puedo leer.');
    let bpm = 0, sig = null; const tracks = [];
    for (let t = 0; t < nt && p < d.byteLength - 8; t++) {
      const id = str(4), len = d.getUint32(p); p += 4; const end = Math.min(p + len, d.byteLength);
      if (id !== 'MTrk') { p = end; continue; }
      let tick = 0, st = 0; const on = {}, notes = [];
      while (p < end) {
        tick += vlq(); let b = d.getUint8(p);
        if (b & 128) { p++; if (b < 0xf0) st = b; } else b = st;
        if (b === 0xff) {
          const type = d.getUint8(p++), l = vlq();
          if (type === 0x51 && !bpm) bpm = 6e7 / (d.getUint8(p) << 16 | d.getUint8(p + 1) << 8 | d.getUint8(p + 2));
          if (type === 0x58 && !sig) sig = [d.getUint8(p), 2 ** d.getUint8(p + 1)];
          p += l;
        } else if (b === 0xf0 || b === 0xf7) { const l = vlq(); p += l; }
        else {
          const hi = b & 0xf0, a = d.getUint8(p++), v = hi === 0xc0 || hi === 0xd0 ? 0 : d.getUint8(p++);
          if ((b & 15) === 9 || a > 108 || a < 21) continue;
          if (hi === 0x90 && v) (on[a] ||= []).push(tick);
          else if ((hi === 0x80 || hi === 0x90) && on[a]?.length) { const s = on[a].shift(); notes.push({ midi: a, a: s, b: tick }); }
        }
      }
      p = end;
      if (notes.length) tracks.push(notes);
    }
    if (!tracks.length) throw new Error('Ese MIDI no tiene notas de piano.');
    const avg = t => t.reduce((s, n) => s + n.midi, 0) / t.length;
    const ranked = [...tracks].sort((x, y) => avg(y) - avg(x));
    const q = t => Math.round(t / div * 4), all = [];
    tracks.forEach(t => t.forEach(n => all.push({
      midi: n.midi, s: q(n.a), d: Math.max(1, q(n.b) - q(n.a)),
      hand: tracks.length === 2 ? (t === ranked[0] ? 'R' : 'L') : undefined,
    })));
    const [num, den] = sig && [2, 4, 8].includes(sig[1]) ? sig : [4, 4];
    return { notes: all, bpm: bpm || 100, num, den };
  }

  return { isBlack, name, layout, notesToAbc, parseMidi };
})();
