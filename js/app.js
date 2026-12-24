{
  const $ = id => document.getElementById(id);
  const root = document.documentElement, body = document.body;
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('piano.' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('piano.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  };
  const COL = { R: '#ffd9a0', L: '#8fd6e8' };
  const opt = { names: 'la', metro: false, accomp: true, vol: 80, hands: 'R', speed: 70, bpm: 90, mode: 'wait', song: 'alegria', ...store.get('opt', {}) };
  const saveOpt = () => store.set('opt', opt);
  let mine = store.get('songs', []);
  const library = () => [...SONGS, ...mine];

  // Tiempos en "redondas" (1 = compás de 4/4), igual que abcjs.
  let song, pos = 0, playing = false, steps = [], si = 0, auto = 0, loop = null, lastBeat = null;
  let errors = 0, hits = 0, misses = 0, xs = [], scale = 1;
  const down = new Map();          // teclas apretadas: midi -> estado visual
  const flash = new Map();         // color breve de acierto o error
  const mine$ = n => opt.hands.includes(n.hand);
  const rate = () => song.wps * opt.speed / 100;

  // ---------- Cargar pieza ----------
  function parse(entry) {
    const lay = Music.layout(entry.abc, 0, true), holder = $('paper');
    const v = ABCJS.renderAbc(holder, lay.abc, { add_classes: true, staffwidth: Math.max(500, lay.bars * 170), paddingtop: 6, paddingbottom: 6, paddingleft: 10, paddingright: 200, clickListener: el => { const n = song?.notes.find(n => n.char === el.startChar); if (n) seek(n.start); } })[0];
    const au = v.setUpAudio({ chordsOff: true });
    const tracks = au.tracks.map(t => t.filter(e => e.cmd === 'note' && e.pitch >= 21 && e.pitch <= 108)).filter(t => t.length);
    if (!tracks.length) throw new Error('No encontré notas en esa pieza.');
    const avg = t => t.reduce((s, n) => s + n.pitch, 0) / t.length;
    const notes = tracks.flatMap((t, i) => t.map(e => ({
      midi: e.pitch, start: e.start, dur: Math.max(.02, e.duration), char: e.startChar, state: '',
      hand: tracks.length === 1 ? 'R' : tracks.length === 2 ? 'RL'[i] : avg(t) < 60 ? 'L' : 'R',
      els: v.getElementFromChar(e.startChar)?.abselem?.elemset || [],
    }))).sort((a, b) => a.start - b.start || a.midi - b.midi);
    return {
      ...entry, notes, bars: lay.bars, total: Math.max(...notes.map(n => n.start + n.dur)),
      bar: v.getBarLength() || 1, pickup: v.getPickupLength() || 0, beat: v.getBeatLength() || .25,
      wps: (v.getBpm() || 90) * (v.getBeatLength() || .25) / 60,
    };
  }
  function load(entry) {
    stop();
    song = parse(entry); opt.song = entry.id; saveOpt();
    if (!song.notes.some(mine$)) { opt.hands = 'R'; $('hands').value = 'R'; }
    $('title').textContent = entry.title; $('by').textContent = entry.by || '';
    $('loopA').max = $('loopB').max = song.bars;
    $('loop').checked = false; loop = null; $('loopBox').hidden = true;
    measure(); rebuild(); drawKeys();
  }
  // Posición x de cada momento de la tira, y escala para que entre a lo alto.
  function measure() {
    const svg = $('paper').querySelector('svg'); if (!svg) return;
    scale = Math.min(1.25, $('strip').clientHeight / (+svg.getAttribute('height') || 180));
    const left = svg.getBoundingClientRect().left, s = svg.getBoundingClientRect().width / +svg.getAttribute('width') || 1, map = new Map();
    for (const n of song?.notes || []) if (n.els[0]) {
      const r = n.els[0].getBoundingClientRect(), x = (r.left - left) / s + Math.min(6, r.width / s / 2);
      map.set(n.start, Math.min(map.get(n.start) ?? Infinity, x));
    }
    xs = [...map].sort((a, b) => a[0] - b[0]);
    if (xs.length) xs.push([song.total, +svg.getAttribute('width') - 200]);
  }
  function xAt(t) {
    if (!xs.length) return 0;
    if (t <= xs[0][0]) return xs[0][1] - (xs[0][0] - t) * 170 / song.bar;
    let i = xs.findIndex(p => p[0] > t); if (i < 0) return xs.at(-1)[1];
    const [a, x] = xs[i - 1], [b, y] = xs[i]; return x + (y - x) * (t - a) / (b - a);
  }
  const barStart = n => n <= 1 ? 0 : (song.pickup || song.bar) + (n - 2) * song.bar;
  const from = () => loop ? barStart(loop[0]) : 0;
  const to = () => loop ? Math.min(song.total, barStart(loop[1] + 1)) : song.total;

  function rebuild(at = from()) {
    Sound.silence(); pos = at; errors = hits = misses = 0; lastBeat = null;
    const groups = new Map();
    for (const n of song.notes) {
      n.state = ''; n.els.forEach(e => e.classList.remove('hit', 'miss'));
      if (mine$(n) && n.start >= at - 1e-6 && n.start < to() - 1e-6) { const g = groups.get(n.start) || { t: n.start, notes: [] }; g.notes.push(n); groups.set(n.start, g); }
    }
    steps = [...groups.values()].map(g => ({ ...g, left: new Set(g.notes.map(n => n.midi)) })); si = 0;
    auto = song.notes.findIndex(n => n.start >= at - 1e-6); if (auto < 0) auto = song.notes.length;
    paintKeys();
  }
  const seek = t => { const was = playing; stop(); rebuild(Math.max(from(), Math.min(t, to()))); if (was) start(false); };
  function mark(n, st) { n.state = st; n.els.forEach(e => e.classList.add(st)); }

  // ---------- Reproducción ----------
  function start(lead = true) {
    if (opt.mode === 'free') return;
    Sound.init(); say('');
    if (pos >= to() - 1e-6 || (opt.mode === 'wait' && si >= steps.length)) rebuild();
    if (lead && opt.mode !== 'wait' && pos <= from() + 1e-6) { pos = from() - (opt.mode === 'tempo' ? song.bar : song.beat); lastBeat = null; }
    playing = true; icon(); paintKeys();
  }
  function stop() { playing = false; Sound.silence(); icon(); }
  function icon() {
    $('playIcon').setAttribute('d', playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4.5v15l12-7.5z');
    $('play').setAttribute('aria-label', playing ? 'Pausar' : 'Empezar');
  }
  function finish() {
    if (loop) { rebuild(); start(opt.mode !== 'listen'); return; }
    stop();
    if (opt.mode === 'wait') say(errors ? `¡Terminaste! Te equivocaste ${errors} ${errors === 1 ? 'vez' : 'veces'}.` : '¡Terminaste sin ningún error!');
    else if (opt.mode === 'tempo') say(`Tocaste ${hits} de ${hits + misses} notas a tiempo (${Math.round(100 * hits / Math.max(1, hits + misses))} %).`);
  }
  let sayT; const say = (t, ms) => { $('msg').textContent = t; clearTimeout(sayT); if (ms) sayT = setTimeout(() => $('msg').textContent = '', ms); };

  const quiet = () => Input.mic.active;      // con micrófono la app calla, para no oírse a sí misma
  function advance(dt) {
    const wait = opt.mode === 'wait', end = to(); let v = rate();
    let next;
    if (wait) {
      const cap = steps[si]?.t ?? end, done = steps[si - 1]?.t ?? -9;
      if (pos < done) v *= 4;
      next = Math.min(pos + dt * v, cap);
    } else next = pos + dt * v;
    // Lo que toca la app
    while (auto < song.notes.length && song.notes[auto].start < Math.min(next, end) - 1e-9) {
      const n = song.notes[auto++];
      if (n.start < from() - 1e-6) continue;
      if (!quiet() && (opt.mode === 'listen' || (!mine$(n) && opt.accomp))) Sound.ping(n.midi, n.dur / rate(), opt.mode === 'listen' ? .7 : .4);
      if (opt.mode === 'listen') glow(n);
    }
    // Pulso
    const beat = Math.floor((next - song.pickup) / song.beat + 1e-6);
    if (beat !== lastBeat) {
      const lead = next < from() + 1e-6 && opt.mode === 'tempo';
      if (lastBeat !== null || lead) if ((opt.metro || lead) && !quiet() && (next > pos)) Sound.click(((beat * song.beat) % song.bar + song.bar) % song.bar < 1e-6);
      lastBeat = beat;
    }
    pos = next;
    if (opt.mode === 'tempo') {
      const w = win();
      for (let i = si; i < steps.length && steps[i].t < pos - w; i++) {
        for (const n of steps[i].notes) if (!n.state) { mark(n, 'miss'); misses++; }
        si = i + 1;
      }
    }
    if (pos >= end - 1e-9 && (!wait || si >= steps.length)) finish();
  }
  const win = () => (quiet() ? .3 : .2) * rate();
  const glows = new Map();
  function glow(n) { glows.set(n.midi, { hand: n.hand, until: performance.now() + Math.max(90, n.dur / rate() * 900) }); }

  // ---------- Notas que toca la persona ----------
  function noteOn(midi, vel = .75, source = 'touch') {
    if (down.has(midi) && source !== 'mic') return;
    let state = 'on';
    if (opt.mode === 'free') free.on(midi);
    else if (opt.mode === 'wait' && (playing || si < steps.length)) {
      if (!playing && pos >= from() && steps[si]?.left.has(midi)) start(false);   // tocar la nota correcta también arranca
      const st = steps[si];
      if (playing && st) {
        if (st.left.has(midi)) {
          state = 'ok'; st.left.delete(midi); hits++;
          st.notes.filter(n => n.midi === midi).forEach(n => mark(n, 'hit'));
          if (!st.left.size) si++;
        } else if (st.notes.some(n => n.midi === midi)) state = 'ok';
        else if (source !== 'mic') { state = 'bad'; errors++; }
      }
    } else if (opt.mode === 'tempo' && playing) {
      const w = win(), late = source === 'mic' ? .12 * rate() : 0;
      const st = steps.slice(si).find(s => Math.abs(s.t - (pos - late)) <= w && s.notes.some(n => n.midi === midi && !n.state));
      if (st) { state = 'ok'; st.notes.filter(n => n.midi === midi).forEach(n => { mark(n, 'hit'); hits++; }); }
      else if (source !== 'mic') state = 'bad';
    }
    down.set(midi, state); flash.set(midi, { state, until: performance.now() + 260 });
    if (source !== 'mic' && !quiet()) Sound.on(midi, midi, vel);
    paintKeys();
  }
  function noteOff(midi) {
    if (!down.delete(midi)) return;
    Sound.off(midi); if (opt.mode === 'free') free.off(midi); paintKeys();
  }

  // ---------- Modo libre: escribe la partitura de lo que se toca ----------
  const free = {
    notes: [], t0: 0, shift: 0, timer: 0, abc: '',
    now() { return performance.now() - this.shift; },
    on(midi) {
      const barMs = 4 * 60000 / opt.bpm, real = performance.now();
      if (!this.notes.length) { this.t0 = real; this.shift = 0; }
      else if (!this.notes.some(n => !n.b)) {           // pausas largas: se recortan al próximo compás
        const last = Math.max(...this.notes.map(n => n.b)), t = this.now();
        if (t - last > barMs) this.shift += Math.floor((t - last) / barMs) * barMs;
      }
      const a = this.now(); this.notes.push({ midi, a, b: 0, ra: real, rb: 0 }); this.later();
    },
    off(midi) { const n = this.notes.findLast(n => n.midi === midi && !n.b); if (n) { n.b = this.now(); n.rb = performance.now(); this.later(); } },
    later() { clearTimeout(this.timer); this.timer = setTimeout(() => this.render(), 250); },
    quantized() {
      const u = 60000 / opt.bpm / 4, now = this.now(), q = t => Math.round((t - this.t0) / u);
      return this.notes.map(n => { const s = q(n.a); return { midi: n.midi, s, d: Math.max(1, q(n.b || now) - s) }; });
    },
    render() {
      if (opt.mode !== 'free') return;
      $('hint').textContent = this.notes.length ? '' : 'Tocá lo que quieras: la partitura se escribe sola acá.';
      if (!this.notes.length) { $('paper').replaceChildren(); this.abc = ''; return; }
      this.abc = Music.notesToAbc(this.quantized(), { title: 'Mi pieza', bpm: opt.bpm });
      const lay = Music.layout(this.abc, 0, true);
      ABCJS.renderAbc('paper', lay.abc, { staffwidth: Math.max(320, lay.bars * 210), paddingtop: 6, paddingbottom: 6, paddingleft: 10, paddingright: 30 });
      const svg = $('paper').querySelector('svg'); scale = Math.min(1.25, $('strip').clientHeight / +svg.getAttribute('height'));
      $('paper').style.transform = `translateX(${Math.min(0, $('strip').clientWidth - svg.getAttribute('width') * scale)}px) scale(${scale})`;
    },
    clear() { this.notes = []; this.render(); },
  };

  // ---------- Teclado ----------
  let geo = { lo: 60, hi: 84, w: 40, x: new Map() }, octave = 0; const keyEls = new Map();
  const isB = Music.isBlack;
  function drawKeys() {
    const W = $('keys').clientWidth; let lo = 60, hi = 76;
    if (opt.mode !== 'free' && song) {
      const ns = song.notes.filter(n => opt.mode === 'listen' || mine$(n)).map(n => n.midi);
      lo = Math.min(...ns); hi = Math.max(...ns);
    } else { lo += octave * 12; hi += octave * 12; }
    while (isB(lo)) lo--; while (isB(hi)) hi++;
    const count = () => { let c = 0; for (let m = lo; m <= hi; m++) if (!isB(m)) c++; return c; };
    const want = Math.max(8, Math.min(52, Math.floor(W / 44)));
    for (let turn = 0; count() < want && (lo > 21 || hi < 108); turn++) {
      if ((turn % 2 && lo > 21) || hi >= 108) do lo--; while (isB(lo)); else do hi++; while (isB(hi));
    }
    const w = W / count(), x = new Map(), html = []; let i = 0;
    for (let m = lo; m <= hi; m++) {
      const b = isB(m), left = b ? i * w - w * .3 : i * w, kw = b ? w * .6 : w; if (!b) i++;
      x.set(m, { left, w: kw, b });
      const label = b || w < 24 ? '' : Music.name(m, opt.names);
      html.push(`<div class="k ${b ? 'b' : 'w'}" data-m="${m}" style="left:${left}px;width:${kw}px">${label}</div>`);
    }
    geo = { lo, hi, w, x }; $('keys').innerHTML = html.join(''); keyEls.clear();
    for (const e of $('keys').children) keyEls.set(+e.dataset.m, e);
    paintKeys();
  }
  function paintKeys() {
    const now = performance.now(), want = opt.mode === 'wait' && steps[si] ? steps[si] : null;
    for (const [m, e] of keyEls) {
      let c = '', hand = '';
      const n = want?.left.has(m) && want.notes.find(n => n.midi === m);
      if (n) { c = 'next'; hand = n.hand; }
      const g = glows.get(m); if (g) { if (g.until < now) glows.delete(m); else { c = 'on'; hand = g.hand; } }
      if (down.has(m)) c = down.get(m); else { const f = flash.get(m); if (f && f.until > now) c = f.state; else flash.delete(m); }
      const cls = `k ${geo.x.get(m).b ? 'b' : 'w'} ${c}`.trim();
      if (e.className !== cls) e.className = cls;
      e.style.setProperty('--c', COL[hand] || COL.R);
    }
  }
  const touches = new Map();
  function keyAt(ev) {
    const r = $('keys').getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    if (y < 0 || y > r.height) return null;
    let white = null;
    for (const [m, k] of geo.x) if (x >= k.left && x < k.left + k.w) { if (k.b) { if (y < r.height * .61) return m; } else white = m; }
    return white;
  }
  const lift = ev => { const m = touches.get(ev.pointerId); touches.delete(ev.pointerId); if (m != null && ![...touches.values()].includes(m)) noteOff(m); };
  $('keys').addEventListener('pointerdown', ev => { ev.preventDefault(); $('keys').setPointerCapture(ev.pointerId); const m = keyAt(ev); if (m != null) { touches.set(ev.pointerId, m); noteOn(m); } });
  $('keys').addEventListener('pointermove', ev => { if (!touches.has(ev.pointerId)) return; const m = keyAt(ev); if (m !== touches.get(ev.pointerId)) { lift(ev); touches.set(ev.pointerId, m); if (m != null) noteOn(m); } });
  for (const t of ['pointerup', 'pointercancel']) $('keys').addEventListener(t, lift);

  const pressed = new Map();
  const typing = e => e.target.closest?.('dialog,textarea,select,input[type=number]') || e.metaKey || e.ctrlKey || e.altKey;
  addEventListener('keydown', e => {
    if (typing(e) || e.repeat) return;
    if (e.code === 'Space') { if (e.target.closest?.('button')) e.target.blur(); e.preventDefault(); $('play').click(); return; }
    if (e.code === 'KeyZ' || e.code === 'KeyX') { octave = Math.max(-3, Math.min(3, octave + (e.code === 'KeyX' ? 1 : -1))); if (opt.mode === 'free') drawKeys(); return; }
    const i = Input.CODES.indexOf(e.code); if (i < 0) return;
    const m = 60 + octave * 12 + i; pressed.set(e.code, m); noteOn(m);
  });
  addEventListener('keyup', e => { if (pressed.has(e.code)) { noteOff(pressed.get(e.code)); pressed.delete(e.code); } });
  addEventListener('blur', () => { for (const m of [...down.keys()]) noteOff(m); pressed.clear(); touches.clear(); });

  // ---------- Notas que caen ----------
  const cv = $('fall'), cx = cv.getContext('2d'); let W = 0, H = 0;
  function size() {
    const d = Math.min(3, devicePixelRatio || 1); W = $('lane').clientWidth; H = $('lane').clientHeight;
    cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0);
  }
  function box(x, y, w, h, color, label, alpha = 1) {
    const r = Math.min(6, w / 2, h / 2); cx.globalAlpha = alpha; cx.fillStyle = color;
    cx.beginPath(); cx.roundRect(x, y, w, h, r); cx.fill();
    if (label && w > 20 && h > 15) { cx.fillStyle = '#17120f'; cx.font = `600 ${Math.min(14, w * .42)}px "Instrument Sans",sans-serif`; cx.textAlign = 'center'; cx.fillText(label, x + w / 2, y + h - 5); }
    cx.globalAlpha = 1;
  }
  function draw() {
    cx.clearRect(0, 0, W, H);
    cx.fillStyle = '#ffffff12';                      // guías de las teclas negras
    for (const k of geo.x.values()) if (k.b) cx.fillRect(k.left, 0, k.w, H);
    if (opt.mode === 'free') {
      const now = performance.now(), px = H / 3500;
      for (const n of free.notes) {
        const k = geo.x.get(n.midi), y0 = H - (now - n.ra) * px, y1 = n.rb ? H - (now - n.rb) * px : H;
        if (k && y1 > 0) box(k.left + 1.5, y0, k.w - 3, Math.max(4, y1 - y0 - 2), n.midi >= 60 ? COL.R : COL.L, '');
      }
      return;
    }
    if (!song) return;
    const px = H / (3.2 * song.wps * Math.max(.6, opt.speed / 100)), top = pos + H / px;
    cx.fillStyle = '#ffffff2e';
    for (let b = song.pickup || 0; b <= song.total + 1e-6; b += song.bar) if (b > pos && b < top) cx.fillRect(0, H - (b - pos) * px, W, 1);
    for (const n of song.notes) {
      if (n.start > top) break;
      if (n.start + n.dur < pos) continue;
      if (loop && (n.start < from() - 1e-6 || n.start >= to() - 1e-6)) continue;
      const k = geo.x.get(n.midi), own = opt.mode === 'listen' || mine$(n); if (!k) continue;
      const h = Math.max(8, n.dur * px - 3), y = H - (n.start - pos) * px - h;
      box(k.left + 1.5, y, k.w - 3, h, n.state === 'hit' ? '#7fe0a0' : n.state === 'miss' ? '#ff8b7a' : COL[n.hand], Music.name(n.midi, opt.names), own ? 1 : .32);
    }
  }

  let last = performance.now(), seeking = false;
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (playing) advance(dt);
    if (flash.size || glows.size || playing) paintKeys();
    draw();
    if (opt.mode !== 'free' && song) {
      $('paper').style.transform = `translateX(${$('strip').clientWidth * .26 - xAt(pos) * scale}px) scale(${scale})`;
      if (!seeking) $('seek').value = 1000 * Math.max(0, pos) / song.total;
    }
    if (Input.mic.active) $('level').style.transform = `scale(${.7 + Input.mic.level})`;
    requestAnimationFrame(frame);
  }

  // ---------- Controles ----------
  function setMode(m) {
    stop(); say(''); opt.mode = m; saveOpt(); glows.clear(); flash.clear();
    body.classList.toggle('is-free', m === 'free');
    for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === m);
    $('head').hidden = m === 'free';
    if (m === 'free') { $('title').textContent = 'Modo libre'; $('by').textContent = 'Lo que toques se escribe en la partitura'; song = null; steps = []; size(); free.render(); drawKeys(); }
    else {
      $('hint').textContent = '';
      if (!song) load(library().find(s => s.id === opt.song) || SONGS[2]); else { rebuild(); drawKeys(); }
      size(); if (m === 'wait') say('Tocá la tecla iluminada para empezar', 5000);
    }
  }
  $('modes').addEventListener('click', e => { const m = e.target.dataset.mode; if (m) setMode(m); });
  $('play').onclick = () => playing ? stop() : start();
  $('restart').onclick = () => { stop(); say(''); rebuild(); };
  $('hands').onchange = e => { opt.hands = e.target.value; saveOpt(); if (!song.notes.some(mine$)) { opt.hands = 'R'; e.target.value = 'R'; say('Esta pieza es para una sola mano', 3000); } stop(); rebuild(); drawKeys(); };
  $('speed').oninput = e => { opt.speed = +e.target.value; $('speedOut').textContent = opt.speed + ' %'; saveOpt(); };
  $('bpm').oninput = e => { opt.bpm = +e.target.value; $('bpmOut').textContent = opt.bpm + ' bpm'; saveOpt(); if (free.notes.length) free.later(); };
  $('seek').addEventListener('input', e => { if (!song) return; seeking = true; stop(); const t = e.target.value / 1000 * song.total; const n = song.notes.findLast(n => n.start <= t + 1e-6); rebuild(Math.max(from(), Math.min(n?.start ?? 0, to()))); });
  $('seek').addEventListener('change', () => seeking = false);
  $('clear').onclick = () => { free.clear(); say(''); };
  $('save').onclick = () => {
    if (!free.notes.length) return say('Primero tocá algo', 2500);
    const now = new Date(), title = `Mi pieza, ${now.toLocaleDateString('es', { day: 'numeric', month: 'short' })} ${now.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`;
    const e = add(Music.notesToAbc(free.quantized(), { title, bpm: opt.bpm }), title, 'Tocada por vos');
    free.clear(); setMode('listen'); load(e); drawKeys();
  };

  // Biblioteca
  function add(abc, title, by) {
    const e = { id: 'm' + Date.now(), title, by, abc, own: true };
    const before = song; try { parse(e); } finally { if (before) { const b = library().find(s => s.id === before.id); if (b) { song = parse(b); measure(); rebuild(); } } else $('paper').replaceChildren(); }
    mine.push(e); if (!store.set('songs', mine)) say('No se pudo guardar en este dispositivo: la pieza se pierde al cerrar', 5000);
    return e;
  }
  const LV = ['', 'Fácil', 'Media', 'Difícil'];
  function list() {
    $('songs').replaceChildren(...library().map(s => {
      const li = document.createElement('li'), b = document.createElement('button'), t = document.createElement('span'), n = document.createElement('b'), by = document.createElement('small'), lv = document.createElement('span');
      b.className = 'pick'; b.setAttribute('aria-current', s.id === opt.song); n.textContent = s.title; by.textContent = s.by || ''; t.append(n, by); lv.className = 'lv'; lv.textContent = LV[s.level] || ''; b.append(t, lv);
      b.onclick = () => { $('lib').close(); if (opt.mode === 'free') { opt.song = s.id; setMode('wait'); } else load(s); };
      li.append(b);
      if (s.own) { const x = document.createElement('button'); x.className = 'icon'; x.setAttribute('aria-label', 'Borrar ' + s.title); x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>'; x.onclick = () => { if (x.dataset.sure) { mine = mine.filter(q => q !== s); store.set('songs', mine); if (opt.song === s.id) { if (song) load(SONGS[2]); else opt.song = SONGS[2].id; } list(); } else { x.dataset.sure = 1; x.style.color = 'var(--bad)'; x.setAttribute('aria-label', 'Tocá otra vez para borrar'); } }; li.append(x); }
      return li;
    }));
  }
  const open = (btn, dlg, prep) => $(btn).onclick = () => { stop(); prep?.(); $(dlg).showModal(); };
  open('openLib', 'lib', () => { $('libErr').textContent = ''; list(); });
  open('openInput', 'inp'); open('openSet', 'set');
  for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });
  function take(fn) {
    $('libErr').textContent = '';
    try { const e = fn(); $('lib').close(); if (opt.mode === 'free') { opt.song = e.id; setMode('wait'); } else load(e); }
    catch (err) { $('libErr').textContent = err.message && /[áéíóú]|MIDI|notas/.test(err.message) ? err.message : 'No pude leer esa pieza. Revisá que sea MIDI o ABC válido.'; }
  }
  const fromAbc = t => { if (!/^X:/m.test(t)) t = 'X:1\n' + t; return add(t, t.match(/^T:\s*(.+)$/m)?.[1] || 'Sin título', t.match(/^C:\s*(.+)$/m)?.[1] || ''); };
  $('addAbc').onclick = () => take(() => { const e = fromAbc($('abc').value.trim()); $('abc').value = ''; return e; });
  $('file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const buf = await f.arrayBuffer(), title = f.name.replace(/\.\w+$/, '');
    take(() => {
      if (!/\.midi?$/i.test(f.name)) return fromAbc(new TextDecoder().decode(buf));
      const m = Music.parseMidi(buf), limit = 120 * m.num * 16 / m.den;    // hasta 120 compases
      return add(Music.notesToAbc(m.notes.filter(n => n.s < limit), { ...m, title }), title, 'Archivo MIDI');
    });
  };

  // Conexiones
  const label = () => {
    const on = Input.mic.active || Input.midi.names.length;
    body.classList.toggle('live', !!on);
    $('inputLabel').textContent = Input.mic.active ? 'Escuchando' : Input.midi.names.length ? 'MIDI conectado' : 'Conectar';
    $('micBtn').textContent = Input.mic.active ? 'Apagar micrófono' : 'Usar micrófono';
  };
  Input.mic.expected = () => new Set(opt.mode === 'wait' ? steps[si]?.left : opt.mode === 'tempo' ? steps.slice(si, si + 2).flatMap(s => s.notes.map(n => n.midi)) : []);
  $('micBtn').onclick = async () => {
    $('micErr').textContent = '';
    if (Input.mic.active) { Input.mic.stop(); for (const m of [...down.keys()]) noteOff(m); return label(); }
    try { await Input.mic.start(m => noteOn(m, .7, 'mic'), noteOff); Sound.silence(); $('inp').close(); say('Escuchando tu piano', 3000); }
    catch (e) { $('micErr').textContent = e.name === 'NotFoundError' ? 'No encontré un micrófono en este dispositivo.' : 'No hay permiso para el micrófono. La app de Claude en el celular no lo permite: abrí este enlace en el navegador y aceptá el permiso.'; }
    label();
  };
  $('midiBtn').onclick = async () => {
    $('midiErr').textContent = '';
    try {
      await Input.midi.start((m, v) => noteOn(m, v, 'midi'), noteOff, label);
      if (Input.midi.names.length) { $('inp').close(); say('Conectado: ' + Input.midi.names.join(', '), 3000); }
      else $('midiErr').textContent = 'No veo ningún teclado. Conectalo y prendelo: aparece solo.';
    } catch (e) { $('midiErr').textContent = e.name === 'NotSupportedError' ? 'Este navegador no admite MIDI. Probá con Chrome o Edge.' : 'El navegador no dio permiso para MIDI en esta página.'; }
  };

  // Ajustes
  for (const [id, k] of [['names', 'names'], ['metro', 'metro'], ['accomp', 'accomp'], ['vol', 'vol']]) {
    const e = $(id), c = e.type === 'checkbox'; c ? e.checked = opt[k] : e.value = opt[k];
    e.oninput = () => { opt[k] = c ? e.checked : k === 'vol' ? +e.value : e.value; saveOpt(); if (k === 'names') drawKeys(); if (k === 'vol') Sound.volume = opt.vol / 100; };
  }
  function setLoop() {
    const on = $('loop').checked; $('loopBox').hidden = !on; if (!song) return;
    if (on) {
      if (!$('loopA').value || !loop) { $('loopA').value = 1; $('loopB').value = Math.min(4, song.bars); }
      const a = Math.max(1, Math.min(song.bars, Math.round(+$('loopA').value) || 1)); loop = [a, Math.max(a, Math.min(song.bars, Math.round(+$('loopB').value) || a))];
    } else loop = null;
    rebuild();
  }
  for (const id of ['loop', 'loopA', 'loopB']) $(id).onchange = setLoop;

  // Partitura completa
  const current = () => opt.mode === 'free' ? free.abc : song.abc;
  $('openScore').onclick = () => {
    stop(); $('full').showModal(); const w = $('sheet').clientWidth;
    ABCJS.renderAbc('sheet', Music.layout(current(), w < 520 ? 2 : 4, false).abc, { responsive: 'resize', staffwidth: w < 520 ? 400 : 800, paddingleft: 0, paddingright: 0 });
  };
  $('copyAbc').onclick = async e => { let ok = true; try { await navigator.clipboard.writeText(current()); } catch { ok = false; } e.target.textContent = ok ? 'Copiado' : 'No se pudo copiar'; setTimeout(() => e.target.textContent = 'Copiar ABC', 1800); };
  $('print').hidden = !!window.claude; $('print').onclick = () => print();

  // ---------- Inicio ----------
  Sound.volume = opt.vol / 100;
  $('hands').value = opt.hands; $('speed').value = opt.speed; $('speedOut').textContent = opt.speed + ' %'; $('bpm').value = opt.bpm; $('bpmOut').textContent = opt.bpm + ' bpm';
  const fit = new ResizeObserver(() => { size(); drawKeys(); if (song) scale = Math.min(1.25, $('strip').clientHeight / (+$('paper').querySelector('svg')?.getAttribute('height') || 180)); });
  fit.observe($('lane')); fit.observe($('strip'));
  setMode(opt.mode);
  requestAnimationFrame(frame);
  // Para pruebas automáticas y para mirar el estado desde la consola.
  window.PianoDebug = { get s() { return { pos, si, steps: steps.length, playing, hits, misses, errors, mode: opt.mode, t: steps[si]?.t, want: steps[si] && [...steps[si].left] }; }, free, noteOn, noteOff };
}
