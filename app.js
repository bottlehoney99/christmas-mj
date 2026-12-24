(() => {
  'use strict';

  // 처음 열었을 때 '받는 사람' 칸에 들어가는 이름
  const DEFAULT_NAME = 'MJ';

  const MAX_ITEMS = 24;
  const MAX_TEXT = 200;
  const MAX_NAME = 12;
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

  /* ---------- 저장과 링크 ---------- */

  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장이 막힌 브라우저 */ } },
  };
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join('');
  const cut = (value, max) => Array.from(String(value ?? '').normalize('NFC')).slice(0, max).join('');

  let tree = { id: newId(), to: DEFAULT_NAME, items: [], gone: [] };

  function readItem(row) {
    if (!Array.isArray(row)) return null;
    const [id, shape, from, text] = row;
    if (typeof id !== 'string' || !/^[a-z0-9]{1,12}$/.test(id)) return null;
    if (!Number.isInteger(shape) || !SHAPES[shape]) return null;
    const body = cut(text, MAX_TEXT);
    return body.trim() ? { id, shape, from: cut(from, MAX_NAME), text: body } : null;
  }
  const pack = (t) => [1, t.id, t.to, t.items.map((i) => [i.id, i.shape, i.from, i.text])];
  function unpack(data) {
    if (!Array.isArray(data) || data[0] !== 1 || !/^[a-z0-9]{1,12}$/.test(data[1]) || !Array.isArray(data[3])) return null;
    const seen = new Set();
    const items = data[3].slice(0, 200).map(readItem).filter((i) => i && !seen.has(i.id) && seen.add(i.id));
    return { id: data[1], to: cut(data[2], MAX_NAME), items };
  }

  const toB64 = (bytes) => {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const through = async (bytes, stream) =>
    new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

  async function encode(t) {
    const raw = new TextEncoder().encode(JSON.stringify(pack(t)));
    try { return 'z' + toB64(await through(raw, new CompressionStream('deflate-raw'))); }
    catch { return 'j' + toB64(raw); }
  }
  async function decode(s) {
    if (s.length > 100000) return null;
    try {
      let bytes = fromB64(s.slice(1));
      if (s[0] === 'z') bytes = await through(bytes, new DecompressionStream('deflate-raw'));
      return unpack(JSON.parse(new TextDecoder().decode(bytes)));
    } catch { return null; }
  }

  let url = location.href;
  let turn = 0;
  async function save() {
    const mine = ++turn;
    store.set('btree:' + tree.id, { data: pack(tree), gone: tree.gone });
    store.set('btree:last', tree.id);
    const code = await encode(tree);
    if (mine !== turn) return;
    url = location.href.split('#')[0] + '#t=' + code;
    try { history.replaceState(null, '', url); } catch { /* 미리보기 화면 등 */ }
    $('link').value = url;
  }

  function loadLocal(id) {
    const saved = store.get('btree:' + id);
    const t = saved && unpack(saved.data);
    return t && { ...t, gone: Array.isArray(saved.gone) ? saved.gone : [] };
  }

  // 링크로 받은 트리가 이 브라우저에 이미 있으면 서로 없는 편지만 보탠다.
  async function load() {
    const code = /^#t=([zj][\w-]+)$/.exec(location.hash)?.[1];
    if (!code) {
      if (location.hash.startsWith('#t=')) say('링크가 중간에 잘렸어요. 보낸 사람에게 다시 받아 주세요.', true);
      const last = loadLocal(store.get('btree:last'));
      if (last) tree = last;
      return;
    }
    const got = await decode(code);
    if (!got) {
      say('링크가 중간에 잘렸어요. 보낸 사람에게 다시 받아 주세요.', true);
      return;
    }
    const old = loadLocal(got.id);
    if (!old) { tree = { ...got, items: got.items.slice(0, MAX_ITEMS), gone: [] }; return; }
    const have = new Set([...old.items.map((i) => i.id), ...old.gone]);
    const added = got.items.filter((i) => !have.has(i.id));
    const all = [...old.items, ...added];
    tree = { id: got.id, to: got.to, items: all.slice(0, MAX_ITEMS), gone: old.gone };
    if (all.length > MAX_ITEMS) say(`장식은 ${MAX_ITEMS}개까지 걸려서 ${all.length - MAX_ITEMS}개는 빠졌어요.`, true);
    else if (added.length && old.items.length) say(`새 편지 ${added.length}통을 이 트리에 더했어요.`);
  }

  /* ---------- 화면 ---------- */

  function say(text, bad = false) {
    $('status').textContent = text;
    $('status').classList.toggle('bad', bad);
  }

  function showName() {
    const name = tree.to.trim();
    $('title-name').textContent = name;
    document.title = name ? `${name} 생일 축하해` : '생일 축하 트리';
  }

  function onPress(node, run) {
    node.addEventListener('click', run);
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); }
    });
  }

  function draw(newest) {
    const box = $('ornaments');
    box.textContent = '';
    tree.items.forEach((item, i) => {
      const [x, y] = SPOTS[i];
      const g = document.createElementNS(SVG, 'g');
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
      onPress(g, () => read(i));
      box.append(g);
    });
    const n = tree.items.length;
    $('tree-note').textContent = n
      ? `편지 ${n}통이 걸려 있어요. 장식을 눌러 읽어 보세요.`
      : '아직 걸린 편지가 없어요.';
  }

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
  $('to').addEventListener('input', () => {
    tree.to = cut($('to').value, MAX_NAME);
    showName();
    save();
  });
  // 이름 칸에서 엔터를 눌러 편지가 덜 쓴 채로 걸리는 일을 막는다.
  for (const id of ['to', 'from']) {
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  }

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = cut($('text').value.trim(), MAX_TEXT);
    if (!text) { say('메시지를 먼저 적어 주세요.', true); $('text').focus(); return; }
    if (tree.items.length >= MAX_ITEMS) { say(`장식은 ${MAX_ITEMS}개까지 걸 수 있어요.`, true); return; }
    const picked = $('shapes').querySelector('input:checked');
    const item = { id: newId(), shape: Number(picked.value), from: cut($('from').value.trim(), MAX_NAME), text };
    tree.items.push(item);
    draw(item.id);
    save();
    $('text').value = '';
    countText();
    say('트리에 걸었어요. 링크를 복사해서 보내 보세요.');
    const box = $('tree').getBoundingClientRect();
    if (box.bottom < innerHeight * 0.6) {
      $('tree').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' });
    }
  });

  /* ---------- 편지 읽기 ---------- */

  const reader = $('reader');
  let at = 0;
  let sure = false;

  function read(i) {
    at = i;
    sure = false;
    const item = tree.items[i];
    const name = tree.to.trim();
    $('r-shape').setAttribute('href', '#o-' + SHAPES[item.shape][0]);
    $('r-to').textContent = name ? `${name}에게` : '생일 축하해';
    $('r-text').textContent = item.text;
    $('r-from').textContent = item.from;
    $('r-pos').textContent = `${i + 1}/${tree.items.length}`;
    $('r-prev').disabled = i === 0;
    $('r-next').disabled = i === tree.items.length - 1;
    $('r-del').textContent = '트리에서 떼기';
    if (!reader.open) reader.showModal();
  }
  $('r-prev').addEventListener('click', () => read(at - 1));
  $('r-next').addEventListener('click', () => read(at + 1));
  $('r-close').addEventListener('click', () => reader.close());
  reader.addEventListener('click', (e) => {
    if (e.target !== reader) return;
    const b = reader.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) reader.close();
  });
  $('r-del').addEventListener('click', () => {
    if (!sure) { sure = true; $('r-del').textContent = '한 번 더 누르면 떼어 냅니다'; return; }
    const [item] = tree.items.splice(at, 1);
    tree.gone.push(item.id);
    reader.close();
    draw();
    save();
    say('편지를 떼어 냈어요.');
  });

  /* ---------- 보내기 ---------- */

  $('copy').addEventListener('click', async () => {
    await save();
    try {
      await navigator.clipboard.writeText(url);
      $('share-note').textContent = url.length > 1800
        ? '링크를 복사했어요. 편지가 많아 링크가 길어졌으니, 보낸 뒤 한 번 눌러서 잘 열리는지 확인해 주세요.'
        : '링크를 복사했어요. 편지를 더 걸면 링크도 새로 복사해 주세요.';
    } catch {
      $('link').hidden = false;
      $('link').select();
      $('share-note').textContent = '자동 복사가 막혀 있어요. 아래 링크를 직접 복사해 주세요.';
    }
  });
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    $('send').hidden = false;
    // 공유 창은 누른 직후에만 열리므로 미리 만들어 둔 링크를 쓴다.
    $('send').addEventListener('click', () => {
      navigator.share({ title: document.title, url }).catch(() => {});
    });
  }

  let resetSure = false;
  $('reset').addEventListener('click', () => {
    if (!resetSure) {
      resetSure = true;
      $('reset').textContent = '지금 트리는 링크로만 다시 열 수 있어요. 한 번 더 누르면 새로 시작합니다';
      return;
    }
    resetSure = false;
    $('reset').textContent = '새 트리로 시작하기';
    tree = { id: newId(), to: DEFAULT_NAME, items: [], gone: [] };
    $('to').value = tree.to;
    showName();
    draw();
    save();
    say('새 트리를 세웠어요.');
  });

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

  async function start() {
    if (reader.open) reader.close();
    await load();
    $('to').value = tree.to;
    showName();
    draw();
    await save();
  }
  addEventListener('hashchange', start);
  start();
})();
