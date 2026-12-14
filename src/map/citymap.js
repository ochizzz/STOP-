/* ============ Карта Бишкека ============
   Векторные данные OpenStreetMap (© участники OSM, ODbL), собранные tools/build-map.mjs.
   Рисуем сами, на Canvas2D, тайлами с кешем: плавно на слабых телефонах и полностью офлайн.
   Мир — метры от площади Ала-Тоо, ось Y вниз. */
import dataUrl from '../assets/map/bishkek.json?url';
import bldUrl from '../assets/map/buildings.bin?url';

/* ---------- стиль карты (токены map.* из docs/DESIGN.md) ---------- */
export const MAP_STYLE = {
  land: '#F2F1EC', outside: '#ECEBE6',
  industrial: '#E8E6E1', commercial: '#F1EDE6',
  green: ['#D8EACB', '#C9E2BA', '#DDE6D5', '#D3E8C7'],   // парк, лес, кладбище, стадион
  water: '#AFD3EC', waterLabel: '#4A7FA6',
  building: '#E2DFD8', buildingEdge: '#D2CEC5',
  rail: '#B8B5AE',
  casing: ['#D8A94A', '#DFC07A', '#D3CFC6', '#D3CFC6', '#DAD7CF', '#E0DDD6'],
  fill: ['#F6CF6B', '#FBE4A0', '#FFFFFF', '#FFFFFF', '#FFFFFF', '#FAF9F6'],
  low: ['#EBC25C', '#F0D589', '#FFFFFF', '#FFFFFF', '#FFFFFF', '#FFFFFF'],
  boundary: '#A9A3BC',
  label: '#4E4C47', labelHalo: 'rgba(255,255,255,.92)',
};
const S = MAP_STYLE;
// реальная ширина проезжей части по рангу, м
const ROAD_W = [26, 22, 16, 12, 8, 5];
const ROAD_MIN = [2.2, 1.9, 1.3, 1.0, .7, .5];
const ROAD_Z = [0, 0, 0, 1, 2, 4];       // с какого тайлового зума видна дорога
const LABEL_S = [.05, .05, .11, .22, .55, 1.2];  // с какого масштаба подписывать

const BASE = 1 / 64;        // px на метр при z = 0
const ZMAX = 8;
const TILE = 256;
const CELL = 600;           // ячейка пространственного индекса, м

/* ---------- загрузка и подготовка данных ---------- */
function decode(arr) {
  const n = arr.length >> 1, out = new Float32Array(arr.length);
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { x += arr[i * 2]; y += arr[i * 2 + 1]; out[i * 2] = x; out[i * 2 + 1] = y; }
  return out;
}
function bboxOf(rings) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of rings) for (let i = 0; i < c.length; i += 2) { const x = c[i], y = c[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}
class Grid {
  constructor(box) { this.x0 = box[0]; this.y0 = box[1]; this.nx = Math.ceil((box[2] - box[0]) / CELL) + 1; this.ny = Math.ceil((box[3] - box[1]) / CELL) + 1; this.cells = new Map(); this.items = []; }
  add(item) {
    const id = this.items.push(item) - 1, [a, b, c, d] = item.bb;
    const i0 = Math.max(0, Math.floor((a - this.x0) / CELL)), i1 = Math.min(this.nx - 1, Math.floor((c - this.x0) / CELL));
    const j0 = Math.max(0, Math.floor((b - this.y0) / CELL)), j1 = Math.min(this.ny - 1, Math.floor((d - this.y0) / CELL));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = j * this.nx + i; let l = this.cells.get(k); if (!l) this.cells.set(k, l = []); l.push(id); }
  }
  query(a, b, c, d, stamp) {
    const out = [];
    const i0 = Math.max(0, Math.floor((a - this.x0) / CELL)), i1 = Math.min(this.nx - 1, Math.floor((c - this.x0) / CELL));
    const j0 = Math.max(0, Math.floor((b - this.y0) / CELL)), j1 = Math.min(this.ny - 1, Math.floor((d - this.y0) / CELL));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.cells.get(j * this.nx + i); if (!l) continue;
      for (const id of l) { if (this.seen[id] === stamp) continue; this.seen[id] = stamp; const it = this.items[id], bb = it.bb; if (bb[2] >= a && bb[0] <= c && bb[3] >= b && bb[1] <= d) out.push(it); }
    }
    return out;
  }
  seal() { this.seen = new Uint32Array(this.items.length); }
}

async function loadData() {
  const raw = await (await fetch(dataUrl)).json();
  const L = {
    origin: raw.origin, box: raw.box, names: raw.names, attribution: raw.attribution,
    roads: new Grid(raw.box), areas: new Grid(raw.box), water: new Grid(raw.box), rail: new Grid(raw.box), bld: new Grid(raw.box),
    boundary: raw.boundary.map(decode), anchors: [],
  };
  for (const [kind, rings] of raw.landuse) { const r = rings.map(decode); L.areas.add({ t: 'land', kind, r, bb: bboxOf(r) }); }
  for (const [kind, rings] of raw.green) { const r = rings.map(decode); L.areas.add({ t: 'green', kind, r, bb: bboxOf(r) }); }
  for (const rings of raw.waterAreas) { const r = rings.map(decode); L.areas.add({ t: 'water', r, bb: bboxOf(r) }); }
  for (const [w, name, c] of raw.waterLines) { const p = decode(c); L.water.add({ w, name, p, bb: bboxOf([p]) }); }
  for (const c of raw.rail) { const p = decode(c); L.rail.add({ p, bb: bboxOf([p]) }); }
  for (const [rank, name, flags, c] of raw.roads) {
    const p = decode(c); L.roads.add({ rank, name, flags, p, bb: bboxOf([p]) });
    if (name >= 0 && rank <= 4) addAnchors(L.anchors, p, rank, name);
  }
  for (const w of raw.waterLines) if (w[1] >= 0 && w[0] >= 9) addAnchors(L.anchors, decode(w[2]), 2, w[1], true);
  L.areas.seal(); L.water.seal(); L.rail.seal(); L.roads.seal(); L.bld.seal();
  // сортируем подписи: важные дороги первыми
  L.anchors.sort((a, b) => a.rank - b.rank || b.len - a.len);
  return L;
}
// точки для подписей вдоль улицы: середины длинных прямых участков, не чаще чем раз в 380 м
function addAnchors(out, p, rank, name, water = false) {
  let acc = 260;
  for (let i = 2; i < p.length; i += 2) {
    const x0 = p[i - 2], y0 = p[i - 1], x1 = p[i], y1 = p[i + 1], len = Math.hypot(x1 - x0, y1 - y0);
    acc += len;
    if (len < 55 || acc < 380) continue;
    acc = 0;
    let a = Math.atan2(y1 - y0, x1 - x0); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
    out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, a, len, rank, name, water });
  }
}
async function loadBuildings(L) {
  const buf = await (await fetch(bldUrl)).arrayBuffer();
  const a = new Int16Array(buf);
  let i = 0;
  while (i < a.length) {
    const n = a[i++], c = new Float32Array(n * 2);
    let x = 0, y = 0;
    for (let k = 0; k < n; k++) { x += a[i++]; y += a[i++]; c[k * 2] = x; c[k * 2 + 1] = y; }
    L.bld.items.push({ r: [c], bb: bboxOf([c]) });
  }
  // индекс строим заново целиком (здания приходят после основной карты)
  const g = new Grid(L.box); for (const it of L.bld.items) g.add(it); g.seal(); L.bld = g;
}

/* ---------- рисование тайла ---------- */
function pathLine(ctx, p) { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); }
function pathRings(ctx, rings) { for (const c of rings) { ctx.moveTo(c[0], c[1]); for (let i = 2; i < c.length; i += 2) ctx.lineTo(c[i], c[i + 1]); ctx.closePath(); } }

function drawTile(L, canvas, z, tx, ty, dpr, stamp) {
  const ctx = canvas.getContext('2d');
  const s = BASE * 2 ** z, wsz = TILE / s;            // масштаб и размер тайла в метрах
  const x0 = tx * wsz, y0 = ty * wsz, x1 = x0 + wsz, y1 = y0 + wsz;
  const pad = 40 / s;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = S.land; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, -x0 * dpr * s, -y0 * dpr * s);
  const px = 1 / s;                                    // один CSS-пиксель в метрах
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // вне города — чуть темнее
  if (L.boundary.length) {
    ctx.beginPath(); ctx.rect(x0 - pad, y0 - pad, wsz + pad * 2, wsz + pad * 2); pathRings(ctx, L.boundary);
    ctx.fillStyle = S.outside; ctx.fill('evenodd');
  }
  // площади
  const areas = L.areas.query(x0 - pad, y0 - pad, x1 + pad, y1 + pad, stamp());
  for (const pass of ['land', 'green', 'water']) {
    for (const a of areas) {
      if (a.t !== pass) continue;
      const w = a.bb[2] - a.bb[0], h = a.bb[3] - a.bb[1];
      if (Math.max(w, h) * s < 1.5) continue;
      ctx.beginPath(); pathRings(ctx, a.r);
      ctx.fillStyle = pass === 'land' ? (a.kind ? S.commercial : S.industrial) : pass === 'green' ? S.green[a.kind] : S.water;
      ctx.fill('evenodd');
    }
  }
  // реки и каналы
  for (const w of L.water.query(x0 - pad, y0 - pad, x1 + pad, y1 + pad, stamp())) {
    if (w.w < 9 && z < 3) continue;
    ctx.beginPath(); pathLine(ctx, w.p);
    ctx.strokeStyle = S.water; ctx.lineWidth = Math.max(w.w, (w.w >= 9 ? 1.4 : .8) * px); ctx.stroke();
  }
  // здания
  if (z >= 4 && L.bld.items.length) {
    const blds = L.bld.query(x0, y0, x1, y1, stamp());
    ctx.beginPath(); for (const b of blds) pathRings(ctx, b.r);
    ctx.fillStyle = S.building; ctx.fill();
    if (z >= 6) { ctx.strokeStyle = S.buildingEdge; ctx.lineWidth = .8 * px; ctx.stroke(); }
  }
  // железная дорога
  if (z >= 1) {
    const rails = L.rail.query(x0 - pad, y0 - pad, x1 + pad, y1 + pad, stamp());
    ctx.beginPath(); for (const r of rails) pathLine(ctx, r.p);
    ctx.strokeStyle = S.rail; ctx.lineWidth = (z >= 4 ? 3 : 1.2) * px; ctx.stroke();
    if (z >= 4) { ctx.setLineDash([6 * px, 6 * px]); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1.4 * px; ctx.stroke(); ctx.setLineDash([]); }
  }
  // дороги: сначала обводки, потом заливки; от мелких к крупным
  const roads = L.roads.query(x0 - pad, y0 - pad, x1 + pad, y1 + pad, stamp());
  const width = r => Math.max(ROAD_W[r], ROAD_MIN[r] * px * (z >= 5 ? 1.4 : 1));
  const casing = z >= 3;
  for (let r = 5; r >= 0; r--) {
    if (z < ROAD_Z[r]) continue;
    const list = roads.filter(o => o.rank === r);
    if (!list.length) continue;
    ctx.beginPath(); for (const o of list) pathLine(ctx, o.p);
    if (casing && (r <= 3 || z >= 4)) { ctx.strokeStyle = S.casing[r]; ctx.lineWidth = width(r) + (r <= 1 ? 2.2 : 1.6) * px; ctx.stroke(); }
    ctx.strokeStyle = casing ? S.fill[r] : S.low[r]; ctx.lineWidth = width(r); ctx.stroke();
  }
  // граница города
  if (z <= 5) {
    ctx.beginPath(); for (const b of L.boundary) { ctx.moveTo(b[0], b[1]); for (let i = 2; i < b.length; i += 2) ctx.lineTo(b[i], b[i + 1]); ctx.closePath(); }
    ctx.setLineDash([5 * px, 4 * px]); ctx.strokeStyle = S.boundary; ctx.lineWidth = 1.3 * px; ctx.stroke(); ctx.setLineDash([]);
  }
}

/* =====================================================
   Компонент карты
   ===================================================== */
export function createCityMap(root) {
  root.classList.add('citymap');
  root.innerHTML = '<canvas class="cm-canvas"></canvas><div class="cm-pins"></div><div class="cm-attr">© OpenStreetMap</div>';
  const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d'), pinsEl = root.querySelector('.cm-pins');
  let L = null, W = 0, H = 0, dpr = Math.min(2, window.devicePixelRatio || 1);
  const view = { x: 0, y: 0, s: .08 };
  let minS = .02, maxS = 3.2;
  let raf = 0, running = false, anim = null;
  const tiles = new Map(); let tick = 0;
  let stampN = 1; const stamp = () => ++stampN;
  let pins = [], pinEls = new Map();
  const api = { onPin: null, onMove: null };
  const widths = new Map();

  const ready = loadData().then(d => {
    L = d;
    const [a, b, c, e] = L.box;
    view.x = 0; view.y = 0;
    resize(); fitBounds([a + 4000, b + 3000, c - 3000, e - 3000], 0);
    loadBuildings(L).then(() => { tiles.clear(); redraw(); });
  });

  function project(lat, lon) {
    const [la, lo] = L ? L.origin : [42.8746, 74.6122];
    return [(lon - lo) * Math.cos(la * Math.PI / 180) * 111320, -(lat - la) * 110574];
  }

  /* ---------- размеры и вид ---------- */
  function resize() {
    const r = root.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    if (L) { const [a, b, c, d] = L.box; minS = Math.max(W / (c - a), H / (d - b)) * .9; }
    clamp(); redraw();
  }
  function clamp() {
    view.s = Math.min(maxS, Math.max(minS, view.s));
    if (!L) return;
    const [a, b, c, d] = L.box, hw = W / 2 / view.s, hh = H / 2 / view.s;
    view.x = Math.min(c - Math.min(hw, (c - a) / 2), Math.max(a + Math.min(hw, (c - a) / 2), view.x));
    view.y = Math.min(d - Math.min(hh, (d - b) / 2), Math.max(b + Math.min(hh, (d - b) / 2), view.y));
  }
  function fitBounds([a, b, c, d], ms = 450, padPx = 60) {
    const s = Math.min((W - padPx * 2) / (c - a), (H - padPx * 2) / (d - b));
    flyTo((a + c) / 2, (b + d) / 2, s, ms);
  }
  function flyTo(x, y, s, ms = 450) {
    if (!ms) { view.x = x; view.y = y; view.s = s; clamp(); redraw(); return; }
    const from = { ...view }, t0 = performance.now();
    const to = { x, y, s: Math.min(maxS, Math.max(minS, s)) };
    anim = t => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      const ls = Math.log(from.s) + (Math.log(to.s) - Math.log(from.s)) * e;
      view.s = Math.exp(ls); view.x = from.x + (to.x - from.x) * e; view.y = from.y + (to.y - from.y) * e;
      clamp();
      if (k >= 1) anim = null;
    };
    redraw();
  }
  const toScreen = (x, y) => [(x - view.x) * view.s + W / 2, (y - view.y) * view.s + H / 2];
  const toWorld = (sx, sy) => [(sx - W / 2) / view.s + view.x, (sy - H / 2) / view.s + view.y];

  /* ---------- кадр ---------- */
  function redraw() { if (running && !raf) raf = requestAnimationFrame(frame); }
  function getTile(z, tx, ty) {
    const k = z + '/' + tx + '/' + ty; const t = tiles.get(k);
    if (t) t.used = tick;
    return t;
  }
  function frame(t) {
    raf = 0;
    if (!running || !L || !W) return;
    tick++;
    if (anim) anim(t);
    if (inertia) stepInertia();
    const zf = Math.log2(view.s / BASE);
    const z = Math.max(0, Math.min(ZMAX, Math.round(zf - .15)));
    const ts = BASE * 2 ** z, wsz = TILE / ts, k = view.s / ts;
    const [wx0, wy0] = toWorld(0, 0), [wx1, wy1] = toWorld(W, H);
    const tx0 = Math.floor(wx0 / wsz), tx1 = Math.floor(wx1 / wsz), ty0 = Math.floor(wy0 / wsz), ty1 = Math.floor(wy1 / wsz);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = S.outside; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    const tStart = performance.now(); let pending = 0;
    // от центра к краям — центр готов первым
    const order = [];
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) order.push([tx, ty]);
    const cx = (tx0 + tx1) / 2, cy = (ty0 + ty1) / 2;
    order.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
    for (const [tx, ty] of order) {
      let tile = getTile(z, tx, ty);
      if (!tile && performance.now() - tStart < 14) {
        const c = document.createElement('canvas'); c.width = c.height = TILE * dpr;
        drawTile(L, c, z, tx, ty, dpr, stamp);
        tile = { c, used: tick }; tiles.set(z + '/' + tx + '/' + ty, tile);
      }
      const [sx, sy] = toScreen(tx * wsz, ty * wsz), size = TILE * k;
      if (tile) { ctx.drawImage(tile.c, Math.floor(sx * dpr), Math.floor(sy * dpr), Math.ceil(size * dpr) + 1, Math.ceil(size * dpr) + 1); continue; }
      pending++;
      // пока тайл рисуется — показываем родителя
      for (let up = 1; up <= 3 && z - up >= 0; up++) {
        const pz = z - up, f = 2 ** up, p = getTile(pz, Math.floor(tx / f), Math.floor(ty / f));
        if (!p) continue;
        const sub = TILE * dpr / f, ox = (tx - Math.floor(tx / f) * f) * sub, oy = (ty - Math.floor(ty / f) * f) * sub;
        ctx.drawImage(p.c, ox, oy, sub, sub, Math.floor(sx * dpr), Math.floor(sy * dpr), Math.ceil(size * dpr) + 1, Math.ceil(size * dpr) + 1);
        break;
      }
    }
    // кеш: не больше 90 тайлов
    if (tiles.size > 90) {
      const arr = [...tiles.entries()].sort((a, b) => a[1].used - b[1].used);
      for (let i = 0; i < arr.length - 90; i++) tiles.delete(arr[i][0]);
    }
    drawLabels();
    placePins();
    if (api.onMove) api.onMove(view);
    if (pending || anim || inertia) redraw();
  }

  /* ---------- подписи ---------- */
  function drawLabels() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const placed = [], seen = new Map();
    const pad = 60;
    let n = 0;
    for (const a of L.anchors) {
      if (view.s < LABEL_S[a.rank]) continue;
      const [sx, sy] = toScreen(a.x, a.y);
      if (sx < -pad || sy < -pad || sx > W + pad || sy > H + pad) continue;
      const name = L.names[a.name];
      const fs = a.rank <= 1 ? 12 : 11;
      ctx.font = `${a.rank <= 1 ? 600 : 500} ${fs}px Inter, system-ui, sans-serif`;
      let w = widths.get(name + fs); if (w == null) { w = ctx.measureText(name).width; widths.set(name + fs, w); }
      if (a.len * view.s < w * .8) continue;
      // одно имя не чаще, чем раз в 260 px
      const prev = seen.get(name);
      if (prev && prev.some(([x, y]) => Math.hypot(x - sx, y - sy) < 260)) continue;
      const r = Math.max(w, fs) / 2 + 4;
      if (placed.some(([x, y, rr]) => Math.hypot(x - sx, y - sy) < r + rr)) continue;
      placed.push([sx, sy, r]);
      (seen.get(name) || seen.set(name, []).get(name)).push([sx, sy]);
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(a.a);
      ctx.strokeStyle = S.labelHalo; ctx.lineWidth = 3; ctx.strokeText(name, 0, 0);
      ctx.fillStyle = a.water ? S.waterLabel : S.label; ctx.fillText(name, 0, 0);
      ctx.restore();
      if (++n > 70) break;
    }
  }

  /* ---------- метки уровней (DOM) ---------- */
  function setPins(list) {
    pins = list;
    const keep = new Set(list.map(p => p.id));
    for (const [id, el] of pinEls) if (!keep.has(id)) { el.remove(); pinEls.delete(id); }
    for (const p of list) {
      let el = pinEls.get(p.id);
      if (!el) { el = document.createElement('button'); el.className = 'pin'; el.dataset.id = p.id; pinsEl.appendChild(el); pinEls.set(p.id, el); el.addEventListener('click', () => api.onPin && api.onPin(p.id)); }
      el.className = `pin ${p.kind}${p.group ? ' grp' : ''}`;
      el.innerHTML = p.html;
      el.disabled = p.kind === 'locked' && !p.group;
    }
    redraw();
  }
  function placePins() {
    const boxes = [];
    // крупные метки районов раздвигаем, чтобы не наезжали друг на друга
    const order = pins.map((p, i) => [p, i]).sort((a, b) => (b[0].kind === 'next') - (a[0].kind === 'next') || a[1] - b[1]);
    for (const [p] of order) {
      const el = pinEls.get(p.id); if (!el) continue;
      const vis = p.minS == null || (view.s >= p.minS && (p.maxS == null || view.s < p.maxS));
      if (!vis) { el.style.display = 'none'; continue; }
      let [sx, sy] = toScreen(p.x, p.y);
      if (sx < -80 || sy < -60 || sx > W + 80 || sy > H + 60) { el.style.display = 'none'; continue; }
      el.style.display = '';
      if (p.group) {
        const dot = el.firstElementChild, w = (dot?.offsetWidth || 100) + 6, h = (dot?.offsetHeight || 30) + 6;
        for (let k = 0; k < 8; k++) {
          const hit = boxes.find(b => Math.abs(b[0] - sx) < (b[2] + w) / 2 && Math.abs(b[1] - sy) < (b[3] + h) / 2);
          if (!hit) break;
          sy = hit[1] + (sy >= hit[1] ? 1 : -1) * ((hit[3] + h) / 2);
        }
        boxes.push([sx, sy, w, h]);
      }
      el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
    }
  }

  /* ---------- жесты ---------- */
  const ptrs = new Map(); let last = null, inertia = null, moved = 0, lastTap = 0;
  function gestureState() {
    const p = [...ptrs.values()];
    if (p.length === 1) return { x: p[0].x, y: p[0].y, d: 0 };
    const [a, b] = p; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  root.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const r = root.getBoundingClientRect();
    ptrs.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() });
    anim = null; inertia = null; moved = 0;
    last = gestureState(); last.t = performance.now(); last.vx = 0; last.vy = 0;
  });
  window.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    const r = root.getBoundingClientRect();
    const p = ptrs.get(e.pointerId); p.x = e.clientX - r.left; p.y = e.clientY - r.top;
    const g = gestureState(), now = performance.now();
    if (!last || (g.d > 0) !== (last.d > 0)) { last = { ...g, t: now, vx: 0, vy: 0 }; return; }
    const dx = g.x - last.x, dy = g.y - last.y;
    moved += Math.hypot(dx, dy);
    if (g.d && last.d) {
      const [wx, wy] = toWorld(g.x, g.y);
      view.s *= g.d / last.d; clamp();
      // точка под пальцами остаётся на месте
      const [nx, ny] = toWorld(g.x, g.y); view.x += wx - nx; view.y += wy - ny;
    }
    view.x -= dx / view.s; view.y -= dy / view.s; clamp();
    const dt = Math.max(1, now - last.t);
    const vx = dx / dt, vy = dy / dt;
    last = { ...g, t: now, vx: last.vx * .6 + vx * .4, vy: last.vy * .6 + vy * .4 };
    redraw();
  });
  const end = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    const now = performance.now();
    if (ptrs.size === 0 && last) {
      if (moved > 6 && now - last.t < 80 && Math.hypot(last.vx, last.vy) > .15) inertia = { vx: last.vx, vy: last.vy, t: now };
      // двойной тап — приблизить
      if (moved < 6 && !e.target.closest('.pin')) {
        if (now - lastTap < 300) { const r = root.getBoundingClientRect(); const [wx, wy] = toWorld(e.clientX - r.left, e.clientY - r.top); flyTo(wx, wy, view.s * 2, 300); lastTap = 0; }
        else lastTap = now;
      }
      last = null;
    } else if (ptrs.size === 1) last = { ...gestureState(), t: now, vx: 0, vy: 0 };
    redraw();
  };
  window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  function stepInertia() {
    const now = performance.now(), dt = Math.min(40, now - inertia.t); inertia.t = now;
    view.x -= inertia.vx * dt / view.s; view.y -= inertia.vy * dt / view.s; clamp();
    const f = Math.pow(.994, dt); inertia.vx *= f; inertia.vy *= f;
    if (Math.hypot(inertia.vx, inertia.vy) < .02) inertia = null;
  }
  root.addEventListener('wheel', e => {
    e.preventDefault();
    const r = root.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const [wx, wy] = toWorld(mx, my);
    view.s *= Math.exp(-e.deltaY * .0016); clamp();
    const [nx, ny] = toWorld(mx, my); view.x += wx - nx; view.y += wy - ny; clamp();
    redraw();
  }, { passive: false });
  window.addEventListener('resize', () => resize());

  return Object.assign(api, {
    ready, project, setPins, flyTo, fitBounds, resize, view,
    zoomBy(f) { flyTo(view.x, view.y, view.s * f, 260); },
    start() { running = true; resize(); redraw(); },
    stop() { running = false; cancelAnimationFrame(raf); raf = 0; },
    get scale() { return view.s; },
  });
}
