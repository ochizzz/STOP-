/* ============ 3D-сцена смены (Presentation Layer) ============
   Читает состояние симуляции и рисует его. Ничего не меняет в правилах.
   Диагональная изометрическая камера в портрете, не вращается (п. 19 ТЗ). */
import * as THREE from 'three';
import { MAT, vehicleGeometry, lightBar, cityGeometry, copModel, coneGeometry, box, cylinder, streetLamp, merge } from './meshes.js';
import { HEAD } from '../sim/roadgraph.js';

/* Диагональная «стратегическая» камера: повёрнута на 45° вокруг вертикали,
   смотрит сверху-сбоку. Ортографическая, портретная, не вращается во время смены. */
export const AZ = Math.PI / 4;           // азимут камеры (с юго-востока)
export const EL = .8;                    // возвышение камеры, рад (~46°)
const SPAN = 1500;                       // как далеко тянутся дороги и кварталы от центра

/* Размер мира под экран: ширина кадра в мировых единицах и квадратный мир,
   край которого совпадает с краем экрана вдоль каждой ветки перекрёстка. */
export function viewFor(baseW, stageW, stageH) {
  const Fw = Math.round(baseW * .86);
  const aspect = Math.max(.5, stageH / Math.max(1, stageW));
  const along = Math.min((Fw / 2) / Math.cos(AZ), (Fw * aspect / 2) / (Math.sin(AZ) * Math.sin(EL)));
  const S = Math.round(along * 2);
  return { Fw, W: S, H: S };
}

export function createScene3D(canvas, world, theme, opts = {}) {
  const geo = world.geo, { C, bx, by, W, H, LW } = geo;
  // один рендерер на холст на всё время работы приложения
  let renderer = canvas.__renderer;
  if (!renderer) renderer = canvas.__renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.quality === 'low' ? 1.25 : 2));
  renderer.shadowMap.enabled = opts.quality !== 'low';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const bg = new THREE.Color(theme.ground).lerp(new THREE.Color('#F4F3EF'), .35);
  scene.background = bg;

  // ---------- камера ----------
  const Fw = opts.viewW || W;
  const camera = new THREE.OrthographicCamera(-Fw / 2, Fw / 2, Fw, -Fw, 1, 6000);
  const D = 2200;
  camera.position.set(C.x + D * Math.cos(EL) * Math.sin(AZ), D * Math.sin(EL), C.y + D * Math.cos(EL) * Math.cos(AZ));
  camera.lookAt(C.x, 0, C.y);
  function fitCamera(w, h) {
    const a = Math.max(.5, h / Math.max(1, w));
    camera.left = -Fw / 2; camera.right = Fw / 2; camera.top = Fw * a / 2; camera.bottom = -Fw * a / 2;
    camera.updateProjectionMatrix();
  }
  { const r = canvas.parentElement.getBoundingClientRect(); fitCamera(r.width, r.height); }
  scene.fog = new THREE.Fog(bg, D + 120, D + 1500);

  // ---------- свет ----------
  const hemi = new THREE.HemisphereLight(0xffffff, 0xa49a88, 1.05);
  const sun = new THREE.DirectionalLight(0xfff6ea, 1.75);
  sun.position.set(C.x - 380, 900, C.y + 300);       // солнце с юго-запада: тени ложатся вправо
  sun.target.position.set(C.x, 0, C.y);
  sun.castShadow = renderer.shadowMap.enabled;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -720, right: 720, top: 720, bottom: -720, near: 50, far: 2600 });
  sun.shadow.bias = -.0012; sun.shadow.normalBias = .6;
  scene.add(hemi, sun, sun.target);

  // ---------- дорога, тротуары, разметка ----------
  const hasArm = a => geo.arms.includes(a);
  const x0 = C.x - SPAN, x1 = C.x + SPAN, z0 = C.y - SPAN, z1 = C.y + SPAN;
  const roadMat = new THREE.MeshLambertMaterial({ color: theme.road });
  const mkPlane = (w, d, mat, x, z, y = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m; };
  const ground = mkPlane(SPAN * 4, SPAN * 4, new THREE.MeshLambertMaterial({ color: theme.ground }), C.x, C.y, -.5);
  const vTop = hasArm('N') ? z0 : C.y - by, vBot = hasArm('S') ? z1 : C.y + by;
  const hL = hasArm('W') ? x0 : C.x - bx, hR = hasArm('E') ? x1 : C.x + bx;
  const roadV = mkPlane(bx * 2, vBot - vTop, roadMat, C.x, (vTop + vBot) / 2, .05);
  const roadH = mkPlane(hR - hL, by * 2, roadMat, (hL + hR) / 2, C.y, .06);
  // тротуары и бордюры — одна геометрия
  const walk = 22, curbC = '#B9BCC0', S = [];
  const slab = (ax, az, bx2, bz2, h, col, y = 0) => S.push(box(Math.abs(bx2 - ax), h, Math.abs(bz2 - az), col, (ax + bx2) / 2, y, (az + bz2) / 2));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const xIn = C.x + sx * bx, zIn = C.y + sz * by;
    const xFar = sx < 0 ? x0 : x1, zFar = sz < 0 ? z0 : z1;
    slab(xIn, zIn, xIn + sx * walk, zIn + sz * walk, 2, theme.walk);                  // угол
    slab(xIn + sx * walk, zIn, xFar, zIn + sz * walk, 2, theme.walk);                 // вдоль горизонтальной
    slab(xIn, zIn + sz * walk, xIn + sx * walk, zFar, 2, theme.walk);                 // вдоль вертикальной
    // бордюрный камень по кромке дороги
    slab(xIn, zIn, xFar, zIn + sz * 1.6, 2.5, curbC);
    slab(xIn, zIn, xIn + sx * 1.6, zFar, 2.5, curbC);
  }
  if (!hasArm('N')) { slab(C.x - bx - walk, C.y - by - walk, C.x + bx + walk, C.y - by, 2, theme.walk); slab(C.x - bx, C.y - by - 1.6, C.x + bx, C.y - by, 2.5, curbC); }
  if (!hasArm('S')) { slab(C.x - bx - walk, C.y + by, C.x + bx + walk, C.y + by + walk, 2, theme.walk); slab(C.x - bx, C.y + by, C.x + bx, C.y + by + 1.6, 2.5, curbC); }
  if (!hasArm('W')) { slab(C.x - bx - walk, C.y - by - walk, C.x - bx, C.y + by + walk, 2, theme.walk); slab(C.x - bx - 1.6, C.y - by, C.x - bx, C.y + by, 2.5, curbC); }
  if (!hasArm('E')) { slab(C.x + bx, C.y - by - walk, C.x + bx + walk, C.y + by + walk, 2, theme.walk); slab(C.x + bx, C.y - by, C.x + bx + 1.6, C.y + by, 2.5, curbC); }
  // фонари вдоль тротуаров
  for (const A of geo.arms) {
    const h = HEAD[A], vert = h[0] === 0, ext = vert ? by : bx, half = vert ? bx : by;
    for (const side of [-1, 1]) {
      const r = [-h[1] * side, h[0] * side];
      for (let u = ext + 46; u < SPAN; u += 92) {
        const px = C.x - h[0] * u + r[0] * (half + walk * .55), pz = C.y - h[1] * u + r[1] * (half + walk * .55);
        S.push(...streetLamp(px, pz, -r[0], -r[1]));
      }
    }
  }
  const walks = new THREE.Mesh(merge(S), MAT.flat); walks.receiveShadow = true; walks.castShadow = true; scene.add(walks);
  // разметка (белая, как в Бишкеке)
  const paint = [];
  const white = '#F2F2EE';
  const lineV = (x, za, zb, w = 2) => paint.push(box(w, .15, zb - za, white, x, .1, (za + zb) / 2));
  const lineH = (z, xa, xb, w = 2) => paint.push(box(xb - xa, .15, w, white, (xa + xb) / 2, .1, z));
  const dashV = (x, za, zb) => { for (let z = za; z < zb - 10; z += 30) paint.push(box(2, .15, 14, white, x, .1, z + 7)); };
  const dashH = (z, xa, xb) => { for (let x = xa; x < xb - 10; x += 30) paint.push(box(14, .15, 2, white, x + 7, .1, z)); };
  const gapV = by + 24, gapH = bx + 24;
  const armV = (za, zb) => {
    lineV(C.x - 2.2, za, zb, 1.8); lineV(C.x + 2.2, za, zb, 1.8);                     // двойная сплошная
    lineV(C.x - bx + 3, za, zb, 1.4); lineV(C.x + bx - 3, za, zb, 1.4);               // край проезжей части
    for (let k = 1; k < geo.nv; k++) { dashV(C.x - k * LW, za, zb); dashV(C.x + k * LW, za, zb); }
  };
  const armHz = (xa, xb) => {
    lineH(C.y - 2.2, xa, xb, 1.8); lineH(C.y + 2.2, xa, xb, 1.8);
    lineH(C.y - by + 3, xa, xb, 1.4); lineH(C.y + by - 3, xa, xb, 1.4);
    for (let k = 1; k < geo.nh; k++) { dashH(C.y - k * LW, xa, xb); dashH(C.y + k * LW, xa, xb); }
  };
  if (hasArm('N')) armV(z0, C.y - gapV);
  if (hasArm('S')) armV(C.y + gapV, z1);
  if (hasArm('W')) armHz(x0, C.x - gapH);
  if (hasArm('E')) armHz(C.x + gapH, x1);
  // пешеходные переходы («зебра»)
  for (const A of geo.arms) {
    const h = HEAD[A], vert = h[0] === 0, half = vert ? bx : by, ext = vert ? by : bx;
    for (let o = -half + 5; o < half - 5; o += 10) {
      const cx = vert ? C.x + o + 3 : C.x - h[0] * (ext + 11), cz = vert ? C.y - h[1] * (ext + 11) : C.y + o + 3;
      paint.push(box(vert ? 5.5 : 15, .15, vert ? 15 : 5.5, white, cx, .1, cz));
    }
  }
  // люки и заплатки асфальта — чтобы дорога не выглядела пластиковой
  const rnd = seeded((opts.seed || 7) + 11);
  const patch = new THREE.Color(theme.road).multiplyScalar(.9).getHex();
  for (let i = 0; i < 26; i++) {
    const A = geo.arms[i % geo.arms.length], h = HEAD[A], vert = h[0] === 0, half = vert ? bx : by, ext = vert ? by : bx;
    const u = ext + 40 + rnd() * 520, o = (rnd() * 2 - 1) * (half - 8);
    const px = vert ? C.x + o : C.x - h[0] * u, pz = vert ? C.y - h[1] * u : C.y + o;
    if (i % 3 === 0) paint.push(cylinder(3.4, .2, '#46494D', px, .08, pz));
    else paint.push(box(8 + rnd() * 18, .1, 6 + rnd() * 10, patch, px, .07, pz));
  }
  const paintMesh = new THREE.Mesh(merge(paint), MAT.flat); paintMesh.receiveShadow = true; scene.add(paintMesh);
  // стоп-линии: цвет = сигнал направления
  const stopLines = {};
  for (const A of geo.arms) {
    const h = HEAD[A], vert = h[0] === 0, n = vert ? geo.nv : geo.nh, ext = vert ? by : bx;
    const r = [-h[1], h[0]];                                       // сторона въездных полос
    const len = n * LW - 6, mid = n * LW / 2 + 2;
    const mat = new THREE.MeshBasicMaterial({ color: '#D92D20' });
    const m = new THREE.Mesh(new THREE.BoxGeometry(vert ? len : 4.5, .4, vert ? 4.5 : len), mat);
    m.position.set(C.x + r[0] * mid - h[0] * (ext + 22), .25, C.y + r[1] * mid - h[1] * (ext + 22));
    scene.add(m); stopLines[A] = m;
  }
  // город: показываем только то, что попадает в кадр
  const rand = seeded(opts.seed || 7);
  const pv = new THREE.Vector3();
  camera.updateMatrixWorld();
  const inView = (x, z, y = 0, m = 1.25) => { pv.set(x, y, z).project(camera); return Math.abs(pv.x) < m && Math.abs(pv.y) < m * 1.1; };
  const city = new THREE.Mesh(cityGeometry({ ...geo, span: 900, inView }, theme, rand), MAT.flat);
  city.castShadow = true; city.receiveShadow = true; scene.add(city);
  // регулировщик
  const cop = copModel(opts.cosmetics);
  cop.position.set(geo.cop.x, 2, geo.cop.y);
  cop.scale.setScalar(1.3);
  scene.add(cop);
  // стрелки потока на асфальте перед стоп-линией: видно, кто сейчас едет
  const arrowShape = new THREE.Shape([[-10, -2.6], [2, -2.6], [2, -6.5], [11, 0], [2, 6.5], [2, 2.6], [-10, 2.6]].map(([x, y]) => new THREE.Vector2(x, y)));
  const arrowGeo = new THREE.ShapeGeometry(arrowShape).rotateX(-Math.PI / 2);
  const flow = {};
  for (const A of geo.arms) {
    const h = HEAD[A], vert = h[0] === 0, n = vert ? geo.nv : geo.nh, ext = vert ? by : bx, r = [-h[1], h[0]];
    const mat = new THREE.MeshBasicMaterial({ color: '#1E8E57', transparent: true, opacity: .92, depthWrite: false });
    const grp = new THREE.Group();
    for (let k = 0; k < n; k++) for (const u of [ext + 52, ext + 86]) {
      const m = new THREE.Mesh(arrowGeo, mat);
      m.position.set(C.x - h[0] * u + r[0] * (k + .5) * LW, .3, C.y - h[1] * u + r[1] * (k + .5) * LW);
      m.rotation.y = Math.atan2(-h[1], h[0]);
      grp.add(m);
    }
    scene.add(grp); flow[A] = { grp, mat };
  }
  /* Поза регулировщика по ПДД — следствие сигналов:
     руки в стороны — едут те, к кому он боком; правая рука вперёд — едут только слева от него;
     жезл вверх — всем стоп (как жёлтый). */
  const yawFace = (fx, fy) => Math.atan2(-fy, fx);
  const POSE = { pair: [Math.PI / 2, 0, -Math.PI / 2, 0], one: [0, 0, 0, Math.PI / 2], stop: [0, 0, -Math.PI, 0] };
  const copState = { pose: 'pair', yaw: 0 };
  function copPose() {
    const go = geo.arms.filter(A => world.sig[A].state === 'GO');
    const vert = A => HEAD[A][0] === 0;
    if (!go.length) { copState.pose = 'stop'; return; }
    if (go.length === 1) {                                     // левым боком к открытой стороне
      const h = HEAD[go[0]]; copState.pose = 'one'; copState.yaw = Math.atan2(h[0], h[1]); return;
    }
    const v = go.filter(vert).length >= go.length / 2;
    copState.pose = 'pair'; copState.yaw = v ? yawFace(1, 0) : yawFace(0, 1);   // лицом к камере, боком к открытой дороге
  }
  // конусы закрытых выездов
  const coneGeo = coneGeometry(), cones = new THREE.Group(); scene.add(cones);
  function setClosed(sides) {
    cones.clear();
    for (const A of sides) {
      const h = HEAD[A], vert = h[0] === 0, n = vert ? geo.nv : geo.nh, ext = vert ? by : bx;
      const l = [h[1], -h[0]];                                     // выездные полосы этой стороны (слева от въезда)
      for (let k = 0; k < n * 3; k++) {
        const o = (k + .5) * LW / 3;
        const m = new THREE.Mesh(coneGeo, MAT.flat);
        m.position.set(C.x + l[0] * o - h[0] * (ext + 30), 0, C.y + l[1] * o - h[1] * (ext + 30));
        m.castShadow = true; cones.add(m);
      }
    }
  }
  setClosed([...world.closed]);

  // ---------- машины ----------
  const meshes = new Map();       // id → { mesh, bar }
  const smoke = [];
  const smokeGeo = new THREE.IcosahedronGeometry(1, 0), smokeMat = new THREE.MeshLambertMaterial({ color: '#9AA0A8', transparent: true, opacity: .8, flatShading: true });
  const ringMat = new THREE.MeshBasicMaterial({ color: '#FFD23F', transparent: true, opacity: .9 });
  const selRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.25, 24), ringMat); selRing.rotation.x = -Math.PI / 2; selRing.visible = false; scene.add(selRing);
  function meshFor(c) {
    let m = meshes.get(c.id);
    if (m) return m;
    const mesh = new THREE.Mesh(vehicleGeometry(c.type, c.color, c.len, c.wid), MAT.flat);
    mesh.castShadow = true;
    const grp = new THREE.Group(); grp.add(mesh);
    const bar = lightBar(c.type, c.len); if (bar) grp.add(bar);
    // аварийка у сломанных
    const hz = new THREE.Group();
    for (const [x, z] of [[c.len / 2, -c.wid / 2 + 3], [c.len / 2, c.wid / 2 - 3], [-c.len / 2, -c.wid / 2 + 3], [-c.len / 2, c.wid / 2 - 3]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(2, 2.4, 3), MAT.glow('#FFA200')); l.position.set(x, 6, z); hz.add(l);
    }
    hz.visible = false; grp.add(hz);
    scene.add(grp);
    m = { grp, mesh, bar, hz, tow: 0, tilt: 0, spin: 0 };
    meshes.set(c.id, m);
    return m;
  }
  function puff(x, z, y = 10, s = 4) {
    const m = new THREE.Mesh(smokeGeo, smokeMat.clone()); m.position.set(x, y, z); m.scale.setScalar(s);
    scene.add(m); smoke.push({ m, life: 1.2, vy: 14 + Math.random() * 8 });
  }

  // ---------- кадр ----------
  let t = 0, copFly = 0, copLanded = true;
  const copBase = cop.position.clone();
  function frame(dt, alpha, selectedId) {
    t += dt;
    const seen = new Set();
    for (const c of world.cars) {
      if (c.dead) continue;
      seen.add(c.id);
      const m = meshFor(c);
      const x = c.px !== undefined ? c.px + (c.x - c.px) * alpha : c.x;
      const y = c.py !== undefined ? c.py + (c.y - c.py) * alpha : c.y;
      m.grp.position.set(x, 0, y);
      m.grp.rotation.y = -c.ang;
      // торможение — наклон вперёд, разгон — назад
      const dv = c.v - (c.prevV ?? c.v); c.prevV = c.v;
      m.tilt += ((-dv * .03) - m.tilt) * .2;
      m.mesh.rotation.z = Math.max(-.06, Math.min(.06, m.tilt));
      if (c.fuming) m.mesh.position.set(Math.sin(t * 60) * .5, 0, Math.cos(t * 47) * .5); else m.mesh.position.set(0, 0, 0);
      if (m.bar) { const f = Math.floor(t * 8) % 2; m.bar.userData.a.material.color.set(f ? '#ff3030' : '#3a0000'); m.bar.userData.b.material.color.set(f ? '#001040' : '#3070ff'); }
      m.hz.visible = (c.state === 'BROKEN' || c.state === 'WRECK') && Math.floor(t * 3) % 2 === 0;
      if (c.state === 'WRECK') {
        if (!m.wrecked) { m.wrecked = true; m.spin = (Math.random() < .5 ? -1 : 1) * 3; m.jump = 1; }
        m.jump = Math.max(0, (m.jump || 0) - dt * 2.5);
        m.grp.position.y = Math.sin(m.jump * Math.PI) * 10;
        m.mesh.rotation.x = .18 * Math.sign(m.spin);
        m.grp.rotation.y += m.spin * (m.jump || 0) * .4;
        if (Math.random() < dt * 2.5) puff(x, y, 14, 3);
      }
      if (c.state === 'BROKEN' && Math.random() < dt * 1.5) puff(x + Math.cos(c.ang) * c.len / 2, y + Math.sin(c.ang) * c.len / 2, 10, 2.5);
      if (c.state === 'TOW') { m.tow += dt; m.grp.position.y = Math.min(30, m.tow * 26); m.grp.rotation.z = Math.sin(t * 6) * .05; }
    }
    for (const [id, m] of meshes) if (!seen.has(id)) { scene.remove(m.grp); meshes.delete(id); }
    // дым
    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i]; s.life -= dt; s.m.position.y += s.vy * dt; s.m.scale.multiplyScalar(1 + dt * .9); s.m.material.opacity = Math.max(0, s.life / 1.2 * .8);
      if (s.life <= 0) { scene.remove(s.m); smoke.splice(i, 1); }
    }
    // сигналы
    for (const A of geo.arms) {
      const st = world.sig[A].state;
      stopLines[A].material.color.set(st === 'GO' ? '#1E8E57' : st === 'PREPARE' ? (Math.floor(t * 6) % 2 ? '#F2B320' : '#B88300') : '#D92D20');
    }
    // регулировщик: поворот и поза плавно догоняют сигналы
    copPose();
    let d = copState.yaw - cop.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    cop.rotation.y += d * Math.min(1, dt * 9);
    const tgt = POSE[copState.pose], { armL, armR } = cop.userData, k = Math.min(1, dt * 10);
    const wob = copState.pose === 'pair' ? Math.sin(t * 3) * .04 : 0;
    armL.rotation.x += (tgt[0] + wob - armL.rotation.x) * k; armL.rotation.z += (tgt[1] - armL.rotation.z) * k;
    armR.rotation.x += (tgt[2] - wob - armR.rotation.x) * k; armR.rotation.z += (tgt[3] - armR.rotation.z) * k;
    // стрелки потока
    for (const A of geo.arms) {
      const st = world.sig[A].state, f = flow[A];
      f.grp.visible = st === 'GO' || (st === 'PREPARE' && Math.floor(t * 6) % 2 === 0);
      f.mat.color.set(st === 'GO' ? '#1E8E57' : '#D99A00');
    }
    if (copFly > 0) {
      copFly = Math.max(0, copFly - dt);
      const p = 1 - copFly / 1.3;
      if (p < .6) { const q = p / .6; cop.position.y = copBase.y + Math.sin(q * Math.PI) * 60; cop.rotation.x = q * Math.PI * 2; }
      else { cop.position.y = copBase.y; cop.rotation.x = 0; cop.rotation.z = Math.sin(t * 40) * .3 * (1 - (p - .6) / .4); if (!copLanded) { copLanded = true; puff(copBase.x, copBase.z, 4, 5); puff(copBase.x + 6, copBase.z, 4, 4); } }
    } else { cop.rotation.z = 0; }
    // выбранная машина
    const sel = selectedId && world.cars.find(c => c.id === selectedId && !c.dead);
    selRing.visible = !!sel;
    if (sel) { selRing.position.set(sel.x, .6, sel.y); const s = Math.max(sel.len, sel.wid) * .7 + Math.sin(t * 6) * 1.5; selRing.scale.setScalar(s); }
    renderer.render(scene, camera);
  }

  // ---------- проекция для 2D-слоя и ввода ----------
  const v3 = new THREE.Vector3(), ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function project(x, y, h = 0) {
    v3.set(x, h, y).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: (v3.x + 1) / 2 * r.width, y: (1 - v3.y) / 2 * r.height };
  }
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(groundPlane, p) ? { x: p.x, y: p.z } : null;
  }
  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    fitCamera(r.width, r.height);
    canvas.style.width = r.width + 'px'; canvas.style.height = r.height + 'px';
  }
  function setWeather({ rain, night }) {
    const dim = (night ? .45 : 1) * (rain ? .75 : 1);
    sun.intensity = 1.6 * dim; hemi.intensity = 1.15 * (night ? .55 : 1) * (rain ? .85 : 1);
    roadMat.color.set(rain ? new THREE.Color(theme.road).multiplyScalar(.8) : theme.road);
  }
  setWeather({ rain: world.hasMod('rain'), night: world.hasMod('night') });
  resize();
  return {
    frame, project, pick, resize, setClosed, setWeather, puff,
    copHit() { copFly = 1.3; copLanded = false; },
    copScreen() { return project(cop.position.x, cop.position.z, 30); },
    dispose() {
      // геометрии машин кэшируются между сменами — освобождаем только своё
      paintMesh.geometry.dispose(); city.geometry.dispose(); ground.geometry.dispose(); walks.geometry.dispose(); roadV.geometry.dispose(); roadH.geometry.dispose();
      renderer.renderLists.dispose();
    },
    renderer, canvas,
  };
}

function seeded(seed) { let s = seed % 2147483647 || 7; return () => (s = s * 16807 % 2147483647, (s - 1) / 2147483646); }
