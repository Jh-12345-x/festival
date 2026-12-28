// 게임 기록을 모으는 공용 코드. 메인 사이트와 모든 게임 페이지가 같이 쓴다.
// 기록은 먼저 이 노트북에 저장하고, Firebase 주소가 있으면 올린다. 인터넷이 끊기면 다시 연결됐을 때 올린다.
(() => {
  const KEY = 'festival-scores-v1', DB = (window.FESTIVAL && window.FESTIVAL.db || '').trim();
  const game = document.currentScript.dataset.game;
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const load = () => { const l = read(KEY); return Array.isArray(l) ? l : []; };
  const store = l => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {} };
  const url = (path, q = {}) => { const u = new URL(DB); u.pathname = '/' + path + '.json'; for (const k in q) u.searchParams.set(k, q[k]); return u; };
  const clean = n => String(n).replace(/\s+/g, ' ').trim().slice(0, 10);

  // 기록 하나: g 게임, id 고유 번호, n 이름, v 값(자동차는 초, FPS는 1승), at 시각, up 올렸는지
  function submit(g, n, v, at = Date.now(), id = at.toString(36) + '-' + Math.random().toString(36).slice(2, 8)) {
    const l = load(); n = clean(n);
    if (!n || !Number.isFinite(v) || l.some(e => e.g === g && e.id === id)) return;
    l.push({ g, id, n, v, at, up: 0 }); store(l); push();
  }
  let busy = false;
  async function push() {
    if (!DB || busy) return; busy = true;
    try {
      for (const e of load().filter(e => !e.up)) {
        const u = url(`scores/${e.g}/${e.id}`);
        const r = await fetch(u, { method: 'PUT', body: JSON.stringify({ n: e.n, v: e.v, at: e.at, s: { '.sv': 'timestamp' } }) });
        // 거절됐는데 이미 올라가 있으면 지난번에 응답만 못 받은 것이다
        let up = r.ok ? 1 : 0;
        if (!up && (r.status === 401 || r.status === 403)) { const g = await fetch(u); if (g.ok) up = await g.json() ? 1 : -1; }
        if (up) store(load().map(x => x.g === e.g && x.id === e.id ? { ...x, up } : x));
      }
    } catch {} finally { busy = false; }
  }
  window.Festival = { DB, load, url, submit, push };
  push(); setInterval(push, 15000); addEventListener('online', push);
  if (!game) return;

  // 여기부터는 게임 페이지에서만
  addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    css.textContent = '#fest-home{position:fixed;left:20px;top:18px;z-index:5;color:#fff;background:rgba(0,0,0,.62);padding:9px 16px;border-radius:6px;font-weight:700;font-size:15px;text-decoration:none}#fest-home:hover{background:#000}#fest-form{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;align-items:center}#fest-form input{font:inherit;font-size:18px;width:210px;padding:11px 14px;color:#fff;background:rgba(7,16,24,.9);border:2px solid #2fe2ff}';
    document.head.append(css);
    const menu = document.getElementById('menu');
    if (menu) { const a = document.createElement('a'); a.id = 'fest-home'; a.href = '../index.html'; a.textContent = '← 게임 목록과 순위'; menu.append(a); }
    ({ race, fps })[game]?.();
  });

  // 자동차: 게임이 스스로 저장하는 순위표를 읽어 온다
  function race() {
    const sync = () => { const b = read('apex-ta-v2')?.board; if (!Array.isArray(b)) return; const have = new Set(load().filter(e => e.g === 'race').map(e => e.id)); for (const e of b) { const id = Number(e.id).toString(36) + '-' + Math.floor(e.t * 1000 + 1e-6).toString(36); if (!have.has(id)) submit('race', e.n, Math.floor(e.t * 1000 + 1e-6) / 1000, e.id, id); } };
    sync(); setInterval(sync, 1500); addEventListener('pagehide', sync);
  }
  // FPS: 친구와의 경기에서 이기면 결과 화면에 이름 칸을 띄운다
  function fps() {
    const over = document.getElementById('over'), foe = document.getElementById('foeName'); if (!over || !foe) return;
    const f = document.createElement('form'); f.id = 'fest-form'; f.hidden = true;
    f.innerHTML = '<input type="text" maxlength="10" placeholder="이름" aria-label="순위에 올릴 이름" autocomplete="off"><button>1승 등록</button>';
    const p = document.createElement('p'); p.className = 'sub'; p.hidden = true; p.setAttribute('role', 'status');
    over.querySelector('button').before(f, p); const input = f.firstChild; let was = true;
    f.onsubmit = e => { e.preventDefault(); const n = clean(input.value); if (!n) { input.focus(); return; } submit('fps', n, 1); f.hidden = true; p.hidden = false; p.textContent = `${n}님 1승을 순위에 올렸어요.`; };
    const look = () => { if (over.hidden === was) return; was = over.hidden; if (was) return; const win = over.dataset.w === '1' && foe.textContent !== '컴퓨터'; f.hidden = !win; p.hidden = !win; input.value = ''; p.textContent = '항상 같은 이름으로 적어야 승수가 쌓여요.'; if (win) input.focus(); };
    new MutationObserver(look).observe(over, { attributes: true, attributeFilter: ['hidden'] });
  }
})();
