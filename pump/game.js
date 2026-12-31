(() => {
const $ = id => document.getElementById(id), F = window.Festival, now = () => performance.now() / 1000;
const mk = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('pump-' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('pump-' + k, JSON.stringify(v)); } catch {} } };
const links = document.querySelectorAll('.link'); let screen = 'home', toastT; const SCREENS = ['home', 'select', 'game', 'result', 'admin', 'edit'];
function show(s) { screen = s; for (const x of SCREENS) $(x).hidden = x !== s; document.activeElement?.blur(); }
function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 4000); }

// ---- 소리 ----
const ctx = new AudioContext({ latencyHint: 'interactive' }); let drift = null, lag = 0;
const wake = () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); };
for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake, true);
// 소리 시계는 띄엄띄엄 움직여서, 부드러운 컴퓨터 시계에 천천히 맞춘다
function clock(t = now()) { const d = ctx.currentTime - now(); drift = drift === null || Math.abs(d - drift) > .05 ? d : drift + (d - drift) * .04; return t + drift; }
class Player {
  constructor(buf, from = 0, rate = 1, lead = .1, to = buf.duration, fade = 0) {
    Object.assign(this, { from, rate, to }); lag = ctx.outputLatency || ctx.baseLatency || 0; drift = null; this.t0 = ctx.currentTime + lead;
    const s = this.src = ctx.createBufferSource(), g = this.gain = ctx.createGain(); s.buffer = buf; s.playbackRate.value = rate; s.connect(g).connect(ctx.destination);
    if (fade) { const end = this.t0 + (to - from) / rate; g.gain.setValueAtTime(1, end - fade); g.gain.linearRampToValueAtTime(0, end); }
    s.start(this.t0, from, to - from);
  }
  pos(t) { return this.from + (clock(t) - lag - this.t0) * this.rate; }  // 지금 귀에 들리는 위치
  when(p) { return this.t0 + (p - this.from) / this.rate; }
  stop() { try { this.src.stop(); } catch {} }
}
function tick(at, f = 1500) { const o = ctx.createOscillator(), g = ctx.createGain(); at = Math.max(at, ctx.currentTime); o.frequency.value = f; g.gain.setValueAtTime(.35, at); g.gain.exponentialRampToValueAtTime(.001, at + .05); o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + .06); }

// ---- 버튼: 우노 신호와 키보드가 모두 press(번호 0~9)로 들어온다 ----
const PAD = { KeyQ: 0, KeyE: 1, KeyS: 2, KeyZ: 3, KeyC: 4 }, PC = { KeyA: 3, KeyS: 0, KeyD: 2, KeyF: 1, KeyG: 4 }, NUM = { Numpad7: 0, Numpad9: 1, Numpad5: 2, Numpad1: 3, Numpad3: 4 };
// 진짜 버튼과 같은 색: 위 두 개 빨강, 가운데 파랑, 아래 두 개 노랑. INK는 그 위에 쓰는 글자 색
const COLOR = ['#e5383b', '#e5383b', '#2a8cf0', '#ffc21a', '#ffc21a'], INK = ['#fff', '#fff', '#fff', '#121315', '#121315'], held = new Set();
const lamps = [], spots = []; for (const [id, list] of [['pads', lamps], ['mpads', spots]]) { const box = mk('div', { className: 'pad' }); [[0, 0], [90, 0], [45, 45], [0, 90], [90, 90]].forEach(([x, y], i) => { const b = mk('i'); b.style.cssText = `left:${x}px;top:${y}px;background:${COLOR[i]};color:${INK[i]}`; box.append(b); list.push(b); }); $(id).append(box); }
// 버튼 자리: 우노가 보낸 번호 r은 pads[r]번 자리의 버튼이다. 항상 10개가 하나씩 짝을 이룬다
const okPads = a => Array.isArray(a) && a.length === 10 && [...a].sort((x, y) => x - y).every((v, i) => v === i), PLAIN = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
let pads = ls.get('pads', PLAIN), want = null; if (!okPads(pads)) pads = [...PLAIN];
const spotName = i => ['왼쪽 위 빨강', '오른쪽 위 빨강', '가운데 파랑', '왼쪽 아래 노랑', '오른쪽 아래 노랑'][i];
function setPads(a) { for (const i of [...held]) press(i, false); pads = [...a]; ls.set('pads', pads); }
function ask5(list, one) { if (!list.length) { want = null; $('mapm').textContent = one ? '자리를 정했어요. 버튼을 눌러서 맞는지 확인해보세요.' : '다 정했어요. 버튼을 눌러서 맞는지 확인해보세요.'; } else { want = { list, one, used: want?.used || new Set() }; $('mapm').textContent = `${spotName(list[0])} 자리로 쓸 버튼을 누르세요.`; } spots.forEach((e, i) => e.classList.toggle('sel', want?.list[0] === i)); }
function stopMap() { if (!want) return; want = null; $('mapm').textContent = ''; for (const e of spots) e.classList.remove('sel'); }
function askMap(list, one) { if (!port) { stopMap(); $('mapm').textContent = '먼저 우노를 꽂고 "버튼 연결하기"를 눌러주세요.'; return; } want = null; ask5(list, one); }
function serial(r, down, t) {
  if (!want || !down) return press(pads[r], down, t);
  if (want.used.has(r)) { $('mapm').textContent = `방금 정한 버튼이에요. ${spotName(want.list[0])} 자리로 쓸 다른 버튼을 누르세요.`; return; }
  const a = [...pads], to = want.list[0], from = a[r]; a[a.indexOf(to)] = from; a[r] = to; setPads(a); want.used.add(r); ask5(want.list.slice(1), want.one); press(to, true, t); // 원래 그 자리였던 버튼과 맞바꾼다
}
spots.forEach((e, i) => { e.textContent = ['↖', '↗', '●', '↙', '↘'][i % 5]; e.setAttribute('role', 'button'); e.tabIndex = 0; e.setAttribute('aria-label', spotName(i) + ' 자리 정하기'); e.onclick = () => askMap([i], true); e.onkeydown = v => { if (v.key === 'Enter') e.onclick(); }; });
$('map5').onclick = () => askMap([0, 1, 2, 3, 4]); $('map0').onclick = () => { stopMap(); setPads(PLAIN); $('mapm').textContent = '처음 순서로 되돌렸어요.'; };
function press(i, down, t = now()) {
  for (const l of [lamps, spots, caps]) l[i]?.classList.toggle('hit', down); if (down === held.has(i)) return; down ? held.add(i) : held.delete(i); if (!down) return;
  if (cal) return cal(t);
  if ($('pw').open) return;
  if (three && i > 2 && screen !== 'edit') return; // 고장 난 버튼이 혼자 눌려도 무시한다
  if (screen === 'game') hit(i, t); else if (screen === 'select') menuKey(three && i < 2 ? i + 3 : i % 5); else if (screen === 'result') resultKey(three && i === 0 ? 3 : i % 5); else if (screen === 'edit') recHit(i % 5, t);
}
const typing = e => $('pw').open || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && !['range', 'checkbox'].includes(e.target.type);
// PC 모드: 화면의 다섯 칸을 왼쪽부터 A S D F G로 누른다. 글자가 아니라 자판 자리로 읽어서 한글 상태에서도 된다
let pc = ls.get('pc', false) === true; const PCKEYS = 'ASDFG', caps = [];
$('kbd').append(mk('div', {}, ...[...PCKEYS].map((k, i) => { const l = [3, 0, 2, 1, 4][i], e = caps[l] = mk('kbd', { textContent: k }); e.style.cssText = `background:${COLOR[l]};color:${INK[l]}`; return e; })));
// 버튼 3개 모드: 아래 노랑 두 개(3, 4)를 안 쓴다. 저장된 곡은 그대로 두고 게임을 시작할 때만 화살표를 옮긴다
let three = ls.get('three', false) === true;
function setThree(v) { for (const i of [...held]) press(i, false); three = v; ls.set('three', v); $('three').setAttribute('aria-pressed', v); $('three').textContent = v ? '버튼 3개 모드 켜짐 (누르면 꺼져요)' : '버튼 3개 모드 켜기'; for (const l of [3, 4]) lamps[l].hidden = caps[l].hidden = v; setPc(pc); }
$('three').onclick = () => setThree(!three);
// 아래 화살표는 같은 쪽 위 화살표가 된다. 같은 버튼을 너무 빨리 연달아 치게 되면 가운데로 보낸다
function toThree(notes) {
  const out = []; let last = -1, lastT = -9;
  for (let i = 0; i < notes.length;) {
    const t = notes[i][0], set = new Set(); let low = false; for (; i < notes.length && notes[i][0] - t < .001; i++) { const l = notes[i][1]; if (l > 2) low = true; set.add(l > 2 ? l - 3 : l); }
    let ls = [...set]; if (ls.length === 1 && low && ls[0] === last && t - lastT < .35) ls = [2];
    for (const l of ls) out.push([t, l]); last = ls.length === 1 ? ls[0] : -1; lastT = t;
  } return out;
}
// 순위에서는 버튼 3개 기록을 다른 곡으로 다룬다. 곡 번호의 마지막 글자만 바꾼다
const songKey = s => three ? s.id.slice(0, 11) + (parseInt(s.id[11], 16) ^ 8).toString(16) : s.id, songName = s => three ? s.title.slice(0, 32) + ' (버튼 3개)' : s.title.slice(0, 40);
function setPc(v) {
  for (const i of [...held]) press(i, false); pc = v; ls.set('pc', v); $('pc').setAttribute('aria-pressed', v); $('pc').textContent = v ? 'PC 모드 켜짐 (누르면 꺼져요)' : 'PC 모드 켜기'; $('pads').hidden = v; $('kbd').hidden = !v; for (const b of links) if (!b.closest('#admin')) b.hidden = v;
  $('k1').textContent = (three ? v ? 'S F' : '↖ ↗' : v ? 'A G' : '↙ ↘') + ' 곡 바꾸기'; $('k2').textContent = v ? 'D로 시작' : '가운데 버튼으로 시작'; $('k3').textContent = three ? '키보드 ← →' : v ? 'S F' : '↖ ↗'; $('next').textContent = v ? '끝내기 (D)' : '끝내기 (가운데 버튼)'; $('again').textContent = `한 곡 더 하기 (${three ? v ? 'S' : '↖ 버튼' : v ? 'A' : '↙ 버튼'})`; $('ek').textContent = v ? 'A S D F G' : 'Q E S Z C';
}
$('pc').onclick = () => setPc(!pc);
const code = e => (pc ? PC : PAD)[e.code] ?? (e.code in NUM ? NUM[e.code] : undefined);
addEventListener('keydown', e => {
  if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; const i = code(e);
  if (i !== undefined) { e.preventDefault(); if (!e.repeat) press(i, true, e.timeStamp / 1000); return; }
  if (e.code === 'Escape') { if (screen === 'game') quit(); else if (screen === 'select') home(false); }
  if (screen === 'select' && !e.repeat) { if (e.code === 'ArrowDown') menuKey(4); if (e.code === 'ArrowUp') menuKey(3); if (three && e.code === 'ArrowLeft') menuKey(0); if (three && e.code === 'ArrowRight') menuKey(1); if (e.code === 'Enter' && e.target === document.body) menuKey(2); }
  if (screen === 'edit' && e.code === 'Space') { e.preventDefault(); if (!e.repeat) ePlay(); }
  if (screen === 'game') e.preventDefault();
});
addEventListener('keyup', e => { const i = code(e); if (i !== undefined) press(i, false); });
addEventListener('blur', () => { for (const i of [...held]) press(i, false); });

let port = null, opening = false;
function linkState(t, on) { for (const b of links) { b.textContent = t; b.classList.toggle('on', !!on); } }
async function open(p) {
  if (port || opening) return; opening = true;
  try { await p.open({ baudRate: 115200 }); } catch { opening = false; linkState('버튼 연결하기'); toast('버튼을 열 수 없어요. 아두이노 프로그램의 시리얼 모니터가 켜져 있으면 끄고 다시 해주세요.'); return; }
  port = p; opening = false; linkState('버튼 연결됨', true); let rest = '';
  const dec = new TextDecoder();
  try {
    while (p.readable) {
      const r = p.readable.getReader();
      try { for (;;) { const { value, done } = await r.read(); if (done) break; const t = now(); rest += dec.decode(value, { stream: true }); const l = rest.split('\n'); rest = l.pop().slice(-20); for (const s of l) { const m = /^([0-9])([DU])$/.exec(s.trim()); if (m) serial(+m[1], m[2] === 'D', t); } } }
      catch (e) { if (e.name === 'NetworkError') break; } finally { r.releaseLock(); }
    }
  } catch {}
  try { await p.close(); } catch {} port = null; stopMap(); for (const i of [...held]) press(i, false); linkState('버튼 연결하기'); toast('버튼 연결이 끊겼어요. USB 선을 확인해주세요.');
}
if (navigator.serial) {
  for (const b of links) b.onclick = async () => { b.blur(); if (port) return toast('이미 연결됐어요. 버튼을 누르면 첫 화면의 그림에 불이 들어와요.'); try { open(await navigator.serial.requestPort()); } catch {} };
  navigator.serial.getPorts().then(l => l.length === 1 && open(l[0])); navigator.serial.addEventListener('connect', e => setTimeout(() => open(e.target), 500));
} else for (const b of links) b.onclick = () => toast('이 브라우저는 버튼을 연결할 수 없어요. 컴퓨터의 크롬이나 엣지로 열어주세요.');

// ---- 곡 저장소(이 브라우저 안) ----
const dbp = new Promise((ok, no) => { const r = indexedDB.open('pump', 1); r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = async (mode, f) => { const d = await dbp; return new Promise((ok, no) => { const t = d.transaction('songs', mode), r = f(t.objectStore('songs')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
let songs = []; async function reload() { try { songs = (await store('readonly', s => s.getAll())).sort((a, b) => a.added - b.added); } catch { songs = []; toast('이 브라우저에 곡을 저장할 수 없어요. 시크릿 창이면 일반 창으로 열어주세요.'); } }
const put = s => store('readwrite', o => o.put(s)); const cache = new Map();
async function audio(s) { if (s.practice) return s.buf ||= await tune(); if (!cache.has(s.id)) { cache.clear(); cache.set(s.id, await ctx.decodeAudioData(await s.audio.arrayBuffer())); } return cache.get(s.id); }
const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, LV = { easy: '쉬움', normal: '보통', hard: '어려움' };

// 연습곡: 음원 없이 코드로 만든 짧은 곡
const PB = 60 / 116, practice = { id: 'practice', practice: true, title: '연습곡', level: 'easy', start: 0, end: 72 * PB + .3, beats: Array.from({ length: 80 }, (_, i) => i * PB), notes: [] };
{ const bars = ['3...4...', '0...1...', '3.4.2...', '0.1.2...', '3.0.4.1.', '2...3+4...', '0.2.1.2.', '3.4.0+1...']; for (let b = 1; b < 17; b++) { let p = 0; const s = bars[(b - 1) % 8]; for (let i = 0; i < s.length; p++) { const c = s[i]; if (c !== '.') { const t = (b * 4 + p / 2) * PB; practice.notes.push([t, +c]); if (s[i + 1] === '+') { practice.notes.push([t, +s[i + 2]]); i += 2; } } i++; } } }
async function tune() {
  const o = new OfflineAudioContext(2, Math.ceil(44100 * (72 * PB + 1.5)), 44100), hz = m => 440 * 2 ** ((m - 69) / 12);
  const note = (t, m, d, type, v, cut) => { const a = o.createOscillator(), g = o.createGain(), f = o.createBiquadFilter(); a.type = type; a.frequency.value = hz(m); f.type = 'lowpass'; f.frequency.value = cut; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.001, t + d); a.connect(f).connect(g).connect(o.destination); a.start(t); a.stop(t + d); };
  const nb = o.createBuffer(1, 8820, 44100), nd = nb.getChannelData(0); for (let i = 0; i < 8820; i++) nd[i] = Math.random() * 2 - 1;
  const noise = (t, d, v, hp) => { const s = o.createBufferSource(), g = o.createGain(), f = o.createBiquadFilter(); s.buffer = nb; f.type = 'highpass'; f.frequency.value = hp; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); s.connect(f).connect(g).connect(o.destination); s.start(t); };
  const roots = [57, 53, 48, 55], mel = [[0, 7, 12, 7], [4, 7, 12, 16], [7, 12, 16, 12], [7, 11, 14, 11]];
  for (let b = 0; b < 72; b++) {
    const t = b * PB, bar = b >> 2, r = roots[bar % 4], end = b >= 68; if (b < 4) { noise(t, .05, .25, 6000); note(t, b ? 84 : 91, .08, 'square', .12, 5000); continue; } if (end && b > 68) break;
    const k = o.createOscillator(), g = o.createGain(); k.frequency.setValueAtTime(150, t); k.frequency.exponentialRampToValueAtTime(45, t + .12); g.gain.setValueAtTime(.8, t); g.gain.exponentialRampToValueAtTime(.001, t + .25); k.connect(g).connect(o.destination); k.start(t); k.stop(t + .26);
    if (end) { for (const m of [0, 7, 12]) note(t, r + m, 2, 'sawtooth', .12, 1800); continue; }
    if (b % 2) noise(t, .16, .3, 1500); noise(t + PB / 2, .04, .14, 7000); note(t, r - 24, PB * .45, 'sawtooth', .28, 500); note(t + PB / 2, r - 12, PB * .4, 'sawtooth', .22, 600);
    if (b % 4 === 0) for (const m of [0, bar % 4 ? 4 : 3, 7]) note(t, r + m, PB * 3.6, 'sawtooth', .05, 1400);
    if (bar > 2) { const m = mel[bar % 4]; note(t, r + m[b % 4] + 12, PB * .6, 'square', .08, 3500); if (bar > 8) note(t + PB / 2, r + m[(b + 1) % 4] + 12, PB * .4, 'square', .06, 3500); }
  }
  return o.startRendering();
}

// ---- 순위: 곡마다 사람별 최고 점수 ----
let remote = {}, lastPull = 0;
async function pull() { if (!F?.DB || !['select', 'result'].includes(screen) || now() - lastPull < 8) return; lastPull = now(); try { const r = await fetch(F.url('scores/pump')); if (r.ok) { remote = await r.json() || {}; if (screen === 'select') drawBoard(); } } catch {} }
setInterval(pull, 2000);
function board(k) {
  const all = new Map(Object.entries(remote)); for (const e of F?.load() || []) if (e.g === 'pump') all.set(e.id, e);
  const by = new Map(); for (const e of all.values()) if (e?.k === k && Number.isFinite(e.v)) { const o = by.get(e.p); if (!o || e.v > o.v || e.v === o.v && e.at < o.at) by.set(e.p, e); }
  return [...by.values()].sort((a, b) => b.v - a.v || a.at - b.at);
}

// ---- 첫 화면 ----
let sid = ''; const okSid = s => /^[0-9]{5}$/.test(s), hide = s => s.slice(0, 3) + '**';
function home(clear = true) { if (clear) { $('s1').value = ''; warned = ''; } show('home'); $('werr').textContent = ''; $('s1').focus(); }
let warned = '', checking = false;
$('who').onsubmit = async e => {
  e.preventDefault(); if (checking) return; const v = $('s1').value.trim();
  if (!okSid(v)) { $('werr').textContent = '학번은 숫자 5자리로 적어주세요.'; $('s1').focus(); return; }
  if (F?.missing && warned !== v) { checking = true; const no = await F.missing(v); checking = false; if (screen !== 'home') return; if (no) { warned = v; $('werr').textContent = '아직 입장 등록이 안 된 학번이에요. 학번이 맞으면 한 번 더 눌러주세요.'; return; } }
  sid = v; toSelect();
};

// ---- 곡 고르기 ----
const SPEED = [['느림', 1.9], ['보통', 1.35], ['빠름', .95]]; let cur = 0, spd = 1, starting = false;
const listed = () => [...songs.filter(s => s.notes.length), practice];
function toSelect() { show('select'); cur = Math.min(cur, listed().length - 1); lastPull = -9; pull(); drawSongs(); }
function drawSongs() {
  $('songs').replaceChildren(...listed().map((s, i) => { const b = mk('button', { type: 'button', className: 'song', onclick: () => { cur = i; drawSongs(); } }, mk('span', { textContent: s.title }), mk('b', { textContent: LV[s.level] || '' }), mk('small', { textContent: s.practice ? '기록은 저장되지 않아요' : fmt(s.end - s.start) })); b.setAttribute('aria-current', i === cur); return b; }));
  $('songs').children[cur]?.scrollIntoView({ block: 'nearest' }); $('spd').textContent = SPEED[spd][0]; drawBoard();
}
function drawBoard() {
  const s = listed()[cur], b = s.practice ? [] : board(songKey(s)).slice(0, 7); $('rt').textContent = s.practice ? '연습곡' : `${songName(s)} 순위`;
  $('rk').replaceChildren(...b.map((e, i) => mk('li', {}, mk('span', { textContent: i + 1 }), mk('span', { textContent: e.n }), mk('span', { textContent: e.v.toLocaleString() }))));
  $('rn').textContent = s.practice ? '처음이면 이 곡으로 먼저 버튼을 익혀보세요.' : b.length ? '' : '아직 기록이 없어요. 첫 1등이 되어보세요!';
}
function menuKey(i) { const n = listed().length; if (i === 3) cur = (cur + n - 1) % n; if (i === 4) cur = (cur + 1) % n; if (i === 0) spd = Math.max(0, spd - 1); if (i === 1) spd = Math.min(2, spd + 1); if (i === 2) return play(); drawSongs(); }
$('back').onclick = () => home(false); $('start').onclick = () => play();

// ---- 게임 ----
const LANES = [3, 0, 2, 1, 4], WIN = [[.05, 'PERFECT', 1, '#ffe27a'], [.09, 'GREAT', .7, '#7fe3a1'], [.13, 'GOOD', .4, '#8cc8ff']], LATE = .13;
let game = null, sync = ls.get('sync', 0) / 1000;
async function play() {
  if (starting) return; starting = true; const s = listed()[cur]; $('start').disabled = true; $('start').textContent = '곡 여는 중…';
  try {
    wake(); const buf = await audio(s); if (screen !== 'select') return;
    const all = s.notes.filter(n => n[0] >= s.start && n[0] <= s.end).sort((a, b) => a[0] - b[0]), notes = three ? toThree(all) : all;
    const side = () => ({ sid, notes: notes.map(([t, l]) => ({ t, l, j: null })), combo: 0, max: 0, got: 0, cnt: [0, 0, 0, 0], stray: 0, word: null, flash: Array(5).fill(-9), fx: Array(5).fill(-9), miss: 0 });
    show('game'); size(); game = { s, sides: [side()], pl: new Player(buf, s.start, 1, 3, s.end, 1.2), pos: s.start - 3 }; requestAnimationFrame(frame);
  } catch (e) { console.error(e); toast('이 곡을 재생할 수 없어요. 다른 곡을 골라주세요.'); }
  finally { starting = false; $('start').disabled = false; $('start').textContent = '이 곡으로 시작'; }
}
const score = p => { const n = p.notes.length || 1; return Math.max(0, Math.min(1e6, Math.round((p.got - p.stray * .2) / n * 9e5 + p.max / n * 1e5))); };
function hit(i, t) {
  const g = game, p = g?.sides[i / 5 | 0], l = i % 5; if (!p) return; const at = g.pl.pos(t) - sync; p.flash[l] = now(); let best = null, bd = LATE;
  for (let k = p.miss; k < p.notes.length; k++) { const n = p.notes[k]; if (n.t > at + LATE) break; if (n.j === null && n.l === l && Math.abs(n.t - at) <= bd) { best = n; bd = Math.abs(n.t - at); } }
  if (!best) { if (at > g.s.start && p.notes.length && at > p.notes[0].t - 1 && at < p.notes.at(-1).t + .3) p.stray++; return; }
  const j = WIN.findIndex(w => bd <= w[0]); best.j = j; p.cnt[j]++; p.got += WIN[j][2]; p.combo++; p.max = Math.max(p.max, p.combo); p.word = [WIN[j][1], WIN[j][3], now(), j && (at < best.t ? '빨라요' : '늦어요')]; p.fx[l] = now();
}
const cv = $('cv'), g2 = cv.getContext('2d'); let W = 0, H = 0, sprites = null, unit = 0;
// 화살표 그림. 가운데는 네모, 나머지는 대각선 화살표
function arrow(c, l, x, y, r, fill, line) {
  c.save(); c.translate(x, y); c.lineJoin = 'round';
  if (l === 2) { c.beginPath(); c.roundRect(-r * .74, -r * .74, r * 1.48, r * 1.48, r * .3); } else { c.rotate([-1, 1, 0, -3, 3][l] * Math.PI / 4); c.beginPath(); const q = [[0, -1], [.92, -.08], [.56, .28], [.27, 0], [.27, .82], [-.27, .82], [-.27, 0], [-.56, .28], [-.92, -.08]]; q.forEach(([a, b], i) => c[i ? 'lineTo' : 'moveTo'](a * r, b * r)); c.closePath(); }
  if (fill) { c.fillStyle = fill; c.fill(); } c.lineWidth = Math.max(2, r * .11); c.strokeStyle = line; c.stroke();
  if (fill && l === 2) { c.beginPath(); c.arc(0, 0, r * .34, 0, 7); c.lineWidth = r * .16; c.stroke(); } c.restore();
}
function makeSprites(r, d) { return COLOR.map((col, l) => [[col, '#fff'], [null, '#6d7280'], [null, '#fff']].map(([f, s]) => { const e = document.createElement('canvas'); e.width = e.height = Math.ceil(r * 2.5 * d); const c = e.getContext('2d'); c.scale(d, d); arrow(c, l, r * 1.25, r * 1.25, r, f, s); return e; })); }
const stamp = (c, sp, l, k, x, y, r, a = 1, z = 1) => { c.globalAlpha = a; const w = r * 2.5 * z; c.drawImage(sp[l][k], x - w / 2, y - w / 2, w, w); c.globalAlpha = 1; };
function size() { const d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g2.setTransform(d, 0, 0, d, 0, 0); unit = Math.min(H * .15, W / 7, 128); sprites = makeSprites(unit * .43, d); }
addEventListener('resize', () => { if (screen === 'game') size(); });
const text = (c, s, x, y, px, col, align = 'center', font = '"Black Han Sans","Malgun Gothic",sans-serif') => { c.font = `${px}px ${font}`; c.textAlign = align; c.fillStyle = col; c.fillText(s, x, y); };
function frame() {
  if (!game || screen !== 'game') return; const g = game, c = g2, at = g.pos = g.pl.pos() - sync, T = now(), view = SPEED[spd][1], base = H - unit * (pc ? 1.2 : 1.05), r = unit * .43;
  c.fillStyle = '#0b0c10'; c.fillRect(0, 0, W, H);
  g.sides.forEach((p, si) => {
    while (p.miss < p.notes.length && (p.notes[p.miss].j !== null || p.notes[p.miss].t < at - LATE)) { const n = p.notes[p.miss++]; if (n.j === null) { n.j = 3; p.cnt[3]++; p.combo = 0; p.word = ['MISS', '#ff7b7b', T]; } }
    const cx = W / 2, row = three ? [0, 2, 1] : LANES, wide = unit * row.length, x0 = cx - wide / 2, lx = l => x0 + unit * (row.indexOf(l) + .5);
    c.fillStyle = '#171a22'; c.fillRect(x0 - 8, 0, wide + 16, H); c.fillStyle = '#262b38'; for (const e of [x0 - 8, x0 + wide + 4]) c.fillRect(e, 0, 4, H);
    for (const l of row) { const f = 1 - (T - p.flash[l]) / .18; if (f > 0) { c.globalAlpha = f * .35; c.fillStyle = COLOR[l]; c.fillRect(lx(l) - unit / 2, 0, unit, H); c.globalAlpha = 1; } stamp(c, sprites, l, held.has(l + si * 5) ? 2 : 1, lx(l), base, r, 1, held.has(l + si * 5) ? .92 : 1); if (pc) text(c, PCKEYS[LANES.indexOf(l)], lx(l), base + unit * .92, unit * .36, '#fff'); }
    for (let k = p.notes.length - 1; k >= 0; k--) { const n = p.notes[k]; if (n.j !== null && n.j < 3) continue; const y = base - (n.t - at) / view * base; if (y < -unit || y > H + unit) continue; stamp(c, sprites, n.l, 0, lx(n.l), y, r, n.j === 3 ? .3 : 1); }
    for (const l of row) { const f = (T - p.fx[l]) / .25; if (f < 1) stamp(c, sprites, l, 2, lx(l), base, r, 1 - f, 1 + f * .5); }
    if (p.word && T - p.word[2] < .7) { const z = 1 + Math.max(0, .12 - (T - p.word[2])) * 2; text(c, p.word[0], cx, H * .42, unit * .62 * z, p.word[1]); if (p.word[3]) text(c, p.word[3], cx, H * .42 - unit * .62, unit * .22, '#fff'); }
    if (p.combo > 3) { text(c, p.combo, cx, H * .42 + unit * .85, unit * .78, '#fff'); text(c, 'COMBO', cx, H * .42 + unit * 1.15, unit * .24, '#c9cedb'); }
    const sx = Math.max(x0 - 36, 200); text(c, hide(p.sid), sx, 74, 28, '#fff', 'right'); text(c, score(p).toLocaleString(), sx, 122, 44, '#ffd84a', 'right');
  });
  const k = Math.max(0, Math.min(1, (at - g.s.start) / (g.s.end - g.s.start))); c.fillStyle = '#262b38'; c.fillRect(0, 0, W, 8); c.fillStyle = '#ffd84a'; c.fillRect(0, 0, W * k, 8);
  if (at < g.s.start) text(c, Math.ceil(g.s.start - at), W / 2, H * .5, unit * 1.6, '#fff');
  if (W > unit * 5 + 420) { text(c, g.s.title, W / 2 + unit * 2.5 + 32, 72, 26, '#fff', 'left'); text(c, 'Esc 그만하기', W / 2 + unit * 2.5 + 32, 104, 17, '#c9cedb', 'left', 'sans-serif'); }
  if (at > g.s.end + .4) return finish(); requestAnimationFrame(frame);
}
function quit() { game?.pl.stop(); game = null; toSelect(); }

// ---- 결과 ----
let resultAt = 0;
async function finish() {
  const g = game; game = null; g.pl.stop(); show('result'); resultAt = now(); $('rh').textContent = g.s.title; const last = g.s;
  const sc = g.sides.map(score), at = Date.now();
  $('res').replaceChildren(...g.sides.map((p, i) => { const v = sc[i], gr = v >= 95e4 ? 'S' : v >= 85e4 ? 'A' : v >= 7e5 ? 'B' : v >= 5e5 ? 'C' : 'D', dl = mk('dl'); [...WIN.map(w => w[1]), 'MISS'].forEach((n, k) => dl.append(mk('dt', { textContent: n }), mk('dd', { textContent: p.cnt[k] }))); dl.append(mk('dt', { textContent: '최고 콤보' }), mk('dd', { textContent: p.max }));
    return mk('div', { className: 'card' }, mk('h2', { textContent: hide(p.sid) }), mk('div', { className: 'big grade', textContent: gr }), mk('div', { className: 'score', textContent: v.toLocaleString() }), dl, mk('p', { className: 'place', id: 'pl' + i, textContent: last.practice ? '연습곡이라 기록은 저장하지 않았어요.' : F ? '기록을 저장하고 있어요…' : '' })); }));
  if (last.practice || !F) return;
  for (const [i, p] of g.sides.entries()) if (sc[i] > 0) await F.submit('pump', p.sid, sc[i], at, at.toString(36) + '-' + i + Math.random().toString(36).slice(2, 8), { k: songKey(last), t: songName(last) });
  const b = board(songKey(last)), mine = F.load().filter(e => e.g === 'pump' && e.at === at);
  g.sides.forEach((p, i) => { const e = mine.find(e => e.id.split('-')[1]?.[0] === String(i)), r = e ? b.findIndex(x => x.p === e.p) : -1, el = $('pl' + i); if (el) el.textContent = r < 0 ? '0점은 순위에 올라가지 않아요.' : b[r].id === e.id || b[r].at === e.at ? `이 곡 ${r + 1}등이에요!` : `내 최고 기록은 ${b[r].v.toLocaleString()}점, ${r + 1}등이에요.`; });
}
// 끝나자마자 누르던 버튼으로 화면이 넘어가지 않게 2초 기다린다
function resultKey(i) { if (now() - resultAt < 2) return; if (i === 2) home(); if (i === 3) toSelect(); }
$('next').onclick = () => home(); $('again').onclick = () => toSelect();

// ---- 관리자 ----
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function pwHash(p, salt) { const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(p), 'PBKDF2', false, ['deriveBits']); return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(salt), iterations: 200000 }, k, 128)); }
let pwNew = false;
function askPw(fresh) { pwNew = fresh; $('pwh').textContent = fresh ? '새 비밀번호 정하기' : '관리자 비밀번호'; $('pwt').textContent = fresh ? '이 컴퓨터에서 곡을 추가하고 고칠 때 쓸 비밀번호예요. 4자 이상 적어주세요.' : ''; $('pwi').value = ''; $('pwi').type = fresh ? 'text' : 'password'; $('pwe').textContent = ''; $('pw').showModal(); $('pwi').focus(); }
$('toAdmin').onclick = () => askPw(!ls.get('pw', null)); $('repw').onclick = () => askPw(true); $('pwx').onclick = () => $('pw').close();
$('pw').querySelector('form').onsubmit = async e => {
  e.preventDefault(); const v = $('pwi').value; if (pwNew) { if (v.length < 4) { $('pwe').textContent = '4자 이상 적어주세요.'; return; } const s = hex(crypto.getRandomValues(new Uint8Array(8))); ls.set('pw', { s, h: await pwHash(v, s) }); toast('비밀번호를 정했어요.'); }
  else { const p = ls.get('pw'); if (await pwHash(v, p.s) !== p.h) { $('pwe').textContent = '비밀번호가 달라요.'; $('pwi').select(); return; } }
  $('pw').close(); if (screen !== 'admin') toAdmin();
};
function toAdmin() { show('admin'); drawList(); drawSync(); navigator.storage?.persist?.(); }
$('out').onclick = () => { cal = null; stopMap(); home(); };
function drawList() {
  $('list').replaceChildren(...songs.map(s => { const del = mk('button', { type: 'button', textContent: '지우기' }); del.onclick = async () => { if (!del.classList.contains('danger')) { del.className = 'danger'; del.textContent = '정말 지우기'; setTimeout(() => { del.className = ''; del.textContent = '지우기'; }, 4000); return; } await store('readwrite', o => o.delete(s.id)); await reload(); drawList(); };
    return mk('div', { className: 'item' }, mk('div', {}, mk('b', { textContent: s.title }), mk('br'), mk('small', { textContent: `${LV[s.level]}, ${fmt(s.end - s.start)}, 화살표 ${s.notes.length}개, 빠르기 ${Math.round(Chart.bpmOf(s.beats))}` })), mk('div', { className: 'row' }, mk('button', { type: 'button', className: 'go', textContent: '듣고 고치기', onclick: () => openEdit(s) }), del)); }), ...(songs.length ? [] : [mk('p', { className: 'hint', textContent: '아직 곡이 없어요.' })]));
}
let adding = false;
async function add(files) {
  if (adding) return; adding = true; $('add').disabled = $('loadp').disabled = true; let fresh = null, n = 0; const bad = [];
  for (const f of files) try {
    if (/\.pump$/i.test(f.name)) { n += await unpack(f); continue; }
    $('prog').textContent = `${f.name} 여는 중…`; const bytes = await f.arrayBuffer(), id = hex(await crypto.subtle.digest('SHA-256', bytes)).slice(0, 12); if (songs.some(s => s.id === id)) { bad.push(`${f.name}: 이미 있는 곡이에요.`); continue; }
    const buf = await ctx.decodeAudioData(bytes.slice(0)), an = await Chart.analyze(buf, p => $('prog').textContent = `${f.name} 박자 찾는 중 ${Math.round(p * 100)}%`), level = $('lv').value;
    const s = { id, title: f.name.replace(/\.[^.]+$/, '').slice(0, 40), level, start: 0, end: buf.duration, dur: buf.duration, beats: an.beats, notes: Chart.make(an, an.beats, level, 0, buf.duration), audio: new Blob([bytes], { type: f.type }), added: Date.now() };
    await put(s); await reload(); fresh = s; n++;
  } catch (e) { console.error(e); bad.push(`${f.name}: 열 수 없는 파일이에요.`); }
  await reload(); adding = false; $('add').disabled = $('loadp').disabled = false; $('prog').textContent = [n ? `${n}곡을 추가했어요.` + (fresh ? ' "듣고 고치기"에서 확인해보세요.' : '') : '', ...bad].filter(Boolean).join(' '); if (screen === 'admin') drawList();
}
$('add').onclick = () => { $('file').accept = 'audio/*,.mp3,.m4a,.wav,.ogg'; $('file').click(); }; $('loadp').onclick = () => { $('file').accept = '.pump'; $('file').click(); };
$('file').onchange = () => { const l = [...$('file').files]; $('file').value = ''; if (l.length) add(l); };
addEventListener('dragover', e => { e.preventDefault(); if (screen === 'admin') $('drop').classList.add('over'); }); addEventListener('dragleave', () => $('drop').classList.remove('over'));
addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('over'); if (screen === 'admin') add([...e.dataTransfer.files]); });
// 곡 파일: "PUMP1" + 설명 길이(4바이트) + 설명(JSON) + 음원들
$('save').onclick = () => {
  if (!songs.length) return toast('저장할 곡이 없어요.'); const head = new TextEncoder().encode(JSON.stringify({ pads, songs: songs.map(({ audio, ...m }) => ({ ...m, size: audio.size, type: audio.type })) })), len = new DataView(new ArrayBuffer(4)); len.setUint32(0, head.length);
  const a = mk('a', { href: URL.createObjectURL(new Blob(['PUMP1', len.buffer, head, ...songs.map(s => s.audio)])), download: '손펌프 곡.pump' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
async function unpack(f) {
  const b = await f.arrayBuffer(); if (new TextDecoder().decode(b.slice(0, 5)) !== 'PUMP1') throw new Error('format'); const n = new DataView(b).getUint32(5), info = JSON.parse(new TextDecoder().decode(b.slice(9, 9 + n))), list = Array.isArray(info) ? info : info.songs; let at = 9 + n, c = 0;
  for (const { size, type, ...m } of list) { if (!/^[0-9a-f]{12}$/.test(m.id) || !Array.isArray(m.notes) || !Array.isArray(m.beats) || at + size > b.byteLength) throw new Error('format'); await put({ ...m, title: String(m.title).slice(0, 40), audio: new Blob([b.slice(at, at + size)], { type }) }); at += size; c++; } cache.clear(); if (okPads(info.pads) && info.pads.some((v, i) => v !== i)) setPads(info.pads); return c;
}
let cal = null; function drawSync() { $('sync').textContent = `${Math.round(sync * 1000)}ms`; }
function setSync(v) { sync = Math.max(-.3, Math.min(.5, v)); ls.set('sync', Math.round(sync * 1000)); drawSync(); }
$('sm').onclick = () => setSync(sync - .01); $('sp').onclick = () => setSync(sync + .01);
$('cal').onclick = () => {
  if (cal) return; wake(); $('cal').blur(); const gap = .6, t0 = ctx.currentTime + 1, l = ctx.outputLatency || ctx.baseLatency || 0, got = []; for (let i = 0; i < 20; i++) tick(t0 + i * gap, i % 4 ? 1000 : 1500);
  $('calm').textContent = '딱 소리가 날 때마다 아무 버튼이나 눌러주세요. ' + `키보드는 ${pc ? 'D' : 'S'}예요.`; drift = null; clock();
  const me = cal = t => { const p = clock(t) - l - t0, k = Math.round(p / gap); if (k > 1 && k < 20) got.push(p - k * gap); };
  setTimeout(() => { if (cal !== me) return; cal = null; if (got.length < 8) { $('calm').textContent = '누른 횟수가 적어서 맞추지 못했어요. 다시 해주세요.'; return; } got.sort((a, b) => a - b); setSync(got[got.length >> 1]); $('calm').textContent = '맞췄어요.'; }, (1 + 20 * gap) * 1000 + 300);
};

// ---- 듣고 고치기 ----
let ed = null; const ev = $('ev'), ec = ev.getContext('2d');
async function openEdit(s) {
  stopMap();   toast('곡을 여는 중이에요…'); let buf; try { buf = await audio(s); } catch { return toast('이 곡을 열 수 없어요.'); } $('toast').hidden = true; if (screen !== 'admin') return;
  ed = { s, buf, notes: s.notes.map(n => [...n]), beats: [...s.beats], start: s.start, end: s.end, level: s.level, pos: s.start, pl: null, rec: false, undo: [], an: null, ticked: 0 };
  $('etitle').value = s.title; $('elv').value = s.level; $('eseek').max = buf.duration; $('erec').setAttribute('aria-pressed', false); show('edit'); eInfo(); requestAnimationFrame(eFrame);
}
const keep = () => { ed.undo.push(JSON.stringify([ed.notes, ed.beats, ed.start, ed.end, ed.level])); if (ed.undo.length > 60) ed.undo.shift(); };
$('eundo').onclick = () => { const u = ed.undo.pop(); if (!u) return toast('되돌릴 게 없어요.'); [ed.notes, ed.beats, ed.start, ed.end, ed.level] = JSON.parse(u); $('elv').value = ed.level; eInfo(); };
function eInfo() { $('ebpm').textContent = `(1분에 ${Chart.bpmOf(ed.beats).toFixed(1)}번)`; $('erange').textContent = `${fmt(ed.start)} ~ ${fmt(ed.end)}`; }
function ePlay(force) { if (ed.pl) { ed.pos = Math.max(0, ed.pl.pos()); ed.pl.stop(); ed.pl = null; } else if (force !== false) { wake(); if (ed.rec) keep(); for (const n of ed.notes) n.fresh = false; if (ed.pos >= ed.buf.duration - .1) ed.pos = 0; ed.pl = new Player(ed.buf, ed.pos, +$('erate').value); ed.ticked = ed.pos; } $('eplay').textContent = ed.pl ? '멈추기 (스페이스)' : '재생 (스페이스)'; }
function eSeek(t) { const on = !!ed.pl; ePlay(false); ed.pos = Math.max(0, Math.min(ed.buf.duration, t)); if (on) ePlay(); }
$('eplay').onclick = e => { e.target.blur(); ePlay(); }; $('eseek').oninput = e => eSeek(+e.target.value); $('eseek').onchange = e => e.target.blur(); $('erate').onchange = e => { e.target.blur(); if (ed.pl) { ePlay(false); ePlay(); } }; $('ediv').onchange = e => e.target.blur();
ev.onwheel = e => { e.preventDefault(); eSeek((ed.pl ? ed.pl.pos() : ed.pos) - e.deltaY / 400); };
const EV = 2.2, geo = () => { const w = ev.clientWidth, h = ev.clientHeight, u = Math.min(w / 5.6, 96); return { w, h, u, x0: (w - u * 5) / 2, base: h - u * .9 }; };
ev.onpointerdown = e => { const { u, x0, base } = geo(), c = Math.floor((e.offsetX - x0) / u); if (c < 0 || c > 4) return; const t = Chart.snap(ed.beats, ed.pos + (base - e.offsetY) / base * EV, +$('ediv').value); if (t < 0 || t > ed.buf.duration) return; keep(); toggle(t, LANES[c]); };
function toggle(t, l, only) { const i = ed.notes.findIndex(n => n[1] === l && Math.abs(n[0] - t) < .03); if (i >= 0) { if (!only) ed.notes.splice(i, 1); } else { ed.notes.push([t, l]); ed.notes.sort((a, b) => a[0] - b[0]); } }
$('erec').onclick = e => { e.target.blur(); ed.rec = !ed.rec; if (ed.rec && ed.pl) keep(); e.target.setAttribute('aria-pressed', ed.rec); };
function recHit(l, t) { if (!ed.rec || !ed.pl) return; const at = Chart.snap(ed.beats, ed.pl.pos(t) - sync, +$('ediv').value); toggle(at, l, true); ed.notes.find(n => n[1] === l && Math.abs(n[0] - at) < .03).fresh = true; }
$('emake').onclick = async e => { const b = e.target; b.disabled = true; try { const me = ed; me.an ||= await Chart.analyze(me.buf, p => b.textContent = `곡 듣는 중 ${Math.round(p * 100)}%`); if (ed !== me) return; keep(); ed.level = $('elv').value; ed.notes = Chart.make(ed.an, ed.beats, ed.level, ed.start, ed.end); toast(`화살표 ${ed.notes.length}개를 만들었어요.`); } finally { b.disabled = false; b.textContent = '다시 만들기'; } };
$('edbl').onclick = () => { if (Chart.bpmOf(ed.beats) > 260) return; keep(); ed.beats = ed.beats.flatMap((t, i, a) => i + 1 < a.length ? [t, (t + a[i + 1]) / 2] : [t]); eInfo(); };
$('ehalf').onclick = () => { if (Chart.bpmOf(ed.beats) < 50) return; keep(); ed.beats = ed.beats.filter((_, i) => i % 2 === 0); eInfo(); };
const slide = d => { keep(); ed.beats = ed.beats.map(t => t + d); ed.notes = ed.notes.map(([t, l]) => [Math.max(0, t + d), l]); }; $('em').onclick = () => slide(-.01); $('ep').onclick = () => slide(.01);
$('efrom').onclick = () => { if (ed.end - ed.pos < 10) return toast('구간은 10초보다 길어야 해요.'); keep(); ed.start = ed.pos; eInfo(); }; $('eto').onclick = () => { if (ed.pos - ed.start < 10) return toast('구간은 10초보다 길어야 해요.'); keep(); ed.end = ed.pos; eInfo(); }; $('eall').onclick = () => { keep(); ed.start = 0; ed.end = ed.buf.duration; eInfo(); };
$('esave').onclick = async () => { ePlay(false); const { audio, ...m } = ed.s; try { await put({ ...m, audio, title: $('etitle').value.trim() || ed.s.title, notes: ed.notes.map(n => [n[0], n[1]]), beats: ed.beats, start: ed.start, end: ed.end, level: ed.level }); } catch { return toast('저장하지 못했어요. 다시 눌러주세요.'); } ed = null; await reload(); toAdmin(); toast('저장했어요.'); };
let leave = 0; $('ecancel').onclick = () => { if (ed.undo.length && now() - leave > 4) { leave = now(); return toast('고친 내용이 사라져요. 정말 나가려면 한 번 더 눌러주세요.'); } ePlay(false); ed = null; toAdmin(); };
let esp = null, eu = 0;
function eFrame() {
  if (!ed || screen !== 'edit') return; const { w, h, u, x0, base } = geo(), d = Math.min(2, devicePixelRatio || 1), c = ec, prev = ed.pos; if (ev.width !== Math.round(w * d) || ev.height !== Math.round(h * d)) { ev.width = Math.round(w * d); ev.height = Math.round(h * d); } if (eu !== u) { eu = u; esp = makeSprites(u * .4, d); }
  if (ed.pl) { ed.pos = Math.max(ed.pl.from, ed.pl.pos()); if (ed.pos >= ed.buf.duration) { ePlay(false); ed.pos = ed.buf.duration; }
    else { if (ed.rec) ed.notes = ed.notes.filter(n => n.fresh || n[0] < prev - sync - LATE || n[0] >= ed.pos - sync - LATE); const to = ed.pos + .15; if ($('etick').checked) for (const t of new Set(ed.notes.map(n => n[0]))) if (t >= ed.ticked && t < to) tick(ed.pl.when(t)); ed.ticked = Math.max(ed.ticked, to); } }
  c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = '#0b0c10'; c.fillRect(0, 0, w, h); c.fillStyle = '#171a22'; c.fillRect(x0, 0, u * 5, h);
  const y = t => base - (t - ed.pos) / EV * base, top = ed.pos + EV + .1, div = +$('ediv').value;
  ed.beats.forEach((t, i) => { const nx = ed.beats[i + 1]; if (nx === undefined || nx < ed.pos - .6 || t > top) return; for (let k = 0; k < div; k++) { c.fillStyle = k ? '#272c39' : i % 4 ? '#414859' : '#8a92a6'; c.fillRect(x0, y(t + (nx - t) * k / div) - (k ? .5 : 1), u * 5, k ? 1 : 2); } });
  c.fillStyle = 'rgba(181,20,27,.35)'; if (y(ed.start) < h) c.fillRect(x0, y(ed.start), u * 5, h); if (y(ed.end) > 0) c.fillRect(x0, 0, u * 5, y(ed.end));
  LANES.forEach((l, i) => stamp(c, esp, l, 1, x0 + u * (i + .5), base, u * .4)); for (const n of ed.notes) if (n[0] > ed.pos - .5 && n[0] < top) stamp(c, esp, n[1], 0, x0 + u * (LANES.indexOf(n[1]) + .5), y(n[0]), u * .4);
  $('etime').textContent = `${fmt(ed.pos)} / ${fmt(ed.buf.duration)}`; if (document.activeElement !== $('eseek')) $('eseek').value = ed.pos; requestAnimationFrame(eFrame);
}
setThree(three); reload().then(() => home());
if (location.hostname === 'localhost') window.__pump = { press, get pads() { return pads; }, get game() { return game; }, get songs() { return songs; }, get ed() { return ed; }, get sync() { return sync; }, practice };
})();
