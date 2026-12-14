/* ============ STOP! — приложение: карта Бишкека, режимы, прогресс, магазин ============ */
import * as THREE from 'three';
import { LEVELS, DISTRICTS, CHALLENGES, levelById, districtById } from '../config/levels.js';
import { MODIFIERS, EVENTS } from '../config/events.js';
import { STREAK, xpNeed } from '../config/economy.js';
import { CATEGORIES, RARITY, itemById } from '../config/items.js';
import { BOSS_GENERIC, COMMENTS, GOAL_TEXT, EXTRA_TEXT } from '../config/texts.js';
import { loadSave, writeSave, resetSave } from '../meta/save.js';
import * as G from '../meta/progress.js';
import { copModel } from '../render/meshes.js';
import { Shift } from '../ui/shift.js';
import { audio, sfx, settings } from '../ui/sound.js';
import { icon, hydrateIcons, money, tokens, starSVG } from '../ui/icons.js';
import { createCityMap } from '../map/citymap.js';

const $ = id => document.getElementById(id);
const $$ = s => [...document.querySelectorAll(s)];
const fmt = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const stars3 = (n, size = 12) => [1, 2, 3].map(i => starSVG(i <= n, size)).join('');

export function startApp() {
  let S = loadSave();
  Object.assign(settings, S.settings);
  const save = () => writeSave(S);
  G.ensureDay(S); save();
  hydrateIcons();

  /* ---------- общие окна ---------- */
  let toastT = 0, modalLock = false;
  const toast = html => { const el = $('toast'); el.innerHTML = html; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 1700); };
  const openSheet = html => { $('sheet').innerHTML = '<div class="grab"></div>' + html; hydrateIcons($('sheet')); $('sheet').classList.add('on'); $('veil').classList.add('on'); };
  const closeSheet = () => { $('sheet').classList.remove('on'); if (!$('modal').classList.contains('on')) $('veil').classList.remove('on'); };
  const openModal = (html, lock = false) => { modalLock = lock; $('modal').innerHTML = html; hydrateIcons($('modal')); $('modal').classList.add('on'); $('veil').classList.add('on'); };
  const closeModal = () => { const m = $('modal'); m.classList.remove('on'); modalLock = false; setTimeout(() => { if (!m.classList.contains('on')) m.innerHTML = ''; }, 200); if (!$('sheet').classList.contains('on')) $('veil').classList.remove('on'); };
  $('veil').addEventListener('click', () => { if (modalLock) return; closeSheet(); closeModal(); });
  document.addEventListener('click', e => { if (e.target.closest('button')) { audio(); if (!e.target.closest('#scrGame')) sfx.tap(); } }, true);
  const reward = r => [r.cash ? money(r.cash) : '', r.tokens ? tokens(r.tokens) : '', r.xp ? `<span class="amt">${icon('award', 16)}<b>${r.xp} XP</b></span>` : ''].filter(Boolean).join('');

  /* ---------- шапка ---------- */
  function refresh() {
    G.ensureDay(S);
    $$('.cashw').forEach(e => e.innerHTML = money(S.profile.cash));
    $$('.tokw').forEach(e => e.innerHTML = tokens(S.profile.tokens));
    $('lvl').textContent = S.profile.level;
    $('plateName').textContent = S.profile.name; $('plateName2').textContent = S.profile.name;
    $('xpText').textContent = `Уровень ${S.profile.level} · ${S.profile.xp} / ${xpNeed(S.profile.level)} XP`;
    $('xpBar').style.width = Math.min(100, S.profile.xp / xpNeed(S.profile.level) * 100) + '%';
    $('btnStreak').querySelector('.dot').classList.toggle('on', G.streakReady(S));
    $('btnDaily').querySelector('.dot').classList.toggle('on', G.dailyTasks(S).some(t => t.done && !t.claimed));
    $('btnDailyShift').querySelector('.dot').classList.toggle('on', !S.rewards[`dailyshift:${G.dayKey()}`]);
    const nl = G.nextLevel(S), d = districtById(nl.district);
    const k = G.levelsOf(nl.district).findIndex(x => x.id === nl.id);
    $('ncOver').textContent = `${d.name} · смена ${k + 1} из 3`;
    $('playName').textContent = nl.name;
    $('playSub').textContent = nl.place || d.area;
  }

  /* ---------- навигация ---------- */
  function go(id) {
    $$('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.scr === id));
    if (id === 'scrShop') renderShop();
    if (id === 'scrWardrobe') renderWardrobe(); else preview.stop();
    if (id === 'scrSettings') renderSettings();
    if (id === 'scrProfile') renderProfile();
    if (id === 'scrMap') { city.start(); renderPins(); } else city.stop();
    refresh();
  }
  $$('#nav button').forEach(b => b.addEventListener('click', () => go(b.dataset.scr)));
  $('btnProfile').onclick = () => go('scrProfile');

  /* =====================================================
     КАРТА БИШКЕКА: районы и перекрёстки
     ===================================================== */
  const city = createCityMap($('cityMap'));
  const GROUP_MAX = .11, LABEL_MIN = .3;
  const levelXY = l => city.project(l.at[0], l.at[1]);
  function districtBox(id) {
    const pts = G.levelsOf(id).map(levelXY);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return [Math.min(...xs) - 250, Math.min(...ys) - 250, Math.max(...xs) + 250, Math.max(...ys) + 250];
  }
  function renderPins() {
    const next = G.nextLevel(S), pins = [];
    for (const d of DISTRICTS) {
      const u = G.unlockState(S, d.id), lv = G.levelsOf(d.id);
      const pts = lv.map(levelXY), cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      const st = lv.reduce((a, l) => a + (S.levels[l.id]?.stars || 0), 0);
      pins.push({ id: 'd:' + d.id, x: cx, y: cy, maxS: GROUP_MAX, minS: 0, group: true,
        kind: !u.open ? 'locked' : lv.some(l => l.id === next.id) ? 'next' : 'open',
        html: `<span class="dot">${u.open ? '' : icon('lock', 13)}<b>${d.name}</b><small>${u.open ? `${st}/9` : ''}</small>${u.open ? starSVG(st > 0, 12) : ''}</span>` });
      lv.forEach((l, k) => {
        const [x, y] = pts[k], rec = S.levels[l.id], open = u.open && G.levelOpen(S, l.id);
        const kind = !open ? 'locked' : l.id === next.id ? 'next' : rec?.stars > 0 ? 'done' : 'open';
        pins.push({ id: l.id, x, y, minS: GROUP_MAX, kind,
          html: `<span class="dot">${kind === 'locked' ? icon('lock', 12) : k + 1}</span><span class="lbl">${l.name}${rec?.stars ? `<span class="stars">${stars3(rec.stars, 10)}</span>` : ''}</span>` });
      });
    }
    // следующая смена поверх остальных
    pins.sort((a, b) => (a.kind === 'next') - (b.kind === 'next'));
    city.setPins(pins);
  }
  city.onPin = id => {
    if (id.startsWith('d:')) {
      const d = id.slice(2), u = G.unlockState(S, d);
      if (!u.open) toast(`${icon('lock', 16)}${districtById(d).name}: ${u.need.join(' · ')}`);
      city.fitBounds(districtBox(d), 500, 70);
      return;
    }
    const l = levelById(id);
    if (!G.levelOpen(S, id)) { const u = G.unlockState(S, l.district); toast(`${icon('lock', 16)}${u.open ? 'Сначала пройди предыдущую смену района' : u.need.join(' · ')}`); return; }
    openLevel(l);
  };
  city.onMove = v => { const r = $('cityMap'); r.classList.toggle('near', v.s >= LABEL_MIN); };
  function focusNext(ms = 500) { const [x, y] = levelXY(G.nextLevel(S)); city.flyTo(x, y + 60 / .34, .34, ms); }
  $('mZoomIn').onclick = () => city.zoomBy(1.8);
  $('mZoomOut').onclick = () => city.zoomBy(1 / 1.8);
  $('mLocate').onclick = () => focusNext();
  $('btnPlay').onclick = () => openLevel(G.nextLevel(S));
  city.ready.then(() => {
    renderPins(); focusNext(0);
    $('mapLoading').classList.add('off');
  }).catch(e => { $('mapLoading').textContent = 'Не удалось загрузить карту'; console.error(e); });

  /* ---------- бриф начальника перед сменой ---------- */
  function goalText(l) { return l.goal.type === 'endless' ? GOAL_TEXT.endless() : GOAL_TEXT[l.goal.type](l.goal); }
  function openLevel(l, opts = {}) {
    if (!l) return;
    const d = districtById(l.district), rec = S.levels[l.id];
    const idx = G.levelsOf(l.district).findIndex(x => x.id === l.id);
    const over = l.mode === 'challenge' ? 'Испытание' : l.mode === 'daily' ? 'Смена дня' : l.mode === 'endless' ? 'Бесконечная смена' : `${d.name} · смена ${idx + 1} из 3`;
    const chips = [...(l.modifiers || []).map(m => MODIFIERS[m].name), ...[...new Set(l.events || [])].map(id => EVENTS[id].name)];
    openSheet(`<div class="lhead"><div class="over">${over}</div><h3>${l.name}</h3>
        <div class="place"><span data-i="pin" data-s="16"></span>${l.place || `${d.name}, ${d.area}`}</div>
        ${l.hot ? `<span class="hot">${icon('alert', 13)}Один из самых загруженных перекрёстков города</span>` : ''}</div>
      <div class="brief"><b>Распоряжение начальника смены</b><span>${l.boss || BOSS_GENERIC[0]}</span></div>
      <div class="tlist"><div class="main"><span data-i="target" data-s="18"></span><span>${goalText(l)}${l.timeLimit ? ` · за ${l.timeLimit} с` : ''}</span></div>
        ${(l.extra || []).map(e => `<div><span data-i="star" data-s="18"></span><span>${EXTRA_TEXT[e.type](e)}</span></div>`).join('')}</div>
      ${chips.length ? `<div class="sec" style="margin-top:14px">Ожидается</div><div class="chips">${chips.map(c => `<span>${c}</span>`).join('')}</div>` : ''}
      <div class="chips"><span>Ошибок можно: ${(l.maxErrors || 3) - 1}</span>${l.patienceFail ? '<span>Терпение не должно лопнуть</span>' : ''}${l.failQueue ? `<span>Очередь не больше ${l.failQueue}</span>` : ''}${rec ? `<span>Лучший счёт ${fmt(rec.best)}</span>` : ''}</div>
      <div class="btns"><button class="btn primary wide" id="goShift">Начать смену</button></div>`);
    $('goShift').onclick = () => { closeSheet(); startShift(l); };
  }

  /* =====================================================
     СМЕНА
     ===================================================== */
  let current = null;
  function startShift(l) {
    current = l;
    city.stop();
    $('scrGame').classList.add('on');
    const seed = l.mode === 'daily' ? G.dayKey().split('-').reduce((a, b) => a * 31 + Number(b), 1) : Math.floor(Math.random() * 2 ** 31);
    requestAnimationFrame(() => Shift.start({
      level: l, seed, cosmetics: S.equip,
      hints: S.settings.hints && (l.tutorial || S.stats.shifts < 2),
      onEnd: res => finishShift(l, res),
    }));
  }
  function toCity() { closeModal(); Shift.stop(); $('scrGame').classList.remove('on'); go('scrMap'); }
  function finishShift(l, res) {
    const sum = G.applyResult(S, l, res);
    save();
    const tone = !res.win ? 'bad' : res.stars === 3 ? 'perfect' : 'good';
    const comment = COMMENTS[tone][Math.floor(Math.random() * COMMENTS[tone].length)];
    const endless = l.mode === 'endless';
    const nextL = l.mode !== 'challenge' && l.mode !== 'daily' && !endless ? LEVELS[LEVELS.findIndex(x => x.id === l.id) + 1] : null;
    const canNext = res.win && nextL && G.levelOpen(S, nextL.id);
    const title = endless ? 'Смена окончена' : res.win ? (res.stars === 3 ? 'Идеальная смена' : 'Смена завершена') : 'Смена провалена';
    openModal(`${l.place ? `<div class="over" style="text-align:center">${l.place}</div>` : ''}<h2>${title}</h2>
      ${!endless && res.win ? `<div class="stars">${[1, 2, 3].map(() => starSVG(false, 36)).join('')}</div>` : ''}
      ${!res.win && res.snapshot ? `<div class="shot"><img src="${res.snapshot}" alt=""><span>момент истины</span></div>` : ''}
      ${res.reason ? `<p><b>${res.reason}</b></p>` : ''}
      <div class="comment">«${comment}»</div>
      <div class="kv"><div><small>Очки</small><b>${fmt(res.score)}${sum.record ? ' · рекорд' : ''}</b></div><div><small>Машин пропущено</small><b>${res.passed}</b></div>
        <div><small>Ошибки</small><b>${res.errors}</b></div><div><small>Среднее ожидание</small><b>${res.avgWait.toFixed(1)} с</b></div></div>
      <div class="tlist">${endless ? '' : `<div class="${res.win ? 'ok' : 'no'} main"><span data-i="${res.win ? 'check' : 'x'}" data-s="18"></span><span>${goalText(l)}</span></div>`}
        ${(res.extras || []).map(e => `<div class="${e.done ? 'ok' : 'no'}"><span data-i="${e.done ? 'check' : 'x'}" data-s="18"></span><span>${e.text}</span></div>`).join('')}
        ${res.eventTasks.done + res.eventTasks.failed ? `<div><span data-i="flag" data-s="18"></span><span>Поручения: ${res.eventTasks.done} из ${res.eventTasks.done + res.eventTasks.failed}</span></div>` : ''}</div>
      ${reward(sum) ? `<div class="reward">${reward(sum)}</div>` : ''}
      ${sum.levelUps ? `<p>Новый уровень регулировщика: <b>${S.profile.level}</b></p>` : ''}
      ${sum.rep ? `<p>Репутация района +${sum.rep}</p>` : ''}
      ${sum.achievements.length ? `<div class="chips" style="justify-content:center">${sum.achievements.map(a => `<span>Достижение: ${a.name}</span>`).join('')}</div>` : ''}
      <div class="btns row2"><button class="btn" id="rAgain">Повторить</button>${canNext ? '<button class="btn primary" id="rNext">Дальше</button>' : ''}</div>
      <div class="btns" style="margin-top:8px"><button class="btn ${canNext ? '' : 'primary'}" id="rCity">В город</button></div>`, true);
    $$('#modal .stars .st').forEach((el, i) => setTimeout(() => { if (i < res.stars) { el.classList.add('on'); sfx.star(i); } }, 250 + i * 280));
    $('rAgain').onclick = () => { closeModal(); startShift(l); };
    $('rCity').onclick = toCity;
    if (canNext) $('rNext').onclick = () => { closeModal(); Shift.stop(); $('scrGame').classList.remove('on'); go('scrMap'); openLevel(nextL); };
    refresh();
  }
  function openPause() {
    if (!Shift.isRunning()) return;
    Shift.pause();
    openModal(`<h2>Пауза</h2><p>Водители ждут и злятся…</p>
      <div class="btns"><button class="btn primary" id="pRes">Продолжить</button><button class="btn" id="pRe">Начать заново</button><button class="btn" id="pQuit">Сдать смену</button></div>`, true);
    $('pRes').onclick = () => { closeModal(); Shift.resume(); };
    $('pRe').onclick = () => { closeModal(); startShift(current); };
    $('pQuit').onclick = toCity;
  }
  $('gPause').addEventListener('click', openPause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) openPause(); });

  /* =====================================================
     РЕЖИМЫ: награда дня, задания, испытания, смена дня, бесконечная
     ===================================================== */
  const prize = x => x.cash ? money(x.cash) : tokens(x.tokens);
  $('btnStreak').onclick = () => {
    const ready = G.streakReady(S), day = ((Math.max(1, S.daily.streak) - 1) % 7);
    const r = G.streakReward(S);
    openModal(`<h2>Награда дня</h2><p>Заходи каждый день — награда растёт. Серия: <b>${S.daily.streak}</b></p>
      <div class="streak">${STREAK.map((x, i) => `<div class="${i < day || (i === day && !ready) ? 'done' : i === day ? 'now' : ''}">день ${i + 1}<b>${prize(x)}</b></div>`).join('')}</div>
      <div class="btns">${ready ? `<button class="btn primary" id="sClaim">Забрать ${prize(r)}</button>` : '<p>Сегодня награда уже получена.</p>'}<button class="btn" id="sClose">Закрыть</button></div>`);
    $('sClose').onclick = closeModal;
    if (ready) $('sClaim').onclick = () => { const g = G.claimStreak(S); save(); sfx.coin(); toast('Получено: ' + prize(g)); closeModal(); refresh(); };
  };
  function openDaily() {
    const tasks = G.dailyTasks(S);
    openModal(`<h2>Задания дня</h2><p>Три новых задания каждый день</p>
      <div class="dlist">${tasks.map(t => `<div class="drow"><span class="ic">${t.icon}</span><div class="mid"><b>${t.text}</b><i class="bar"><u style="width:${t.p / t.n * 100}%"></u></i></div>
        ${t.claimed ? `<span style="color:var(--go)">${icon('check', 20)}</span>` : `<button class="btn ${t.done ? 'primary' : ''}" data-q="${t.id}" ${t.done ? '' : 'disabled'}>${t.done ? money(t.cash) : t.p + '/' + t.n}</button>`}</div>`).join('')}</div>
      <div class="btns"><button class="btn" id="dClose">Закрыть</button></div>`);
    $('dClose').onclick = closeModal;
    $$('#modal [data-q]').forEach(b => b.onclick = () => { if (G.claimDaily(S, b.dataset.q)) { save(); sfx.coin(); refresh(); openDaily(); } });
  }
  $('btnDaily').onclick = openDaily;
  $('btnChallenges').onclick = () => {
    openModal(`<h2>Испытания</h2><p>Короткие сценарии с особыми условиями. За первую победу — большая награда.</p>
      <div class="picker">${CHALLENGES.map(c => { const open = G.unlockState(S, c.district).open, done = S.rewards[`ch:${c.id}`];
        return `<button data-ch="${c.id}" ${open ? '' : 'disabled'}><span class="ic">${c.icon}</span><span><b>${c.name}${c.hard ? ' · сложно' : ''}</b><small>${open ? (done ? `пройдено · рекорд ${S.records.challenges[c.id] || 0}` : `за первую победу 250 сом${c.hard ? ' и 1 жетон' : ''}`) : 'закрыто: ' + districtById(c.district).name}</small></span><span class="chev">${icon(open ? 'chevron' : 'lock', 18)}</span></button>`; }).join('')}</div>
      <div class="btns"><button class="btn" id="cClose">Закрыть</button></div>`);
    $('cClose').onclick = closeModal;
    $$('#modal [data-ch]').forEach(b => b.onclick = () => { closeModal(); openLevel(G.challengeLevel(b.dataset.ch)); });
  };
  $('btnDailyShift').onclick = () => { const l = G.dailyShiftLevel(S); openLevel(l); };
  $('btnEndless').onclick = () => {
    openModal(`<h2>Бесконечная смена</h2><p>Трафик растёт, события случайны. Держись, сколько сможешь.</p>
      <div class="picker">${DISTRICTS.map(d => { const open = G.unlockState(S, d.id).open;
        return `<button data-d="${d.id}" ${open ? '' : 'disabled'}><span class="ic">${icon('pin', 18)}</span><span><b>${d.name}</b><small>${open ? `${d.area} · рекорд ${S.records.endless[d.id] || 0}` : 'район закрыт'}</small></span><span class="chev">${icon(open ? 'chevron' : 'lock', 18)}</span></button>`; }).join('')}</div>
      <div class="btns"><button class="btn" id="eClose">Закрыть</button></div>`);
    $('eClose').onclick = closeModal;
    $$('#modal [data-d]').forEach(b => b.onclick = () => { closeModal(); openLevel(G.endlessLevel(b.dataset.d)); });
  };

  /* =====================================================
     МАГАЗИН И ГАРДЕРОБ
     ===================================================== */
  let shopCat = 'uniform', wCat = 'uniform';
  const swatch = it => it.cat === 'uniform' ? `<span class="sw" style="background:${it.color}"></span>`
    : it.cat === 'baton' ? `<span class="sw"><svg viewBox="0 0 40 40" width="32" height="32"><g transform="rotate(-45 20 20)"><rect x="17" y="4" width="6" height="32" rx="3" fill="${it.main}" ${it.glow ? `style="filter:drop-shadow(0 0 4px ${it.glow})"` : ''}/><rect x="17" y="12" width="6" height="4" fill="${it.stripe}"/><rect x="17" y="22" width="6" height="4" fill="${it.stripe}"/></g></svg></span>`
    : `<span class="sw">${it.icon}</span>`;
  const price = it => it.price === 0 ? 'Бесплатно' : it.currency === 'tokens' ? tokens(it.price) : money(it.price);
  function tabs(el, cur, onPick) {
    el.innerHTML = CATEGORIES.map(c => `<button data-c="${c.id}" class="${c.id === cur ? 'on' : ''}">${c.name}</button>`).join('');
    el.querySelectorAll('button').forEach(b => b.onclick = () => onPick(b.dataset.c));
  }
  function renderShop() {
    tabs($('shopTabs'), shopCat, c => { shopCat = c; renderShop(); });
    $('shopItems').innerHTML = G.shopItems(shopCat).map(it => {
      const own = S.owned.includes(it.id);
      return `<button class="item" data-item="${it.id}"><i class="rar" style="background:${RARITY[it.rarity].color}"></i>${swatch(it)}<b>${it.name}</b><small style="color:${RARITY[it.rarity].color}">${RARITY[it.rarity].name}</small><span class="pr ${own ? 'own' : ''}">${own ? icon('check', 14) + 'Есть' : price(it)}</span></button>`;
    }).join('');
    $$('#shopItems .item').forEach(b => b.onclick = () => {
      const it = itemById(b.dataset.item);
      if (S.owned.includes(it.id)) { wCat = it.cat; go('scrWardrobe'); return; }
      const afford = it.currency === 'tokens' ? S.profile.tokens >= it.price : S.profile.cash >= it.price;
      openModal(`<div style="display:flex;justify-content:center;margin-bottom:10px">${swatch(it).replace('class="sw"', 'class="sw" style="width:80px;height:80px;font-size:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:1px solid var(--line);background:' + (it.color || 'var(--n-50)') + '"')}</div>
        <h2>${it.name}</h2><p style="color:${RARITY[it.rarity].color}">${RARITY[it.rarity].name} · ${CATEGORIES.find(c => c.id === it.cat).name}</p>
        <div class="btns"><button class="btn primary" id="bBuy" ${afford ? '' : 'disabled'}>Купить за ${price(it)}</button>${afford ? '' : `<p>Не хватает ${it.currency === 'tokens' ? 'жетонов' : 'наличных'}</p>`}<button class="btn" id="bNo">Отмена</button></div>`);
      $('bNo').onclick = closeModal;
      if (afford) $('bBuy').onclick = () => { if (G.buyItem(S, it.id)) { G.equipItem(S, it.id); save(); sfx.coin(); toast('Куплено и надето'); closeModal(); renderShop(); refresh(); } };
    });
  }
  function renderWardrobe() {
    tabs($('wTabs'), wCat, c => { wCat = c; renderWardrobe(); });
    $('wItems').innerHTML = G.shopItems(wCat).map(it => {
      const own = S.owned.includes(it.id), on = S.equip[it.cat] === it.id;
      return `<button class="item ${on ? 'sel' : ''} ${own ? '' : 'lock'}" data-item="${it.id}">${swatch(it)}<b>${it.name}</b><span class="pr ${on ? 'own' : ''}">${on ? icon('check', 14) + 'Надето' : own ? 'Надеть' : icon('lock', 13) + price(it)}</span></button>`;
    }).join('');
    $$('#wItems .item').forEach(b => b.onclick = () => {
      const it = itemById(b.dataset.item);
      if (!S.owned.includes(it.id)) { shopCat = it.cat; go('scrShop'); return; }
      G.equipItem(S, it.id); save(); renderWardrobe(); preview.update(S.equip);
    });
    preview.start(S.equip);
  }
  // 3D-превью регулировщика
  const preview = (() => {
    let r = null, scene, cam, model, raf = 0;
    function init() {
      const c = $('copPreview');
      r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true });
      scene = new THREE.Scene();
      cam = new THREE.PerspectiveCamera(30, 1, 1, 1000); cam.position.set(0, 52, 150); cam.lookAt(0, 22, 0);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9a94, 1.2));
      const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(60, 120, 80); scene.add(sun);
    }
    function update(eq) { if (!r) return; if (model) scene.remove(model); model = copModel(eq); scene.add(model); }
    function loop(t) {
      const c = $('copPreview'), w = c.clientWidth, h = c.clientHeight;
      if (c.width !== w * 2) { r.setPixelRatio(2); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
      if (model) { model.rotation.y = t / 1600; model.userData.arm.rotation.x = -1.1 + Math.sin(t / 180) * .5; }
      r.render(scene, cam); raf = requestAnimationFrame(loop);
    }
    return {
      start(eq) { if (!r) init(); update(eq); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); },
      stop() { cancelAnimationFrame(raf); }, update,
    };
  })();

  /* =====================================================
     НАСТРОЙКИ И ПРОФИЛЬ
     ===================================================== */
  function renderSettings() {
    $$('input.sw').forEach(i => i.checked = !!S.settings[i.dataset.set]);
    $$('#quality button').forEach(b => b.classList.toggle('on', b.dataset.q === S.settings.quality));
    $('nameInput').value = S.profile.name;
  }
  $$('input.sw').forEach(i => i.addEventListener('change', () => { S.settings[i.dataset.set] = i.checked; settings[i.dataset.set] = i.checked; save(); }));
  $$('#quality button').forEach(b => b.onclick = () => { S.settings.quality = b.dataset.q; settings.quality = b.dataset.q; save(); renderSettings(); });
  $('nameInput').addEventListener('input', e => {
    const v = e.target.value.toUpperCase().replace(/[^A-ZА-ЯЁ0-9 ]/g, '').slice(0, 10);
    e.target.value = v; S.profile.name = v.trim() || 'ЖЕЗЛ 01'; save(); refresh();
  });
  $('btnReset').onclick = () => {
    openModal(`<h2>Сбросить прогресс?</h2><p>Наличные, звёзды, районы и вещи пропадут навсегда.</p>
      <div class="btns"><button class="btn primary" id="rsYes">Сбросить</button><button class="btn" id="rsNo">Отмена</button></div>`);
    $('rsNo').onclick = closeModal;
    $('rsYes').onclick = () => { resetSave(); location.reload(); };
  };
  function renderProfile() {
    const st = S.stats, rate = st.shifts ? Math.round(st.wins / st.shifts * 100) : 0;
    const ach = G.achievementProgress(S);
    const ar = a => a.reward.cash ? money(a.reward.cash) : tokens(a.reward.tokens);
    $('profileBody').innerHTML = `
      <div class="card phero"><span class="lvbadge">${S.profile.level}</span><div style="flex:1"><b>${S.profile.name}</b><small>${S.profile.xp} / ${xpNeed(S.profile.level)} XP до уровня ${S.profile.level + 1}</small><i class="bar" style="margin-top:8px"><u style="width:${S.profile.xp / xpNeed(S.profile.level) * 100}%"></u></i></div></div>
      <h3 class="sec">Статистика</h3>
      <div class="grid3">${[[st.shifts, 'смен'], [rate + '%', 'успешных'], [G.totalStars(S), 'звёзд'], [fmt(st.cars), 'машин'], [st.bus, 'автобусов'], [st.amb, 'скорых'], [st.crashes, 'аварий'], [st.cleanWins, 'без ошибок'], [Math.round(st.playTime / 60) + ' мин', 'в игре']].map(([v, l]) => `<div class="card stat"><b>${v}</b><small>${l}</small></div>`).join('')}</div>
      <h3 class="sec">Районы Бишкека</h3>
      <div class="card">${DISTRICTS.map(d => { const r = G.repInfo(S, d.id), open = G.unlockState(S, d.id).open;
        return `<div class="lrow ${open ? '' : 'off'}"><span class="ic">${icon(open ? 'pin' : 'lock', 18)}</span><div class="mid"><b>${d.name}</b><small>${open ? `${r.title}${r.next ? ` · ${r.rep}/${r.next}` : ''}` : 'закрыт'} · ${d.area}</small>${open ? `<i class="bar"><u style="width:${r.next ? (r.rep - r.prev) / (r.next - r.prev) * 100 : 100}%"></u></i>` : ''}</div><span class="rt">${open ? `${icon('infinity', 14)}${S.records.endless[d.id] || 0}` : ''}</span></div>`; }).join('')}</div>
      <h3 class="sec">Достижения · ${ach.filter(a => a.done).length} из ${ach.length}</h3>
      <div class="card">${ach.map(a => `<div class="lrow ${a.done ? '' : 'off'}"><span class="ic">${icon(a.done ? 'medal' : 'award', 18)}</span><div class="mid"><b>${a.name}</b><small>${a.desc}</small>${a.done ? '' : `<i class="bar"><u style="width:${a.p / a.n * 100}%"></u></i>`}</div><span class="rt">${a.done ? icon('check', 18) : ar(a)}</span></div>`).join('')}</div>
      <h3 class="sec">Испытания</h3>
      <div class="card">${CHALLENGES.map(c => `<div class="lrow ${S.rewards['ch:' + c.id] ? '' : 'off'}"><span class="ic">${icon('zap', 18)}</span><div class="mid"><b>${c.name}</b><small>${S.rewards['ch:' + c.id] ? 'пройдено · рекорд ' + (S.records.challenges[c.id] || 0) : 'не пройдено'}</small></div></div>`).join('')}</div>`;
  }

  /* ---------- Android: назад и сворачивание ---------- */
  window.onAndroidBack = () => {
    if ($('scrGame').classList.contains('on')) { if (Shift.isRunning()) openPause(); else if ($('pRes')) $('pRes').click(); return true; }
    if ($('modal').classList.contains('on')) { if (!modalLock) closeModal(); return true; }
    if ($('sheet').classList.contains('on')) { closeSheet(); return true; }
    if (!$('scrMap').classList.contains('active')) { go('scrMap'); return true; }
    return false;
  };
  window.onAndroidPause = () => openPause();

  /* ---------- старт ---------- */
  city.start(); refresh();
  if (S.notices.length) {
    const n = S.notices.splice(0); save();
    openModal(`<h2>STOP! 3.1</h2>${n.map(t => `<p>${t}</p>`).join('')}<div class="btns"><button class="btn primary" id="nOk">Понятно</button></div>`);
    $('nOk').onclick = closeModal;
  }
  // для отладки и автотестов
  window.__stop = { S: () => S, startShift: id => startShift(levelById(id) || G.endlessLevel(id)), save, city, openLevel: id => openLevel(levelById(id)) };
}
