(() => {
  const P = window.PHOTOS;
  const byId = Object.fromEntries(P.map(p => [p.id, p]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = s => document.querySelector(s);
  const titleCase = s => s.toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\bAve\b/g, 'Ave');

  /* ================= 1. THE DRIVE ================= */
  // street photos first, park after, with an overlap zone where the two shuffle together
  const street = P.filter(p => p.place === 'street');
  const park = P.filter(p => p.place === 'park');
  const OV = 12;
  const order = street.slice(0, street.length - OV);
  const a = street.slice(-OV), b = park.slice(0, OV);
  for (let i = 0; i < OV; i++) order.push(a[i], b[i]);
  order.push(...park.slice(OV));

  const N = order.length;
  const laneOf = i => [1, 2, 0][i % 3];
  const SPEED = [0.55, 1, 1.45];
  const lanes = [...document.querySelectorAll('.lane')];
  const els = order.map((p, i) => {
    const img = new Image();
    img.src = p.th; img.alt = ''; img.decoding = 'async'; img.loading = i < 12 ? 'eager' : 'lazy';
    img.style.aspectRatio = `${p.w} / ${p.h}`;
    lanes[laneOf(i)].appendChild(img);
    return img;
  });

  const drive = $('#drive'), stage = $('.stage'), titleBlock = $('.title-block'), dot = $('.route-dot'), dash = $('.dash');
  const route = $('.route-line'), endCard = $('#end-card');
  const dDay = $('#d-day'), dTime = $('#d-time'), dTemp = $('#d-temp'), dLoc = $('#d-loc'), dNote = $('#d-note');
  const START = 0.04, LEN = 0.9;
  const pOf = i => START + (i + 0.5) / N * LEN;
  let target = 0, p = 0, lastP = 0, vel = 0, cur = -1, typeTimer = null;
  const clamp01 = v => Math.min(1, Math.max(0, v));
  const spanPx = () => 15000 * (innerHeight / 900);

  function typeNote(text) {
    clearInterval(typeTimer);
    if (reduce) { dNote.textContent = text; return; }
    let k = 0; dNote.textContent = '';
    typeTimer = setInterval(() => {
      dNote.textContent = text.slice(0, ++k);
      if (k >= text.length) clearInterval(typeTimer);
    }, 28);
  }

  function setDash(i, arrived) {
    const ph = order[i];
    dash.style.setProperty('--dash-acc', ph.place === 'street' ? '#4f4f51' : '#4f5446');
    dDay.textContent = titleCase(ph.day);
    dTime.textContent = ph.time;
    dTemp.textContent = ph.temp;
    dLoc.textContent = titleCase(ph.loc);
    typeNote(arrived ? 'Trailhead parking lot. The road ends here.' : (i % 2 ? ph.cap : ph.note));
  }

  const goTable = () => $('#table').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  $('#to-table').onclick = goTable;
  $('#skip').onclick = goTable;

  // ---- input: sideways swipe, wheel, drag, keys, timeline ----
  const atTop = () => window.scrollY < 4;
  let lockUntil = 0;
  stage.addEventListener('wheel', e => {
    if (!atTop()) return;                         // page is scrolled into the table: behave normally
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (d > 0 && target >= 1) {                   // past the end: guide down to the table
      e.preventDefault();
      if (performance.now() > lockUntil) { lockUntil = performance.now() + 1200; goTable(); }
      return;
    }
    if (d < 0 && target <= 0) return;
    e.preventDefault();
    target = clamp01(target + d / spanPx() * 1.1);
  }, { passive: false });

  let drag = null;
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.dash, button, a')) return;
    drag = { x: e.clientX, t: target, id: e.pointerId, moved: false };
  });
  stage.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 6) { drag.moved = true; stage.setPointerCapture(e.pointerId); stage.classList.add('grabbing'); }
    if (drag.moved) target = clamp01(drag.t - dx / spanPx() * 1.6);
  });
  const endDrag = () => { drag = null; stage.classList.remove('grabbing'); };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  let scrub = false;
  const scrubTo = e => {
    const r = route.getBoundingClientRect();
    target = clamp01(START + clamp01((e.clientX - r.left) / r.width) * LEN);
    if ((e.clientX - r.left) / r.width > 0.97) target = 1;
  };
  route.addEventListener('pointerdown', e => { scrub = true; route.setPointerCapture(e.pointerId); scrubTo(e); e.preventDefault(); });
  route.addEventListener('pointermove', e => { if (scrub) scrubTo(e); });
  route.addEventListener('pointerup', () => { scrub = false; });
  route.addEventListener('pointercancel', () => { scrub = false; });
  route.addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowLeft: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (step) { e.preventDefault(); target = clamp01(target + step * LEN / N); }
    if (e.key === 'Home') { e.preventDefault(); target = 0; }
    if (e.key === 'End') { e.preventDefault(); target = 1; }
  });
  addEventListener('keydown', e => {
    if (!atTop() || !overlayHidden() || document.activeElement === route) return;
    if (e.key === 'ArrowRight') { target = clamp01(target + LEN / N); }
    if (e.key === 'ArrowLeft') { target = clamp01(target - LEN / N); }
  });
  const overlayHidden = () => $('#overlay').hidden;

  function frame() {
    const vh = innerHeight, vw = innerWidth;
    const r = drive.getBoundingClientRect();
    p += (target - p) * (reduce ? 1 : 0.14);
    if (Math.abs(target - p) < 0.00005) p = target;
    if (r.bottom > 0) {
      const span = spanPx();
      vel = vel * 0.8 + Math.abs(p - lastP) * span * 0.2;
      lastP = p;
      for (let i = 0; i < N; i++) {
        const L = laneOf(i);
        const x = vw * 0.5 + (pOf(i) - p) * span * SPEED[L];
        const el = els[i];
        if (x < -900 || x > vw + 200) { if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden'; continue; }
        el.style.visibility = 'visible';
        el.style.transform = `translate3d(${x - el.offsetWidth / 2}px,0,0) rotate(${((i * 37) % 7) - 3}deg)`;
      }
      if (!reduce) {
        lanes.forEach((ln, L) => {
          const bl = Math.min(14, vel * SPEED[L] / 9);
          ln.style.filter = bl > 0.4 ? `blur(${bl.toFixed(1)}px)` : 'none';
          ln.style.transform = `skewX(${(-Math.min(10, vel * SPEED[L] / 12)).toFixed(1)}deg)`;
        });
      }
      const t = clamp01((p - 0.3) / 0.3), sm = t * t * (3 - 2 * t);
      const mixc = (a, b) => '#' + a.map((v, k) => Math.round(v + (b[k] - v) * sm).toString(16).padStart(2, '0')).join('');
      stage.style.setProperty('--bg', mixc([0xd3, 0xd2, 0xce], [0xc9, 0xcc, 0xba]));
      dash.style.setProperty('--dot', mixc([0x72, 0x72, 0x74], [0x76, 0x79, 0x65]));
      titleBlock.style.opacity = Math.max(0, 1 - p / 0.035);
      titleBlock.style.pointerEvents = p > 0.03 ? 'none' : '';
      const rp = clamp01((p - START) / LEN);
      dot.style.left = (rp * 100) + '%';
      route.setAttribute('aria-valuenow', Math.round(rp * 100));
      const idx = Math.min(N - 1, Math.max(0, Math.round((p - START) / LEN * N - 0.5)));
      const arrived = p > START + LEN + 0.015;
      endCard.classList.toggle('on', arrived);
      const key = arrived ? -2 : idx;
      if (key !== cur) { cur = key; setDash(idx, arrived); }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ================= 2. THE TABLE ================= */
  const TAGS = [['signs', 'signs'], ['paths', 'paths'], ['people', 'people'], ['cars', 'cars'], ['exchange', 'exchange'],
    ['managed', 'management'], ['plants', 'plants'], ['water', 'water'], ['horizon', 'views'], ['texture', 'up close']];
  const surface = $('#surface'), world = $('#world'), count = $('#count');
  const WW = 3200, WH = 2300;
  let tag = null, split = false;

  const tagBox = $('#tags');
  TAGS.forEach(([k, label]) => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = label; btn.dataset.tag = k; btn.setAttribute('aria-pressed', 'false');
    btn.onclick = () => { tag = tag === k ? null : k; layout(); };
    tagBox.appendChild(btn);
  });

  const prints = P.map(p => {
    const d = document.createElement('div');
    d.className = 'print'; d.dataset.id = p.id; d.dataset.place = p.place;
    const w = 170 + Math.random() * 90;
    d.style.width = w + 'px';
    d.innerHTML = `<img src="${p.th}" alt="${p.cap.replace(/"/g, '&quot;')}" loading="lazy"><span class="stamp">${p.place}</span>`;
    d.tabIndex = 0;
    d.setAttribute('role', 'button');
    d.setAttribute('aria-label', `${p.cap} ${p.place === 'street' ? 'Chapman and Tustin' : 'Santiago Oaks'}. Open card.`);
    d.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCard(p.id); } });
    world.appendChild(d);
    return { p, d, w, h: w * p.h / p.w + 26, x: 0, y: 0, r: 0, sx: 0, sy: 0, sr: 0 };
  });
  const labels = ['street', 'park'].map(t => { const l = document.createElement('div'); l.className = 'pile-label'; l.textContent = t; world.appendChild(l); return l; });

  function scatter() {
    prints.forEach(o => {
      o.sx = 140 + Math.random() * (WW - 520);
      o.sy = 120 + Math.random() * (WH - 460);
      o.sr = Math.random() * 16 - 8;
      o.d.style.zIndex = Math.floor(Math.random() * 100);
    });
  }

  // pan
  let panX = 0, panY = 0;
  function clampPan() {
    const sw = surface.clientWidth, sh = surface.clientHeight;
    panX = Math.min(0, Math.max(sw - WW, panX));
    panY = Math.min(0, Math.max(sh - WH, panY));
    world.style.transform = `translate3d(${panX}px,${panY}px,0)`;
  }
  function centerPan() { panX = -(WW - surface.clientWidth) / 2; panY = -(WH - surface.clientHeight) / 2; clampPan(); }
  function viewCenter() { return { cx: -panX + surface.clientWidth / 2, cy: -panY + surface.clientHeight / 2 }; }

  function gather(list, cx, cy, maxW) {
    const n = list.length; if (!n) return;
    const maxH = surface.clientHeight - 70;
    let cols = 1, best = 0;
    for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c); const s = Math.min(210, maxW / c, maxH / r / 0.8); if (s > best) { best = s; cols = c; } }
    const cw = best, ch = cw * 0.8;
    const rows = Math.ceil(n / cols);
    const scale = Math.min(1, (cw * 1.08) / 210);
    list.forEach((o, k) => {
      const c = k % cols, r = Math.floor(k / cols);
      o.x = cx + (c - (cols - 1) / 2) * cw - o.w / 2 + (Math.random() * 16 - 8);
      o.y = cy + (r - (rows - 1) / 2) * ch - o.h / 2 + (Math.random() * 14 - 7);
      o.r = Math.random() * 10 - 5; o.s = Math.min(scale, cw * 1.1 / o.w);
      o.d.style.zIndex = 200 + k;
    });
  }
  const mix = arr => arr.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]);

  function layout() {
    const { cx, cy } = viewCenter();
    const vw = surface.clientWidth;
    const active = tag ? prints.filter(o => o.p.tags.includes(tag)) : prints;
    prints.forEach(o => { o.x = o.sx; o.y = o.sy; o.r = o.sr; o.s = 1; o.d.classList.toggle('dim', !!tag && !active.includes(o)); });
    labels.forEach(l => l.classList.remove('on'));
    if (split) {
      const s = active.filter(o => o.p.place === 'street'), k = active.filter(o => o.p.place === 'park');
      const half = Math.min(vw, 1600) / 2;
      gather(s, cx - half / 2, cy + 25, half - 60);
      gather(k, cx + half / 2, cy + 25, half - 60);
      labels[0].style.transform = `translate(${cx - half / 2 - 60}px,${cy - surface.clientHeight / 2 + 10}px)`;
      labels[1].style.transform = `translate(${cx + half / 2 - 40}px,${cy - surface.clientHeight / 2 + 10}px)`;
      labels.forEach(l => l.classList.add('on'));
    } else if (tag) {
      gather(mix(active), cx, cy, Math.min(vw, 1500) - 60);
    }
    prints.forEach(o => { o.d.style.transform = `translate(${o.x}px,${o.y}px) rotate(${o.r}deg) scale(${o.s})`; });

    tagBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tag === tag)));
    const bp = $('#by-place');
    bp.setAttribute('aria-pressed', String(split));
    bp.textContent = split ? 'Blend them again' : 'Split by place';
    const s = active.filter(o => o.p.place === 'street').length, k = active.length - s;
    const label = tag ? `Filed under ${TAGS.find(t => t[0] === tag)[1]}: ` : 'All prints: ';
    count.textContent = `${label}${active.length} photos. ${s} from Chapman & Tustin, ${k} from Santiago Oaks.`;
  }

  $('#shuffle').onclick = () => { tag = null; split = false; scatter(); layout(); };
  $('#by-place').onclick = () => { split = !split; layout(); };

  let down = null;
  surface.addEventListener('pointerdown', e => {
    down = { x: e.clientX, y: e.clientY, px: panX, py: panY, moved: false, target: e.target.closest('.print') };
    surface.setPointerCapture(e.pointerId);
  });
  surface.addEventListener('pointermove', e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.moved && Math.hypot(dx, dy) > 5) { down.moved = true; surface.classList.add('dragging'); }
    if (down.moved) { panX = down.px + dx; panY = down.py + dy; clampPan(); }
  });
  const up = () => {
    if (down && !down.moved && down.target) openCard(down.target.dataset.id);
    down = null; surface.classList.remove('dragging');
  };
  surface.addEventListener('pointerup', up);
  surface.addEventListener('pointercancel', () => { down = null; surface.classList.remove('dragging'); });
  surface.addEventListener('keydown', e => {
    const m = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (m && e.target === surface) { e.preventDefault(); panX += m[0]; panY += m[1]; clampPan(); }
  });
  addEventListener('resize', clampPan);

  scatter(); centerPan(); layout();

  /* ================= 3. THE CARD ================= */
  const overlay = $('#overlay'), card = $('#card');
  let curId = null, lastFocus = null;
  function fill(id) {
    const p = byId[id]; curId = id; card.dataset.place = p.place;
    $('#c-img').src = p.src; $('#c-img').alt = p.cap;
    $('#c-place').textContent = p.place;
    $('#c-no').textContent = `IMG_${p.id}`;
    $('#c-day').textContent = titleCase(p.day);
    $('#c-time').textContent = p.time;
    $('#c-temp').textContent = p.temp;
    $('#c-loc').textContent = titleCase(p.loc);
    $('#c-tags').textContent = p.tags.map(t => (TAGS.find(x => x[0] === t) || [t, t])[1]).join(', ');
    $('#c-cap').textContent = p.cap;
    $('#c-note').textContent = p.note;
  }
  function openCard(id) {
    lastFocus = document.activeElement;
    fill(id); card.classList.remove('flipped');
    overlay.hidden = false; document.body.style.overflow = 'hidden';
    $('#c-flip').focus();
  }
  function closeCard() { overlay.hidden = true; document.body.style.overflow = ''; if (lastFocus) lastFocus.focus(); }
  const spin = $('#spin');
  function swapTo(id) {
    if (reduce) { fill(id); return; }
    spin.classList.remove('swap'); void spin.offsetWidth; spin.classList.add('swap');
    setTimeout(() => fill(id), 350);
    setTimeout(() => spin.classList.remove('swap'), 720);
  }
  $('#c-flip').onclick = () => card.classList.toggle('flipped');
  $('#c-pair').onclick = () => swapTo(byId[curId].pair);
  $('#c-deal').onclick = () => swapTo(P[Math.floor(Math.random() * P.length)].id);
  $('#c-close').onclick = closeCard;
  overlay.addEventListener('click', e => { if (e.target === overlay) closeCard(); });
  card.addEventListener('click', () => card.classList.toggle('flipped'));
  addEventListener('keydown', e => {
    if (overlay.hidden) return;
    if (e.key === 'Escape') closeCard();
    if (e.key === 'Tab') {
      const f = [...overlay.querySelectorAll('button')];
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
})();
