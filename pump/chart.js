// 곡을 듣고 박자를 찾아서 화살표를 만드는 코드. 시간은 모두 초
window.Chart = (() => {
  const SR = 22050, N = 1024, HOP = 128, FPS = SR / HOP;
  const EARLY = 0.006; // 소리가 커지는 순간보다 분석 값이 먼저 오르는 만큼. 시험 곡으로 맞춘 값

  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const h = len >> 1, st = n / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) {
        const c = COS[k * st], s = SIN[k * st], a = i + k, b = a + h, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  }
  const COS = new Float32Array(N / 2), SIN = new Float32Array(N / 2), WIN = new Float32Array(N);
  for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = -Math.sin(2 * Math.PI * i / N); }
  for (let i = 0; i < N; i++) WIN[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);

  function smooth(a, r) { const o = new Float32Array(a.length); let s = 0, c = 0; for (let i = -r; i < a.length; i++) { if (i + r < a.length) { s += a[i + r]; c++; } if (i - r - 1 >= 0) { s -= a[i - r - 1]; c--; } if (i >= 0) o[i] = s / c; } return o; }

  // 소리가 새로 시작되는 세기(on), 낮은 소리만(low), 음 높이(cen), 크기(loud)
  async function analyze(buffer, progress = () => {}) {
    const off = new OfflineAudioContext(1, Math.ceil(buffer.duration * SR), SR), src = off.createBufferSource(); src.buffer = buffer; src.connect(off.destination); src.start();
    const x = (await off.startRendering()).getChannelData(0), n = Math.max(1, Math.floor((x.length - N) / HOP));
    let on = new Float32Array(n), low = new Float32Array(n); const cen = new Float32Array(n), loud = new Float32Array(n), re = new Float32Array(N), im = new Float32Array(N), LAG = 3, past = Array.from({ length: LAG }, () => new Float32Array(400));
    for (let f = 0; f < n; f++) {
      let e = 0; for (let i = 0; i < N; i++) { const v = x[f * HOP + i]; re[i] = v * WIN[i]; im[i] = 0; e += v * v; }
      fft(re, im); const old = past[f % LAG]; let a = 0, b = 0, w = 0, ws = 0;
      for (let k = 1; k < 400; k++) { const m = Math.hypot(re[k], im[k]), l = Math.log1p(8 * m), d = l - old[k]; if (d > 0 && f >= LAG) { if (k < 9) b += d; a += k < 9 ? d * 3 : d; } old[k] = l; if (k > 9) { w += m * k; ws += m; } }
      on[f] = a; low[f] = b; cen[f] = ws ? w / ws : 0; loud[f] = Math.sqrt(e / N);
      if (f % 3000 === 0) { progress(f / n); await new Promise(r => setTimeout(r)); }
    }
    const clean = a => { const m = smooth(a, Math.round(FPS * .25)); let p = 0; const o = a.map((v, i) => Math.max(0, v - m[i])); for (const v of o) p += v * v; p = Math.sqrt(p / o.length) || 1; return o.map(v => v / p); };
    on = clean(on); low = clean(low);
    const an = { on, low, cen, loud, dur: buffer.duration }; an.beats = findBeats(an); return an;
  }
  const at = (a, t) => { const i = (t - EARLY) * FPS - N / 2 / HOP, k = Math.floor(i); return k < 0 || k + 1 >= a.length ? 0 : a[k] + (a[k + 1] - a[k]) * (i - k); };
  const timeOf = f => (f + N / 2 / HOP) / FPS + EARLY;

  function findBeats({ on, low, dur }) {
    const n = on.length, sig = smooth(on.map((v, i) => v + low[i]), 2), ac = lag => { let s = 0; const k = Math.floor(lag), r = lag - k; for (let i = 0; i + k + 1 < n; i++) s += sig[i] * (sig[i + k] * (1 - r) + sig[i + k + 1] * r); return s / Math.max(1, n - k); };
    // 1. 대강의 빠르기
    let best = 0, bpm = 120;
    for (let b = 70; b <= 190; b += .5) { const L = 60 / b * FPS, s = (ac(L) + .5 * ac(2 * L) + .5 * ac(4 * L)) * Math.exp(-.5 * (Math.log2(b / 125) / .7) ** 2); if (s > best) { best = s; bpm = b; } }
    // 2. 한 가지 빠르기로 곡 전체에 맞춰 보기
    const comb = (b, p) => { let s = 0, c = 0; for (let t = p; t < dur; t += 60 / b) { s += at(sig, t); c++; } return s / Math.max(1, c); };
    const power = b => { let r = 0, i = 0, r2 = 0, i2 = 0; const w = 2 * Math.PI * b / 60 / FPS; for (let k = 0; k < n; k++) { r += sig[k] * Math.cos(w * k); i += sig[k] * Math.sin(w * k); r2 += sig[k] * Math.cos(2 * w * k); i2 += sig[k] * Math.sin(2 * w * k); } return Math.hypot(r, i) + Math.hypot(r2, i2); };
    let top = 0, fine = bpm; for (let b = bpm * .985; b <= bpm * 1.015; b += .04) { const s = power(b); if (s > top) { top = s; fine = b; } }
    const phase = b => { let bs = -1, bp = 0; for (let p = 0; p < 60 / b; p += .003) { const s = comb(b, p); if (s > bs) { bs = s; bp = p; } } return [bs, bp]; };
    let [sc, ph] = phase(fine); for (let b = fine - .04; b <= fine + .04; b += .01) { const [s, p] = phase(b); if (s > sc) { sc = s; ph = p; fine = b; } }
    { const r = Math.round(fine), [s, p] = phase(r); if (Math.abs(r - fine) < .08 && s > sc * .97) { fine = r; ph = p; sc = s; } }
    // 3. 빠르기가 흔들리는 곡이면 박자를 하나씩 따라간다
    const P = 60 / fine * FPS, score = new Float32Array(n), from = new Int32Array(n).fill(-1), lo = Math.round(P * .7), hi = Math.round(P * 1.4);
    for (let i = 0; i < n; i++) { let m = 0, j = -1; for (let l = lo; l <= hi && i - l >= 0; l++) { const s = score[i - l] - 60 * Math.log(l / P) ** 2; if (s > m) { m = s; j = i - l; } } score[i] = sig[i] + m; from[i] = j; }
    let e = n - 1; for (let i = Math.max(0, n - hi); i < n; i++) if (score[i] > score[e]) e = i;
    const track = []; for (let i = e; i >= 0; i = from[i]) track.push(timeOf(i)); track.reverse();
    const ts = track.length ? track.reduce((s, t) => s + at(sig, t), 0) / track.length : 0, gap = 60 / fine;
    let beats = [];
    if (ts > sc * 1.6 && track.length > 8) { // 고정 박자가 확실히 안 맞을 때만
      beats = track; while (beats[0] > gap) beats.unshift(beats[0] - gap); while (beats.at(-1) < dur) beats.push(beats.at(-1) + gap);
    } else for (let t = ph; t < dur + gap; t += gap) beats.push(t);
    return beats.map(t => Math.round(t * 1e4) / 1e4);
  }
  const bpmOf = beats => { const d = beats.slice(1).map((t, i) => t - beats[i]).sort((a, b) => a - b); return d.length ? 60 / d[d.length >> 1] : 0; };

  // 화살표 번호: 0 ↖, 1 ↗, 2 가운데, 3 ↙, 4 ↘
  const LEVEL = { easy: { rate: 1.3, div: 2, gap: .42, jump: 0 }, normal: { rate: 1.9, div: 2, gap: .22, jump: .06 }, hard: { rate: 3.6, div: 4, gap: .125, jump: .12 } };
  const JUMPS = [[3, 4], [0, 1], [0, 4], [1, 3]];
  function make(an, beats, level, start, end) {
    const L = LEVEL[level], slots = []; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let b = 0; b + 1 < beats.length; b++) for (let d = 0; d < L.div; d++) {
      const t = beats[b] + (beats[b + 1] - beats[b]) * d / L.div; if (t < start + .4 || t > end - .6) continue;
      let s = 0; for (let k = -.03; k <= .031; k += .006) s = Math.max(s, at(an.on, t + k) + .5 * at(an.low, t + k));
      slots.push({ t, bar: b >> 2, pos: (b % 4) * L.div + d, s, w: s * (d === 0 ? 1.5 : d * 2 === L.div ? 1.1 : .75), beat: d === 0, cen: at(an.cen, t + .04), loud: at(an.loud, t + .05) });
    }
    if (!slots.length) return [];
    const mid = a => a.slice().sort((x, y) => x - y)[a.length >> 1], ms = mid(slots.map(s => s.s)), ml = mid(slots.map(s => s.loud)) || 1, bars = new Map();
    for (const s of slots) { if (!bars.has(s.bar)) bars.set(s.bar, []); bars.get(s.bar).push(s); }
    let picked = []; 
    for (const list of bars.values()) {
      const len = list.length / L.div * 60 / bpmOf(beats), avg = list.reduce((a, s) => a + s.loud, 0) / list.length, k = Math.round(L.rate * len * Math.min(1.15, Math.max(.45, Math.sqrt(avg / ml)))), got = [];
      for (const s of list.slice().sort((a, b) => b.w - a.w)) { if (got.length >= k) break; if (s.s < ms * .35 || s.loud < ml * .08) continue; if (got.some(g => Math.abs(g.t - s.t) < L.gap - .01) || (picked.length && s.t - picked.at(-1).t < L.gap - .01)) continue; got.push(s); }
      got.sort((a, b) => a.t - b.t); picked.push(...got);
    }
    // 왼손과 오른손을 번갈아 쓰고, 같은 리듬이 가까이서 반복되면 같은 모양을 쓴다
    const strong = picked.map(s => s.s).sort((a, b) => b - a)[Math.floor(picked.length * L.jump * 1.6)] ?? Infinity, out = [], memo = new Map(); let hand = 0, last = -1, prevT = -9, prevC = 0, side = '';
    const byBar = new Map(); for (const s of picked) { if (!byBar.has(s.bar)) byBar.set(s.bar, []); byBar.get(s.bar).push(s); }
    for (const [bar, list] of byBar) {
      const key = (bar >> 3) + ':' + list.map(s => s.pos).join(), old = memo.get(key), shape = [];
      list.forEach((s, i) => {
        let set; const next = list[i + 1], room = Math.min(s.t - prevT, next ? next.t - s.t : 9) > .4;
        if (old && !(i === 0 && old[0].length === 1 && old[0][0] === last)) set = old[i];
        else if (L.jump && s.beat && room && s.s >= strong) set = JUMPS[Math.floor(rnd() * JUMPS.length)];
        else { const up = rnd() < .45 ? rnd() < .5 : s.cen > prevC * 1.04 ? true : s.cen < prevC * .96 ? false : rnd() < .5; let l = rnd() < .2 ? 2 : hand ? (up ? 1 : 4) : (up ? 0 : 3); if (l === last) l = l === 2 ? (hand ? 1 : 0) : hand ? 5 - l : 3 - l; set = [l]; }
        for (const l of set) out.push([Math.round(s.t * 1e4) / 1e4, l]); shape.push(set);
        last = set.length === 1 ? set[0] : -1; if (set.length === 1) hand = last === 0 || last === 3 ? 1 : last === 1 || last === 4 ? 0 : 1 - hand; prevT = s.t; prevC = s.cen;
      }); if (!old) memo.set(key, shape);
    }
    return out;
  }
  // 가장 가까운 격자. div는 한 박자를 몇 칸으로 나누는지
  function snap(beats, t, div) {
    if (beats.length < 2) return t; let lo = 0, hi = beats.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; beats[m] <= t ? lo = m : hi = m - 1; }
    const g = (beats[lo + 1] - beats[lo]) / div; return Math.round((beats[lo] + Math.round((t - beats[lo]) / g) * g) * 1e4) / 1e4;
  }
  return { analyze, make, snap, bpmOf };
})();
