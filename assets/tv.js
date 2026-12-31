// TV layer over Crosshare's own page. The page keeps running underneath: we read its grid and
// clues from the DOM, draw them large, and hand it ordinary key presses and clicks.
(() => {
  if (window.TV) return;
  const N = window.TVNative;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const tick = () => new Promise(r => setTimeout(r, 35));
  const letters = s => s.normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  const css = `
#tv{position:fixed;inset:0;z-index:2147483647;background:#0f1b2d;color:#fff;font-family:Roboto,Arial,sans-serif;padding:5vh 4vw;box-sizing:border-box;line-height:1.25}
#tv *{box-sizing:border-box}
#tv .play{display:flex;gap:3.5vw;height:82vh}
#tv .grid{display:grid;gap:.4vh;background:#0f1b2d;flex:none;align-self:flex-start}
#tv .c{position:relative;background:#fff;color:#111;display:flex;align-items:center;justify-content:center;font-weight:700;border-radius:.4vh}
#tv .c.b{background:#24364f}#tv .c.w{background:#a9d4ff}#tv .c.a{background:#ffd54a}
#tv .c.x{color:#c4161c;text-decoration:line-through}
#tv .c i{position:absolute;left:7%;top:3%;font-style:normal;font-weight:500;line-height:1}
#tv .c.o::after{content:'';position:absolute;inset:3%;border:.3vh solid #555;border-radius:50%}
#tv .side{flex:1;min-width:0;display:flex;flex-direction:column}
#tv .now{background:#1d3352;border-left:1vh solid #ffd54a;border-radius:1vh;padding:2vh 1.6vw;min-height:19vh;margin-bottom:2.5vh;display:flex;flex-direction:column;justify-content:center}
#tv .now b{color:#ffd54a;font-size:3.4vh;font-weight:700}
#tv .now div{font-size:5vh;font-weight:500}
#tv .now div.long{font-size:3.9vh}
#tv .lists{display:flex;gap:2vw;flex:1;min-height:0}
#tv .lists>div{flex:1;min-width:0;overflow:hidden;position:relative}
#tv h3{margin:0 0 1vh;font-size:3vh;color:#a9d4ff;font-weight:700}
#tv .cl{font-size:3.4vh;padding:.6vh .6vw;border-radius:.6vh;display:flex;gap:.7vw}
#tv .cl b{min-width:1.6vw}
#tv .cl.done{color:#8fa3bd}#tv .cl.cross{background:#24486f}#tv .cl.on{background:#ffd54a;color:#111}
#tv .foot{position:absolute;left:4vw;right:4vw;bottom:3.5vh;font-size:2.8vh;color:#c6d3e3;display:flex;justify-content:space-between;white-space:pre}
#tv .msg{position:absolute;left:50%;bottom:10vh;transform:translateX(-50%);background:#fff;color:#111;font-size:4.2vh;font-weight:600;padding:2vh 2.5vw;border-radius:1.5vh;max-width:80vw;text-align:center}
#tv .msg.mic{background:#c4161c;color:#fff}
#tv .full{position:absolute;inset:0;background:#0f1b2d;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:6vh 10vw}
#tv .full h1{font-size:8vh;margin:0 0 2vh;color:#fff}#tv .full p{font-size:4.2vh;margin:1vh 0;color:#c6d3e3}
#tv .full .go{margin-top:4vh;background:#ffd54a;color:#111;font-weight:700;font-size:4.6vh;padding:2vh 3vw;border-radius:1.2vh}
#tv .full .acts{display:flex;gap:2vw;margin-top:4vh}#tv .full .acts .go{margin:0}#tv .full .go.off{background:#1d3352;color:#fff}
#tv .menu{position:absolute;inset:0;background:rgba(8,15,26,.88);display:flex;align-items:center;justify-content:center}
#tv .box{background:#1d3352;border-radius:2vh;padding:3vh 2vw;width:46vw;max-height:88vh;overflow:hidden}
#tv .box h2{margin:0 0 1.5vh 1vw;font-size:4.4vh;color:#fff}
#tv .it{font-size:3.7vh;padding:1.1vh 1.2vw;border-radius:1vh;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#tv .it.on{background:#ffd54a;color:#111;font-weight:700}
#tv .it u{display:inline-block;width:2.6vw;text-decoration:none;font-weight:700;color:#7ddc9a}#tv .it.done{color:#8fa3bd}#tv .it.on,#tv .it.on u{color:#111}`;
  document.head.append(Object.assign(el('style'), { textContent: css }));
  const root = el('div'); root.id = 'tv'; document.body.append(root);
  const view = el('div'), over = el('div'), toast = el('div'); root.append(view, over, toast);

  // ---- which minis are finished ----
  // Crosshare keeps this device's plays in local storage; `f` is its own "finished" flag. We only read it.
  const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  function finishedIds() {
    const ids = new Set();
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith('plays/')) continue;
      const plays = (load(k) || {}).data || {};
      for (const id in plays) if (plays[id] && plays[id].f) ids.add(id);
    }
    return ids;
  }
  const idOf = u => (u.match(/\/crosswords\/([^/?#]+)/) || [])[1];
  const LAST = 'tv-last'; // the mini opened last: { id, y, m, d }
  const dayName = t => new Date(t.y, t.m - 1, t.d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const dayNum = t => t.y * 10000 + t.m * 100 + t.d;

  // ---- messages ----
  let toastTimer;
  function say(text, mic, keep) {
    clearTimeout(toastTimer); toast.replaceChildren();
    if (!text) return;
    toast.append(el('div', 'msg' + (mic ? ' mic' : ''), text));
    if (!keep) toastTimer = setTimeout(() => toast.replaceChildren(), 4500);
  }

  // ---- menus ----
  let menu = null;
  function openMenu(title, items, sel = 0) { menu = { title, items, sel }; drawMenu(); }
  function closeMenu() { menu = null; over.replaceChildren(); }
  function drawMenu() {
    const m = el('div', 'menu'), b = el('div', 'box'); b.append(el('h2', '', menu.title));
    const from = Math.max(0, Math.min(menu.sel - 4, menu.items.length - 10));
    menu.items.slice(from, from + 10).forEach(([text, , done], i) => {
      const x = el('div', 'it' + (done ? ' done' : '') + (from + i === menu.sel ? ' on' : ''));
      if (done !== undefined) x.append(el('u', '', done ? '✓' : ''));
      x.append(text); b.append(x);
    });
    m.append(b); over.replaceChildren(m);
  }
  function menuKey(k) {
    const n = menu.items.length;
    if (k === 'up') menu.sel = (menu.sel + n - 1) % n;
    else if (k === 'down') menu.sel = (menu.sel + 1) % n;
    else if (k === 'ok') { const f = menu.items[menu.sel][1]; closeMenu(); f(); return; }
    else if (k === 'back') { const f = menu.back; closeMenu(); if (f) f(); return; }
    drawMenu();
  }

  // ---- list of minis ----
  if (location.pathname.startsWith('/dailyminis')) {
    const seen = new Set(), finished = finishedIds();
    const days = $$('a[href*="/crosswords/"]').filter(a => /\d+\/\d+\/\d{4}/.test(a.textContent) && !seen.has(a.href) && seen.add(a.href)).map(a => {
      const [m, d, y] = a.textContent.match(/\d+\/\d+\/\d{4}/)[0].split('/').map(Number);
      return { y, m, d, id: idOf(a.href), path: new URL(a.href).pathname };
    }).sort((a, b) => dayNum(b) - dayNum(a));
    const play = t => { localStorage.setItem(LAST, JSON.stringify({ id: t.id, y: t.y, m: t.m, d: t.d })); N.open(t.path); };
    const olderLink = $$('a[href*="/dailyminis/"]').find(a => /older/i.test(a.textContent));
    const older = olderLink && new URL(olderLink.href).pathname;
    window.TV = { key: k => { if (menu) menuKey(k); else if (k === 'back') N.exit(); else if (k === 'ok') N.today(); }, text() {}, words() {}, voice() {}, partial() {} };
    if (!days.length) {
      const f = el('div', 'full'); f.append(el('h1', '', 'No mini found'), el('p', '', 'Crosshare may have changed its page. Press OK to try again.')); view.append(f); N.ready();
    } else if (location.hash === '#tv-today') play(days[0]);
    else if (location.hash === '#tv-prev') {
      // The newest unfinished mini from before the one opened last. Nothing left this month: look a month back.
      const last = load(LAST) || {}, from = last.y ? last : days.find(t => t.id === last.id);
      const t = days.find(t => !finished.has(t.id) && (!from || dayNum(t) < dayNum(from)));
      if (t) play(t);
      else if (older) N.open(older + '#tv-prev');
      else { const f = el('div', 'full'); f.append(el('h1', '', 'All done!'), el('p', '', 'There are no older minis left to play.'), el('div', 'go', 'Press OK for today\'s mini')); view.append(f); N.ready(); }
    } else {
      const items = days.map(t => [dayName(t), () => play(t), finished.has(t.id)]);
      if (older) items.push(['Older minis…', () => N.open(older + '#tv-list'), false]);
      openMenu('Pick a mini', items, Math.max(0, items.findIndex(i => !i[2]))); menu.back = N.today.bind(N); N.ready();
    }
    return;
  }

  // ---- reading the puzzle ----
  const cls = (e, re) => re.test(e.getAttribute('class') || '');
  function read() {
    const cells = $$('[data-row][data-col]').filter(e => !root.contains(e)).map(e => {
      const wrap = e.parentElement, body = e.children[1];
      return { e, r: +e.dataset.row, c: +e.dataset.col, block: !body,
        num: e.children[0] ? e.children[0].textContent.trim() : '', val: body ? body.lastElementChild.textContent.trim() : '',
        active: cls(wrap, /cellContainerActive/), word: cls(wrap, /cellContainerEntryCell/),
        wrong: !!(body && [...body.children].some(x => cls(x, /slash/))), circle: !!(body && [...body.children].some(x => cls(x, /circle/))),
        barR: cls(e, /barRight/), barB: cls(e, /barBottom/) };
    });
    const clues = $$('li[data-active]').filter(e => !root.contains(e)).map(e => {
      const d = e.querySelector('[role=button]'), outer = d && d.firstElementChild;
      const label = outer ? outer.children[0].textContent.trim() : '';
      return { e, label, num: label.replace(/\D/g, ''), dir: /D/i.test(label) ? 'D' : 'A', text: outer ? outer.children[1].textContent.trim() : '',
        on: e.dataset.active === 'true', cross: e.dataset.cross === 'true', done: e.dataset.dim === 'true' };
    });
    return { cells, clues, now: clues.find(c => c.on), at: cells.find(c => c.active) };
  }
  function entry(s) {
    if (!s.at || !s.now) return [];
    const get = (r, c) => s.cells.find(x => x.r === r && x.c === c && !x.block);
    const dr = s.now.dir === 'D' ? 1 : 0, dc = 1 - dr, bar = dr ? 'barB' : 'barR';
    let p = s.at, q;
    while ((q = get(p.r - dr, p.c - dc)) && !q[bar]) p = q;
    const out = [p];
    while (!p[bar] && (q = get(p.r + dr, p.c + dc))) { out.push(q); p = q; }
    return out;
  }
  const clickText = t => { const b = $$('button,a,[role=button],[role=menuitem]').find(e => !root.contains(e) && e.textContent.trim() === t); if (b) b.click(); return !!b; };
  const modalText = () => { const m = document.getElementById('modal'); return m ? m.innerText.trim() : ''; };
  // Crosshare inspects the event's target element, so the event has to start at an element, not at window.
  const press = (key, shiftKey = false) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));

  const last = load(LAST), opened = last && last.id === idOf(location.pathname) ? last : null;
  function previousDay() {
    if (!opened) localStorage.setItem(LAST, JSON.stringify({ id: idOf(location.pathname) })); // the list looks up its day
    N.open('/dailyminis' + (opened ? `/${opened.y}/${opened.m}` : '') + '#tv-prev');
  }

  let author = '', solvedSeen = false, winSel = 0;
  const title = document.title.split(' | ')[0];
  function phase() {
    const t = modalText();
    if (/almost there/i.test(t)) return 'wrong';
    if (/solved[\s\S]*\bin\b/i.test(t)) return 'solved';
    if (/checking for previous/i.test(t)) return 'loading';
    if ($$('#modal button').some(b => b.textContent.trim() === 'Begin Puzzle')) return 'begin';
    if ($$('#modal button').some(b => b.textContent.trim() === 'Resume')) return 'paused';
    return document.querySelector('[data-row][data-col]') ? 'play' : 'loading';
  }

  const WIN = [['Previous day', previousDay], ['See the grid', () => { solvedSeen = true; drawn = ''; draw(); }]];

  // ---- drawing ----
  let drawn = '', readySent = false;
  function draw() {
    const ph = phase(), s = read();
    const by = modalText().replace(title, '').match(/\bBy\s+(?:guest constructor\s+)?(.+?)\s*(?:·|\bFollow|$)/m); if (by) author = by[1].trim();
    const clock = $$('button').map(b => b.textContent.trim()).find(t => /^\d*:?\d+:\d\d$/.test(t)) || '';
    const sig = JSON.stringify([ph, winSel, author, clock, s.cells.map(c => [c.val, c.active, c.word, c.wrong]), s.clues.map(c => [c.on, c.cross, c.done, c.text])]);
    if (sig === drawn) return; drawn = sig;
    if (ph === 'loading') return;
    if (!readySent) { readySent = true; N.ready(); }
    if (ph === 'begin' || ph === 'paused' || ph === 'wrong' || (ph === 'solved' && !solvedSeen)) {
      const f = el('div', 'full'), line = (h, p, go) => f.append(el('h1', '', h), ...p.filter(Boolean).map(x => el('p', '', x)), go.append ? go : el('div', 'go', go));
      if (ph === 'begin') line(title, [opened && dayName(opened), author && 'By ' + author, 'Daily mini from crosshare.org'], 'Press OK to start');
      if (ph === 'paused') line('Paused', [title], 'Press OK to keep playing');
      if (ph === 'wrong') line('Almost there!', ['The grid is full, but at least one letter is wrong.'], 'Press OK to keep trying');
      if (ph === 'solved') { const acts = el('div', 'acts'); WIN.forEach(([t], i) => acts.append(el('div', 'go' + (i === winSel ? '' : ' off'), t)));
        const m = modalText().match(/in\s+([\d:]+\S*(?:\s*\d+\s*\w+)*)/i); line('Solved!', [m ? 'Your time: ' + m[1] : '', title + (author ? ' by ' + author : '')], acts); }
      view.replaceChildren(f); return;
    }
    if (!s.cells.length) return;
    const rows = Math.max(...s.cells.map(c => c.r)) + 1, cols = Math.max(...s.cells.map(c => c.c)) + 1;
    const size = Math.min(82 / rows, 48 * innerWidth / innerHeight / cols);
    const play = el('div', 'play'), g = el('div', 'grid');
    g.style.gridTemplateColumns = `repeat(${cols},${size - .4}vh)`; g.style.gridAutoRows = `${size - .4}vh`;
    const word = new Set(entry(s));
    s.cells.sort((a, b) => a.r - b.r || a.c - b.c).forEach(c => {
      const d = el('div', 'c' + (c.block ? ' b' : c.active ? ' a' : word.has(c) ? ' w' : '') + (c.wrong ? ' x' : '') + (c.circle ? ' o' : ''));
      if (!c.block) { d.style.fontSize = `${size * .58 / Math.max(1, c.val.length * .7)}vh`; const i = el('i', '', c.num); i.style.fontSize = `${Math.max(2, size * .2)}vh`; d.append(i, c.val); }
      g.append(d);
    });
    const side = el('div', 'side'), now = el('div', 'now');
    if (s.now) now.append(el('b', '', `${s.now.num} ${s.now.dir === 'A' ? 'Across' : 'Down'} · ${word.size} letters`), el('div', s.now.text.length > 70 ? 'long' : '', s.now.text));
    const lists = el('div', 'lists');
    for (const [d, name] of [['A', 'Across'], ['D', 'Down']]) {
      const l = el('div'), inner = el('div'); inner.append(el('h3', '', name));
      s.clues.filter(c => c.dir === d).forEach(c => { const x = el('div', 'cl' + (c.on ? ' on' : c.cross ? ' cross' : c.done ? ' done' : '')); x.append(el('b', '', c.num), el('span', '', c.text)); inner.append(x); });
      l.append(inner); lists.append(l);
    }
    side.append(now, lists); play.append(g, side);
    const foot = el('div', 'foot');
    foot.append(el('span', '', ph === 'solved' ? 'Solved!  Back: menu' : 'OK: speak    Hold OK: type    Arrows: move    Back: menu'), el('span', '', `crosshare.org${clock ? '   ' + clock : ''}`));
    view.replaceChildren(play, foot);
    for (const l of lists.children) {
      const on = l.querySelector('.on,.cross'), inner = l.firstChild, spare = inner.offsetHeight - l.clientHeight;
      if (on && spare > 0) inner.style.transform = `translateY(${-Math.min(spare, Math.max(0, on.offsetTop + on.offsetHeight / 2 - l.clientHeight / 2))}px)`;
    }
  }

  // ---- writing words ----
  let undo = null, busy = Promise.resolve();
  const queue = f => (busy = busy.then(f).catch(e => console.error('tv', e)));
  async function put(cells, vals) {
    for (let i = 0; i < cells.length; i++) {
      const { r, c } = cells[i];
      let now = read().at;
      if (!now || now.r !== r || now.c !== c) { document.querySelector(`[data-row="${r}"][data-col="${c}"]`).click(); await tick(); }
      press(vals[i] ? vals[i] : 'Delete'); await tick();
    }
  }
  const snapshot = s => ({ dir: s.now.dir, cells: entry(s).map(c => ({ r: c.r, c: c.c, val: c.val })) });
  async function restore(u, vals) {
    await put(u.cells, vals);
    const { r, c } = u.cells[0], now = read();
    if (!now.at || now.at.r !== r || now.at.c !== c) { document.querySelector(`[data-row="${r}"][data-col="${c}"]`).click(); await tick(); }
    if (read().now && read().now.dir !== u.dir) press(' ');
  }
  function pick(list, cells) {
    const L = cells.length, opts = [];
    list.forEach((raw, i) => {
      opts.push([letters(raw), i]);
      const parts = raw.trim().split(/\s+/); if (parts.length > 1) parts.forEach(p => opts.push([letters(p), i + .5]));
    });
    const clash = w => cells.reduce((n, c, i) => n + (c.val && c.val !== w[i] ? 1 : 0), 0);
    return opts.filter(o => o[0].length === L).sort((a, b) => clash(a[0]) - clash(b[0]) || a[1] - b[1]).map(o => o[0])[0];
  }
  async function fill(list) {
    const s = read(), cells = entry(s); if (!cells.length) return;
    const one = letters(list[0]);
    if (one.length === 1 && cells.length > 1) { press(one); return; }
    const w = pick(list, cells);
    if (!w) { say(`"${list[0]}" does not fit. This answer has ${cells.length} letters.`); return; }
    undo = snapshot(s);
    const changed = cells.filter((c, i) => c.val && c.val !== w[i]).length, label = s.now.label;
    await put(cells, [...w]);
    if (phase() === 'play' && read().now && read().now.label === label) press('Tab');
    say(changed ? `${w} (changed ${changed} letter${changed > 1 ? 's' : ''})` : w);
  }
  async function viaMenu(top, item) { if (!clickText(top)) return say('Not available right now'); await tick(); await tick(); if (!clickText(item)) say('Not available right now'); }

  function mainMenu() {
    openMenu('Menu', [
      ['Keep playing', () => {}],
      ['Next clue', () => press('Tab')],
      ['Undo last word', () => undo ? queue(async () => { const u = undo; undo = null; await restore(u, u.cells.map(x => x.val)); }) : say('Nothing to undo')],
      ['Erase this word', () => queue(async () => { const s = read(); if (!s.now || !s.at) return; undo = snapshot(s); await restore(undo, undo.cells.map(() => '')); })],
      ['Check this word', () => queue(() => viaMenu('Check', 'Check Word'))],
      ['Reveal this word', () => queue(() => viaMenu('Reveal', 'Reveal Word'))],
      ['Previous day', previousDay],
      ['Today\'s mini', () => N.today()],
      ['Other days', () => N.list()],
      ['Exit', () => N.exit()],
    ]);
  }
  const ARROW = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', next: 'Tab', erase: 'Backspace' };
  const nowText = () => { const s = read(); return s.now ? `${s.now.num} ${s.now.dir === 'A' ? 'Across' : 'Down'} (${entry(s).length} letters): ${s.now.text}` : ''; };

  let typed = '', typedTimer;
  window.TV = {
    key(k) {
      if (menu) return menuKey(k);
      const ph = phase();
      if (k === 'back') return ph === 'begin' ? N.exit() : mainMenu();
      if (ph === 'begin') { if (k === 'ok') clickText('Begin Puzzle'); return; }
      if (ph === 'paused') { if (k === 'ok') clickText('Resume'); return; }
      if (ph === 'wrong') { if (k === 'ok') clickText('Keep Trying'); return; }
      if (ph === 'solved') {
        if (solvedSeen) return;
        if (k === 'ok') WIN[winSel][1]();
        else if (['left', 'right', 'up', 'down'].includes(k)) { winSel = 1 - winSel; draw(); }
        return;
      }
      if (k === 'ok' || k === 'mic') return N.listen();
      if (k === 'hold') return N.type(nowText());
      if (k === 'prev') return press('Tab', true);
      press(ARROW[k]);
    },
    // Letters from a keyboard or phone. The TV hands over a sent word one letter at a time, so letters that
    // arrive together are collected first. A word that fits the answer replaces it; anything else goes in by letter.
    text(t) {
      if (menu || phase() !== 'play') return;
      typed += letters(t);
      clearTimeout(typedTimer);
      typedTimer = setTimeout(() => {
        const w = typed; typed = '';
        queue(async () => {
          if (w.length > 1 && w.length >= entry(read()).length) return fill([w]); // too long: fill() says so
          for (const ch of w) { press(ch); await tick(); }
        });
      }, 250);
    },
    words(json) { if (phase() === 'play') queue(() => fill(JSON.parse(json))); },
    voice(v) {
      if (v === 'on') say('Listening… say the answer', true, true);
      else if (v === 'wait') say('One moment…', true, true);
      else if (v === 'nothing') say('I didn\'t hear a word. Press OK to try again.');
      else if (v === 'denied') say('The microphone is not allowed. Hold OK to type instead.');
      else if (v === 'none' || v.startsWith('error')) say(`Voice is not working (${v}). Hold OK to type instead.`);
      else say('');
    },
    partial(t) { say(t, true, true); },
  };
  // If the page is not what we expect, say so instead of leaving the loading screen up.
  const started = Date.now();
  let warned = false;
  function safeDraw() {
    try { draw(); } catch (e) { if (!warned) { warned = true; console.error('tv draw', e); } }
    if (readySent || Date.now() - started < 20000) return;
    readySent = true;
    const f = el('div', 'full');
    f.append(el('h1', '', 'Can\'t show this puzzle'), el('p', '', 'Crosshare may have changed its page, or the connection is slow.'), el('p', '', 'Press Back for the menu.'));
    view.replaceChildren(f); N.ready();
  }
  new MutationObserver(() => requestAnimationFrame(safeDraw)).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  setInterval(safeDraw, 1000);
  safeDraw();
})();
