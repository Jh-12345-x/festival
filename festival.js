// 게임 기록을 모으는 공용 코드. 메인 사이트와 모든 게임 페이지가 같이 쓴다.
// 기록은 먼저 이 노트북에 저장하고, Firebase 주소가 있으면 올린다. 인터넷이 끊기면 다시 연결됐을 때 올린다.
(() => {
  const KEY = 'festival-scores-v2', DB = (window.FESTIVAL && window.FESTIVAL.db || '').trim();
  const game = document.currentScript.dataset.game;
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const load = () => { const l = read(KEY); return Array.isArray(l) ? l : []; };
  const store = l => write(KEY, l);
  const url = (path, q = {}) => { const u = new URL(DB); u.pathname = '/' + path + '.json'; for (const k in q) u.searchParams.set(k, q[k]); return u; };

  // 학번은 공개 순위에 110**로만 나간다. p는 같은 사람의 기록을 묶는 값이고, 전체 학번은 아무도 읽을 수 없는 private에만 저장한다
  const valid = sid => /^[0-9]{5}$/.test(sid), mask = sid => sid.slice(0, 3) + '**';
  async function person(sid) {
    const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(sid), 'PBKDF2', false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode('festival-b08cf'), iterations: 300000 }, k, 64);
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  }

  // 기록 하나: g 게임, id 고유 번호, sid 학번, v 값(자동차는 초, FPS는 1승), at 시각, up 올렸는지
  async function submit(g, sid, v, at = Date.now(), id = at.toString(36) + '-' + Math.random().toString(36).slice(2, 8)) {
    if (!valid(sid) || !Number.isFinite(v)) return;
    const p = await person(sid), l = load(); if (l.some(e => e.g === g && e.id === id)) return;
    l.push({ g, id, sid, p, n: mask(sid), v, at, up: 0 }); store(l); push();
  }
  let busy = false;
  async function push() {
    if (!DB || busy) return; busy = true;
    try {
      for (const e of load().filter(e => !e.up)) {
        const r = await fetch(url(''), { method: 'PATCH', body: JSON.stringify({
          [`scores/${e.g}/${e.id}`]: { n: e.n, p: e.p, v: e.v, at: e.at, s: { '.sv': 'timestamp' } },
          [`private/${e.g}/${e.id}`]: { sid: e.sid, v: e.v, at: e.at },
        }) });
        // 거절됐는데 이미 올라가 있으면 지난번에 응답만 못 받은 것이다
        let up = r.ok ? 1 : 0;
        if (!up && (r.status === 401 || r.status === 403)) { const g = await fetch(url(`scores/${e.g}/${e.id}`)); if (g.ok) up = await g.json() ? 1 : -1; }
        if (up) store(load().map(x => x.g === e.g && x.id === e.id ? { ...x, sid: undefined, up } : x));
      }
    } catch {} finally { busy = false; }
  }
  window.Festival = { DB, load, url, submit, push };
  push(); setInterval(push, 15000); addEventListener('online', push);
  if (!game) return;

  // 여기부터는 게임 페이지에서만
  // 입장 등록을 안 한 학번인지. 확인이 안 되면 게임을 막지 않는다
  async function missing(v) { if (!DB) return false; try { const r = await fetch(url(`raffle/entries/${v}/at`), { signal: AbortSignal.timeout(2500) }); return r.ok && await r.json() === null; } catch { return false; } }
  let sid = '', gate;
  const $ = id => document.getElementById(id);
  const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  function ask() {
    let warned = ''; const old = sid, go = s => { sid = s; gate.remove(); gate = null; document.activeElement?.blur(); };
    const input = make('input', { type: 'text', id: 'fest-sid', inputMode: 'numeric', maxLength: 5, autocomplete: 'off', placeholder: '예: 11011' });
    const msg = make('p', { id: 'fest-msg' }); msg.setAttribute('role', 'alert');
    const start = make('button', { textContent: '게임 시작하기' });
    const form = make('form', { noValidate: true, onsubmit: async e => {
      e.preventDefault(); const v = input.value.trim(); if (start.disabled) return;
      if (!valid(v)) { msg.textContent = '학번은 숫자 5자리로 적어주세요.'; input.focus(); return; }
      if (warned !== v) { start.disabled = true; const no = await missing(v); start.disabled = false; if (no) { warned = v; msg.textContent = '아직 입장 등록이 안 된 학번이에요. 학번이 맞으면 한 번 더 눌러주세요.'; return; } }
      go(v);
    } },
      make('label', { htmlFor: 'fest-sid', textContent: '학번을 입력해주세요' }), make('small', { textContent: '게임이 끝나면 이 학번으로 기록이 저장돼요. 순위에는 110**처럼 일부만 보여요.' }), input, msg, start);
    if (old) form.append(make('button', { type: 'button', className: 'keep', textContent: `${mask(old)}로 계속하기`, onclick: () => go(old) }));
    form.append(make('a', { href: '../games/index.html', textContent: '게임 목록으로' }));
    gate?.remove(); gate = make('div', { id: 'fest-gate' }, form); gate.setAttribute('role', 'dialog'); gate.setAttribute('aria-modal', 'true'); document.body.append(gate); input.focus();
  }
  // 학번을 적는 동안에는 뒤에 있는 게임이 키를 받지 않게 한다
  addEventListener('keydown', e => { if (gate) e.stopImmediatePropagation(); }, true);
  for (const t of ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointermove', 'pointerup']) addEventListener(t, e => { if (gate) e.stopImmediatePropagation(); }, { capture: true, passive: true });

  addEventListener('DOMContentLoaded', () => {
    document.head.append(make('style', { textContent: `#fest-home{position:fixed;left:20px;top:18px;z-index:5;color:#fff;background:rgba(0,0,0,.62);padding:9px 16px;border-radius:6px;font-weight:700;font-size:15px;text-decoration:none}#fest-home:hover{background:#000}
#fest-gate{position:fixed;inset:0;z-index:50;display:flex;padding:16px max(16px,env(safe-area-inset-right)) 16px max(16px,env(safe-area-inset-left));overflow:auto;touch-action:auto;user-select:auto;-webkit-user-select:auto;background:rgba(8,10,14,.78);color:#121315;text-align:left;word-break:keep-all}
#fest-gate form{width:min(400px,100%);background:#fff;border-radius:24px;padding:28px;display:grid;gap:12px;margin:auto}
#fest-gate label{font-size:26px;font-weight:900;line-height:1.2;letter-spacing:-.03em}#fest-gate small{font-size:15px;line-height:1.5;color:#4a4d55}
#fest-gate input{font:800 34px/1.2 inherit;font-size:34px;font-weight:800;font-family:inherit;width:100%;min-width:0;padding:12px 16px;border:2px solid #9a9ea8;border-radius:12px;background:#fff;color:#121315;letter-spacing:.06em}#fest-gate input::placeholder{color:#8b8f99;font-weight:500}
#fest-gate p{margin:0;color:#b5141b;font-size:15px;font-weight:700}#fest-gate p:empty{display:none}
#fest-gate button{font:inherit;font-size:18px;font-weight:800;min-width:0;border:0;border-radius:12px;padding:14px;background:#121315;color:#fff;cursor:pointer;filter:none}#fest-gate button::before,#fest-gate button::after{content:none}#fest-gate button:hover{background:#3a3d44}#fest-gate .keep{background:#e9eaec;color:#121315}#fest-gate .keep:hover{background:#d8dade}
#fest-gate a{color:#4a4d55;font-size:15px;text-align:center;padding:6px}#fest-gate :focus-visible{outline:3px solid #1a73ff;outline-offset:2px}
@media(max-width:700px),(max-height:480px){#fest-home{left:max(10px,env(safe-area-inset-left));top:max(10px,env(safe-area-inset-top));padding:8px 12px;font-size:14px}#fest-home span{display:none}}
@media(max-height:480px){#fest-gate form{gap:8px;padding:16px 22px;width:min(520px,100%)}#fest-gate label{font-size:20px}#fest-gate input{font-size:24px;padding:7px 14px}#fest-gate button{padding:10px;font-size:16px}#fest-gate a{padding:2px}}` }));
    const menu = $('menu'), hud = $('hud'), end = $(game === 'race' ? 'done' : 'over'); if (!menu || !hud || !end) return;
    menu.append(make('a', { id: 'fest-home', href: '../games/index.html' }, '← ', make('span', { textContent: '게임 ' }), '목록', make('span', { textContent: '과 순위' })));
    const note = make('p', { className: 'sub', hidden: true }); note.setAttribute('role', 'status'); if (game === 'fps') end.querySelector('button').before(note);

    // 한 판을 하고 처음 화면으로 돌아오면 다음 사람일 수 있으니 학번을 다시 묻는다
    let played = false, ended = !end.hidden;
    const look = () => {
      if (!hud.hidden) played = true;
      if (end.hidden === ended) { ended = !end.hidden; if (ended) played = true, ({ race, fps })[game](end, note); }
      if (!menu.hidden && played) { played = false; ask(); }
    };
    const watch = new MutationObserver(look); for (const e of [menu, hud, end]) watch.observe(e, { attributes: true, attributeFilter: ['hidden'] });
    ask();
  });

  // 자동차: 이름 칸을 대신 채워 등록한다. 게임 안의 순위표에도 가린 학번만 남는다
  function race() {
    const board = () => read('apex-ta-v2')?.board || [], had = new Set(board().map(e => e.id)); $('name').value = mask(sid); $('nameform').requestSubmit();
    for (const e of board()) if (!had.has(e.id)) submit('race', sid, Math.floor(e.t * 1000 + 1e-6) / 1000, e.id);
  }
  // FPS: 친구와의 경기에서 이긴 쪽만 1승을 올린다
  function fps(end, note) {
    const win = end.dataset.w === '1' && $('foeName').textContent !== '컴퓨터'; note.hidden = !win; if (!win) return;
    note.textContent = `${mask(sid)} 학번으로 1승을 저장했어요.`; submit('fps', sid, 1);
  }
})();
