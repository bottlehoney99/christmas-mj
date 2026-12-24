(() => {
  'use strict';

  // 생일인 사람 이름. 여기만 고치면 제목과 편지지가 함께 바뀐다.
  const NAME = 'MJ';

  // 편지 보관함(Supabase). 아래 키는 공개용이라 코드에 있어도 된다. 권한은 supabase.sql 참고.
  const API = 'https://bxydptizntolzhaonbgj.supabase.co/rest/v1/';
  const KEY = 'sb_publishable_hQkfigCuI2xF9rh6vqToBg_QY1QEpK7';

  const PER_TREE = 24;
  const MAX_TEXT = 200;
  const MAX_NAME = 12;
  const REFRESH = 20000;
  const SHAPES = [
    ['bauble', '방울'], ['star', '별'], ['bell', '종'],
    ['gift', '선물 상자'], ['cane', '지팡이 사탕'], ['sock', '양말'],
  ];
  // 장식이 걸리는 자리. 몇 개만 걸려도 한쪽으로 쏠리지 않게 순서를 섞어 두었다.
  const SPOTS = [
    [245, 420], [380, 512], [257, 706], [415, 652], [350, 362], [195, 566],
    [500, 706], [320, 262], [320, 512], [140, 706], [445, 566], [395, 420],
    [288, 652], [290, 362], [383, 706], [260, 512], [350, 566], [320, 420],
    [225, 652], [440, 706], [290, 566], [200, 706], [352, 652], [320, 706],
  ];

  const $ = (id) => document.getElementById(id);
  const SVG = 'http://www.w3.org/2000/svg';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));

  /* ---------- 이 브라우저에 남기는 것 ---------- */

  const memo = {};
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return memo[key] ?? null; } },
    set(key, value) { memo[key] = value; try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장이 막힌 브라우저 */ } },
  };
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const random = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => letters[b % 36]).join('');
  const cut = (value, max) => Array.from(String(value ?? '').normalize('NFC')).slice(0, max).join('');

  // 내가 건 편지를 뗄 때 쓰는 값
  function secret() {
    let s = store.get('bday:secret');
    if (typeof s !== 'string' || s.length < 16) { s = random(32); store.set('bday:secret', s); }
    return s;
  }
  const mine = () => new Set(Array.isArray(store.get('bday:mine')) ? store.get('bday:mine') : []);
  const setMine = (set) => store.set('bday:mine', [...set]);

  /* ---------- 편지 보관함 ---------- */

  async function call(path, body) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 20000);
    try {
      const res = await fetch(API + path, {
        method: body ? 'POST' : 'GET',
        headers: { apikey: KEY, ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
        cache: 'no-store',
        signal: stop.signal,
      });
      const text = await res.text();
      const data = text ? JSON.parse(text) : null;
      if (!res.ok) throw Object.assign(new Error(data?.message || String(res.status)), { refused: res.status < 500 });
      return data;
    } finally { clearTimeout(timer); }
  }
  const fetchAll = () => call('bday_letters?select=id,shape,sender,body&order=created_at.asc,id.asc&limit=1000');
  async function add(item) {
    const body = { p_id: item.id, p_shape: item.shape, p_sender: item.from, p_body: item.text, p_secret: secret() };
    // 같은 id 는 한 번만 저장되므로 연결이 끊기면 다시 보내도 된다.
    for (let left = 2; ; left--) {
      try { await call('rpc/bday_add', body); break; }
      catch (e) { if (e.refused || !left) throw e; await wait(2500); }
    }
    setMine(mine().add(item.id));
  }
  const why = (e) => ({
    full: '편지가 240통까지 꽉 찼어요.',
    busy: '지금 편지가 몰려 있어요. 1분쯤 뒤에 다시 걸어 주세요.',
  })[e.message] || '인터넷 연결이 불안정해서 걸지 못했어요. 쓴 글은 그대로 있으니 다시 눌러 주세요.';

  /* ---------- 예전 링크에 담긴 편지 ---------- */

  function readItem(row) {
    if (!Array.isArray(row)) return null;
    const [id, shape, from, text] = row;
    if (typeof id !== 'string' || !/^[a-z0-9]{6,12}$/.test(id)) return null;
    if (!Number.isInteger(shape) || !SHAPES[shape]) return null;
    const body = cut(text, MAX_TEXT);
    return body.trim() ? { id, shape, from: cut(from, MAX_NAME), text: body } : null;
  }
  const unpack = (data) => (Array.isArray(data) && data[0] === 1 && Array.isArray(data[3])
    ? data[3].slice(0, 200).map(readItem).filter(Boolean) : null);

  async function fromLink() {
    const code = /^#t=([zj][\w-]+)$/.exec(location.hash)?.[1];
    if (!code || code.length > 100000) return location.hash.startsWith('#t=') ? null : [];
    try {
      let bytes = Uint8Array.from(atob(code.slice(1).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      if (code[0] === 'z') {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      }
      return unpack(JSON.parse(new TextDecoder().decode(bytes)));
    } catch { return null; }
  }
  function fromBrowser() {
    const found = [];
    try {
      for (const key of Object.keys(localStorage)) {
        if (!/^btree:[a-z0-9]+$/.test(key) || key === 'btree:last') continue;
        const saved = store.get(key);
        const gone = new Set(Array.isArray(saved?.gone) ? saved.gone : []);
        found.push(...(unpack(saved?.data) || []).filter((i) => !gone.has(i.id)));
      }
    } catch { /* 저장이 막힌 브라우저 */ }
    return found;
  }
  function forgetOld() {
    try { Object.keys(localStorage).filter((k) => k.startsWith('btree:')).forEach((k) => localStorage.removeItem(k)); } catch { /* 저장이 막힌 브라우저 */ }
    history.replaceState(null, '', location.pathname + location.search);
  }

  /* ---------- 화면 ---------- */

  let saved = [];   // 사이트에 저장된 편지
  let old = [];     // 예전 링크에만 있는 편지
  let all = [];
  let page = 0;
  let ready = false;

  function say(text, bad = false) {
    $('status').textContent = text;
    $('status').classList.toggle('bad', bad);
  }

  function onPress(node, run) {
    node.addEventListener('click', run);
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); }
    });
  }

  function merge() {
    const have = new Set(saved.map((i) => i.id));
    old = old.filter((i) => !have.has(i.id) && have.add(i.id));
    all = [...saved, ...old];
  }

  function draw(newest) {
    const trees = Math.max(1, Math.ceil(all.length / PER_TREE));
    page = Math.min(page, trees - 1);
    const focused = document.activeElement?.dataset?.id;
    const box = $('ornaments');
    box.textContent = '';
    all.slice(page * PER_TREE, (page + 1) * PER_TREE).forEach((item, i) => {
      const [x, y] = SPOTS[i];
      const g = document.createElementNS(SVG, 'g');
      g.dataset.id = item.id;
      g.setAttribute('class', item.id === newest ? 'orn new' : 'orn');
      g.setAttribute('transform', `translate(${x - 30} ${y - 30})`);
      g.setAttribute('role', 'button');
      g.setAttribute('tabindex', '0');
      g.setAttribute('aria-label', item.from ? `${item.from}의 편지 읽기` : '편지 읽기');
      const hit = document.createElementNS(SVG, 'rect');
      hit.setAttribute('class', 'hit');
      for (const [k, v] of Object.entries({ x: -4, y: -2, width: 68, height: 66 })) hit.setAttribute(k, v);
      const body = document.createElementNS(SVG, 'g');
      body.setAttribute('class', 'body');
      const use = document.createElementNS(SVG, 'use');
      use.setAttribute('href', '#o-' + SHAPES[item.shape][0]);
      use.setAttribute('width', 60);
      use.setAttribute('height', 60);
      body.append(use);
      g.append(hit, body);
      onPress(g, () => read(item.id));
      box.append(g);
      if (item.id === focused) g.focus({ preventScroll: true });
    });
    if (ready || all.length) {
      $('tree-note').textContent = all.length
        ? `편지 ${all.length}통이 걸려 있어요. 장식을 눌러 읽어 보세요.`
        : '아직 걸린 편지가 없어요. 첫 편지를 걸어 주세요.';
    }
    $('pages').hidden = trees < 2;
    $('p-pos').textContent = `${page + 1}/${trees}`;
    $('p-prev').disabled = page === 0;
    $('p-next').disabled = page === trees - 1;
    $('move').hidden = !ready || !old.length;
    $('move-note').textContent = `편지 ${old.length}통은 예전 링크에만 있어서 다른 사람에게 안 보여요. 옮겨 걸면 이 사이트에 들어오는 사람 모두가 읽을 수 있습니다.`;
  }
  $('p-prev').addEventListener('click', () => { page--; draw(); });
  $('p-next').addEventListener('click', () => { page++; draw(); });

  SHAPES.forEach(([key, name], i) => {
    const label = document.createElement('label');
    label.title = name;
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'shape', value: i, checked: i === 0 });
    input.setAttribute('aria-label', name);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 64 64');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(SVG, 'use');
    use.setAttribute('href', '#o-' + key);
    svg.append(use);
    label.append(input, svg);
    $('shapes').append(label);
  });

  /* ---------- 편지 쓰기 ---------- */

  const countText = () => { $('count').textContent = Array.from($('text').value).length; };
  $('text').addEventListener('input', countText);
  // 이름 칸에서 엔터를 눌러 편지가 덜 쓴 채로 걸리는 일을 막는다.
  $('from').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });

  let draft = null;
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('hang').disabled) return;
    const text = cut($('text').value.trim(), MAX_TEXT);
    if (!text) { say('메시지를 먼저 적어 주세요.', true); $('text').focus(); return; }
    const shape = Number($('shapes').querySelector('input:checked').value);
    const from = cut($('from').value.trim(), MAX_NAME);
    // 실패한 뒤 같은 글을 다시 보내면 같은 id 를 써서 두 번 걸리지 않게 한다.
    const same = draft && draft.text === text && draft.from === from && draft.shape === shape;
    draft = same ? draft : { id: random(10), shape, from, text };
    const item = draft;
    $('hang').disabled = true;
    $('hang').textContent = '거는 중';
    say('');
    try {
      await add(item);
      draft = null;
      if (!saved.some((i) => i.id === item.id)) saved.push(item);
      ready = true;
      merge();
      page = Math.floor(all.findIndex((i) => i.id === item.id) / PER_TREE);
      draw(item.id);
      if (cut($('text').value.trim(), MAX_TEXT) === text) { $('text').value = ''; countText(); }
      say('트리에 걸었어요.');
      if ($('tree').getBoundingClientRect().bottom < innerHeight * 0.6) {
        $('tree').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' });
      }
    } catch (err) {
      say(why(err), true);
    } finally {
      $('hang').disabled = false;
      $('hang').textContent = '트리에 걸기';
      refresh();
    }
  });

  $('move-go').addEventListener('click', async () => {
    const go = $('move-go');
    go.disabled = true;
    const total = old.length;
    let done = 0;
    try {
      for (const item of [...old]) {
        go.textContent = `옮기는 중 ${done}/${total}`;
        await add(item);
        saved.push(item);
        done++;
      }
      merge();
      forgetOld();
      draw();
      say(`예전 편지 ${total}통을 옮겨 걸었어요.`);
    } catch (err) {
      merge();
      draw();
      $('move-note').textContent = err.message === 'busy' || err.message === 'full'
        ? why(err) : `${done}통까지 옮기고 연결이 끊겼어요. 다시 누르면 나머지를 옮깁니다.`;
    } finally {
      go.disabled = false;
      go.textContent = '이 트리에 옮겨 걸기';
      refresh();
    }
  });

  /* ---------- 편지 읽기 ---------- */

  const reader = $('reader');
  let now = null;
  let sure = false;

  function read(id) {
    const at = all.findIndex((i) => i.id === id);
    if (at < 0) { reader.close(); return; }
    now = id;
    sure = false;
    const item = all[at];
    $('r-shape').setAttribute('href', '#o-' + SHAPES[item.shape][0]);
    $('r-text').textContent = item.text;
    $('r-from').textContent = item.from;
    $('r-pos').textContent = `${at + 1}/${all.length}`;
    $('r-prev').disabled = at === 0;
    $('r-next').disabled = at === all.length - 1;
    $('r-del').hidden = !mine().has(id);
    $('r-del').disabled = false;
    $('r-del').textContent = '트리에서 떼기';
    if (page !== Math.floor(at / PER_TREE)) { page = Math.floor(at / PER_TREE); draw(); }
    if (!reader.open) reader.showModal();
  }
  const step = (by) => read(all[all.findIndex((i) => i.id === now) + by]?.id);
  $('r-prev').addEventListener('click', () => step(-1));
  $('r-next').addEventListener('click', () => step(1));
  $('r-close').addEventListener('click', () => reader.close());
  reader.addEventListener('click', (e) => {
    if (e.target !== reader) return;
    const b = reader.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) reader.close();
  });
  $('r-del').addEventListener('click', async () => {
    if (!sure) { sure = true; $('r-del').textContent = '한 번 더 누르면 떼어 냅니다'; return; }
    const id = now;
    $('r-del').disabled = true;
    $('r-del').textContent = '떼는 중';
    try {
      await call('rpc/bday_remove', { p_id: id, p_secret: secret() });
      const set = mine();
      set.delete(id);
      setMine(set);
      saved = saved.filter((i) => i.id !== id);
      merge();
      if (now === id) reader.close();
      draw();
      say('편지를 떼어 냈어요.');
      refresh();
    } catch {
      $('r-del').disabled = false;
      $('r-del').textContent = '연결이 끊겼어요. 다시 떼기';
    }
  });

  /* ---------- 주소 보내기 ---------- */

  const address = location.origin + location.pathname.replace(/index\.html$/, '');
  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address);
      $('copy').textContent = '복사했어요';
      setTimeout(() => { $('copy').textContent = '사이트 주소 복사'; }, 2500);
    } catch {
      $('link').value = address;
      $('link').hidden = false;
      $('link').select();
    }
  });
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    $('send').hidden = false;
    $('send').addEventListener('click', () => {
      navigator.share({ title: document.title, url: address }).catch(() => {});
    });
  }

  /* ---------- 촛불과 눈 ---------- */

  const candle = $('candle');
  onPress(candle, () => {
    const out = candle.classList.toggle('out');
    candle.setAttribute('aria-label', out ? '촛불 켜기' : '촛불 끄기');
    if (out) gust = 1;
  });

  let gust = 0;
  const canvas = $('snow');
  const pen = canvas.getContext('2d');
  let flakes = [];
  let wide = 0;
  let tall = 0;
  let ticking = false;

  function fit() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    wide = r.width; tall = r.height;
    canvas.width = Math.round(wide * dpr);
    canvas.height = Math.round(tall * dpr);
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.min(110, Math.round((wide * tall) / 14000));
    flakes = Array.from({ length: n }, () => ({
      x: Math.random() * wide, y: Math.random() * tall,
      r: 1.2 + Math.random() * 2.6, v: 14 + Math.random() * 26, p: Math.random() * 6.28,
    }));
    paint(0);
  }
  function paint(dt) {
    pen.clearRect(0, 0, wide, tall);
    pen.fillStyle = 'rgb(243 245 240 / .5)'; // 글자 획으로 보이지 않게 옅게
    pen.beginPath();
    for (const f of flakes) {
      f.p += dt;
      f.y += f.v * dt * (1 + gust * 5);
      f.x += Math.sin(f.p) * 9 * dt + gust * 160 * dt;
      if (f.y > tall + 6) { f.y = -6; f.x = Math.random() * wide; }
      if (f.x > wide + 6) f.x = -6;
      pen.moveTo(f.x + f.r, f.y);
      pen.arc(f.x, f.y, f.r, 0, 6.283);
    }
    pen.fill();
    gust = Math.max(0, gust - dt * 0.35);
  }
  let before = 0;
  function tick(now) {
    if (document.hidden || calm.matches) { ticking = false; return; }
    paint(Math.min(0.05, (now - before) / 1000));
    before = now;
    requestAnimationFrame(tick);
  }
  function startSnow() {
    if (ticking || calm.matches) return;
    ticking = true;
    before = performance.now();
    requestAnimationFrame(tick);
  }
  new ResizeObserver(fit).observe(canvas);
  document.addEventListener('visibilitychange', startSnow);
  calm.addEventListener('change', startSnow);
  startSnow();

  /* ---------- 시작 ---------- */

  $('title-name').textContent = NAME;
  $('to').textContent = NAME;
  $('r-to').textContent = `${NAME}에게`;
  document.title = `${NAME} 생일 축하해`;

  let timer = 0;
  let turn = 0;
  async function refresh() {
    clearTimeout(timer);
    const mineTurn = ++turn;
    let next = REFRESH;
    // 오래 쉰 보관함은 깨어나는 데 시간이 걸린다.
    const slow = ready ? 0 : setTimeout(() => {
      $('tree-note').textContent = '편지함이 잠들어 있다가 깨는 중이에요. 조금만 기다려 주세요.';
    }, 4000);
    try {
      const rows = await fetchAll();
      if (mineTurn !== turn || $('hang').disabled || $('move-go').disabled) return;
      const got = rows
        .filter((r) => SHAPES[r.shape])
        .map((r) => ({ id: r.id, shape: r.shape, from: r.sender, text: r.body }));
      const changed = !ready || got.map((i) => i.id).join() !== saved.map((i) => i.id).join();
      ready = true;
      if (changed && !reader.open) { saved = got; merge(); draw(); }
    } catch {
      next = 5000;
    } finally {
      clearTimeout(slow);
      if (mineTurn === turn && !document.hidden) timer = setTimeout(refresh, next);
    }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  async function openOld() {
    const link = await fromLink();
    if (link === null) say('예전 링크가 중간에 잘려서 그 안의 편지는 열지 못했어요.', true);
    old = [...(link || []), ...fromBrowser()];
    merge();
    draw();
  }
  addEventListener('hashchange', openOld);
  openOld().then(refresh);
})();
