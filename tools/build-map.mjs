#!/usr/bin/env node
/* Сборка карты Бишкека из выгрузки OpenStreetMap (Overpass JSON).
   Данные © участники OpenStreetMap, лицензия ODbL.

   node tools/build-map.mjs <папка с roads.json water.json green.json landuse.json rail.json bound.json buildings.json> [папка вывода]

   Выход:
     bishkek.json   — дороги, вода, зелень, промзоны, ж/д, граница города, подписи
     buildings.bin  — контуры зданий (Int16, дельта-кодирование)
   Проекция: локальная равнопромежуточная, метры от площади Ала-Тоо, ось Y вниз. */
import fs from 'node:fs';
import path from 'node:path';

const SRC = process.argv[2];
const OUT = process.argv[3] || 'src/assets/map';
if (!SRC) { console.error('usage: build-map.mjs <osm-dir> [out-dir]'); process.exit(1); }
const read = f => JSON.parse(fs.readFileSync(path.join(SRC, f + '.json'), 'utf8')).elements;

export const ORIGIN = [42.8746, 74.6122];
const KX = Math.cos(ORIGIN[0] * Math.PI / 180) * 111320, KY = 110574;
const P = p => [Math.round((p.lon - ORIGIN[1]) * KX), Math.round(-(p.lat - ORIGIN[0]) * KY)];
// рамка карты (чуть шире города)
const BOX = (() => { const a = P({ lat: 42.94, lon: 74.45 }), b = P({ lat: 42.79, lon: 74.73 }); return [a[0], a[1], b[0], b[1]]; })();
const inBox = pts => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return x1 >= BOX[0] && x0 <= BOX[2] && y1 >= BOX[1] && y0 <= BOX[3]; };

/* ---------- упрощение линий (Дуглас — Пекер) ---------- */
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      // замкнутое кольцо (a == b): берём расстояние до точки
      const d = L ? Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L : Math.hypot(pts[i][0] - ax, pts[i][1] - ay);
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
// плоский массив с дельтами: [x0,y0,dx1,dy1,...]
const enc = pts => { const o = []; let px = 0, py = 0; pts.forEach(([x, y], i) => { o.push(i ? x - px : x, i ? y - py : y); px = x; py = y; }); return o; };
const dedupe = pts => pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);

/* ---------- сборка колец из членов отношения ---------- */
function rings(members, role) {
  const parts = members.filter(m => m.type === 'way' && m.role === role && m.geometry).map(m => m.geometry.map(P));
  const out = [];
  const k = p => p[0] + ',' + p[1];
  while (parts.length) {
    let ring = parts.shift();
    let guard = 0;
    while (k(ring[0]) !== k(ring[ring.length - 1]) && guard++ < 500) {
      const end = k(ring[ring.length - 1]);
      const i = parts.findIndex(p => k(p[0]) === end || k(p[p.length - 1]) === end);
      if (i < 0) break;
      let p = parts.splice(i, 1)[0];
      if (k(p[0]) !== end) p = p.slice().reverse();
      ring = ring.concat(p.slice(1));
    }
    if (ring.length > 3) out.push(ring);
  }
  return out;
}
const polysOf = (el, eps) => {
  if (el.type === 'way') { const g = el.geometry.map(P); return g.length > 3 ? [[simplify(dedupe(g), eps)]] : []; }
  const outer = rings(el.members || [], 'outer'), inner = rings(el.members || [], 'inner');
  return outer.map((o, i) => [simplify(dedupe(o), eps), ...(i === 0 ? inner.map(r => simplify(dedupe(r), eps)) : [])]);
};

/* ---------- подписи улиц ---------- */
const OVERRIDE = {
  'Чуй проспект': 'пр. Чуй', 'проспект Манаса': 'пр. Манаса', 'улица Юсупа Абдрахманова': 'ул. Абдрахманова',
  'Чынгыза Айтматова проспект': 'пр. Айтматова', 'Чингиза Айтматова проспект': 'пр. Айтматова',
  'проспект Жибек Жолу': 'пр. Жибек Жолу', 'проспект Жибек-Жолу': 'пр. Жибек Жолу', 'Жибек-Жолу улица': 'пр. Жибек Жолу', 'Жибек Жолу проспектиси': 'пр. Жибек Жолу',
  'Ахунбаева Исы улица': 'ул. Ахунбаева', 'Байтик Баатыра улица': 'ул. Байтик Баатыра', 'Байтик Баатыр көчөсү': 'ул. Байтик Баатыра',
  'улица Льва Толстого': 'ул. Льва Толстого', 'Лев Толстой көчөсү': 'ул. Льва Толстого', 'улица Махатмы Ганди': 'ул. Махатмы Ганди', 'Махатма Ганди көчөсү': 'ул. Махатмы Ганди',
  'бульвар Молодой Гвардии': 'бул. Молодой Гвардии', 'бульвар Эркиндик': 'бул. Эркиндик', 'Дэн Сяопина проспект': 'пр. Дэн Сяопина',
  'улица Михаила Фрунзе': 'ул. Фрунзе', 'Михаил Фрунзе көчөсү': 'ул. Фрунзе', 'Фрунзе улица': 'ул. Фрунзе', 'улица Тоголок Молдо': 'ул. Тоголок Молдо',
  'Аалы Токомбаева улица': 'ул. Токомбаева', 'Масалиева Абсамата проспект': 'пр. Масалиева', 'Курманжан Датка улица': 'ул. Курманжан Датки',
  'Логвиненко Якова улица': 'ул. Логвиненко', 'Чокана Валиханова улица': 'ул. Валиханова', 'Ауэзова Мухтара улица': 'ул. Ауэзова',
  'Северная объездная дорога': 'Северная объездная', 'Васильевский тракт': 'Васильевский тракт', 'Проспект Шабдан Баатыра': 'пр. Шабдан Баатыра',
  'Жукеева-Пудовкина улица': 'ул. Жукеева-Пудовкина', 'улица Юнусалиева Болота': 'ул. Юнусалиева', 'Максима Горького улица': 'ул. Горького',
};
function label(t) {
  const raw = t['name:ru'] || t.name; if (!raw) return null;
  if (OVERRIDE[raw]) return OVERRIDE[raw];
  if (t.name && OVERRIDE[t.name]) return OVERRIDE[t.name];
  let s = raw.trim();
  const rules = [[/^(.*)\s+(улица|көчөсү)$/i, 'ул. '], [/^улица\s+(.*)$/i, 'ул. '], [/^(.*)\s+(проспект|проспектиси)$/i, 'пр. '], [/^проспект\s+(.*)$/i, 'пр. '],
    [/^(.*)\s+бульвар$/i, 'бул. '], [/^бульвар\s+(.*)$/i, 'бул. '], [/^(.*)\s+переулок$/i, 'пер. '], [/^переулок\s+(.*)$/i, 'пер. ']];
  for (const [re, pre] of rules) { const m = s.match(re); if (m) return pre + m[1]; }
  return s;
}

/* ---------- дороги ---------- */
const RANK = { motorway: 0, motorway_link: 0, trunk: 0, trunk_link: 0, primary: 1, primary_link: 1, secondary: 2, secondary_link: 2,
  tertiary: 3, tertiary_link: 3, residential: 4, unclassified: 4, living_street: 5, pedestrian: 5 };
const names = [], nameId = new Map();
const nid = n => { if (n == null) return -1; if (!nameId.has(n)) { nameId.set(n, names.length); names.push(n); } return nameId.get(n); };
const roads = [];
for (const w of read('roads')) {
  const r = RANK[w.tags.highway]; if (r == null) continue;
  const g = dedupe(w.geometry.map(P)); if (g.length < 2 || !inBox(g)) continue;
  const link = /_link$/.test(w.tags.highway) ? 1 : 0;
  const bridge = w.tags.bridge && w.tags.bridge !== 'no' ? 2 : 0;
  const tunnel = w.tags.tunnel && w.tags.tunnel !== 'no' ? 4 : 0;
  roads.push([r, link ? -1 : nid(label(w.tags)), link | bridge | tunnel, enc(simplify(g, r <= 2 ? 1.2 : 1.8))]);
}

/* ---------- вода ---------- */
const waterLines = [], waterAreas = [];
const WW = { river: 14, canal: 9, stream: 3 };
for (const el of read('water')) {
  if (el.type === 'way' && el.tags.waterway) {
    const g = dedupe(el.geometry.map(P)); if (g.length < 2 || !inBox(g)) continue;
    if (el.tags.tunnel === 'culvert' || el.tags.tunnel === 'yes') continue;
    waterLines.push([WW[el.tags.waterway] || 3, nid(el.tags.waterway === 'stream' ? null : label(el.tags)), enc(simplify(g, 2))]);
  } else if (el.tags.natural === 'water') {
    for (const poly of polysOf(el, 2)) if (inBox(poly[0])) waterAreas.push(poly.map(enc));
  }
}

/* ---------- зелень и землепользование ---------- */
const GREEN = { park: 0, garden: 0, recreation_ground: 0, grass: 0, meadow: 0, playground: 0, wood: 1, forest: 1, orchard: 1, allotments: 1, cemetery: 2, stadium: 3, pitch: 3 };
const green = [];
for (const el of read('green')) {
  const t = el.tags; const kind = GREEN[t.leisure] ?? GREEN[t.landuse] ?? GREEN[t.natural]; if (kind == null) continue;
  for (const poly of polysOf(el, 2)) if (inBox(poly[0])) green.push([kind, poly.map(enc)]);
}
const LAND = { industrial: 0, garages: 0, railway: 0, commercial: 1, retail: 1 };
const landuse = [];
for (const el of read('landuse')) {
  const kind = LAND[el.tags.landuse]; if (kind == null) continue;
  for (const poly of polysOf(el, 3)) if (inBox(poly[0])) landuse.push([kind, poly.map(enc)]);
}

/* ---------- ж/д и граница ---------- */
const rail = [];
for (const w of read('rail')) {
  if (w.tags.service) continue;
  const g = dedupe(w.geometry.map(P)); if (g.length < 2 || !inBox(g)) continue;
  rail.push(enc(simplify(g, 2)));
}
const boundary = [];
for (const el of read('bound')) for (const r of rings(el.members || [], 'outer')) boundary.push(enc(simplify(dedupe(r), 8)));

/* ---------- здания (бинарно) ---------- */
let bCount = 0;
const bArr = [];
for (const w of read('buildings')) {
  if (!w.geometry) continue;
  let g = dedupe(w.geometry.map(P));
  if (g.length > 3 && g[0][0] === g[g.length - 1][0] && g[0][1] === g[g.length - 1][1]) g = g.slice(0, -1);
  g = simplify(g.concat([g[0]]), 0.8).slice(0, -1);
  if (g.length < 3 || !inBox(g)) continue;
  if (g.length > 400) continue;
  bArr.push(g.length, ...enc(g)); bCount++;
}
const bin = Int16Array.from(bArr);

fs.mkdirSync(OUT, { recursive: true });
const data = { v: 1, origin: ORIGIN, box: BOX, attribution: '© участники OpenStreetMap', names, roads, waterLines, waterAreas, green, landuse, rail, boundary };
fs.writeFileSync(path.join(OUT, 'bishkek.json'), JSON.stringify(data));
fs.writeFileSync(path.join(OUT, 'buildings.bin'), Buffer.from(bin.buffer));
console.log(`roads ${roads.length}, water ${waterLines.length}+${waterAreas.length}, green ${green.length}, landuse ${landuse.length}, rail ${rail.length}, boundary ${boundary.length}, buildings ${bCount}`);
console.log('bishkek.json', (fs.statSync(path.join(OUT, 'bishkek.json')).size / 1024).toFixed(0), 'KB; buildings.bin', (bin.byteLength / 1024).toFixed(0), 'KB');
