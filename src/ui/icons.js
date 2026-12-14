/* Иконки интерфейса — Lucide (ISC), линейные, 1.75 px.
   Правило дизайн-кода: в интерфейсе только эти иконки, эмодзи — только в контенте. */
import {
  Map, ShoppingBag, Shirt, Settings, User, Gift, ClipboardList, Zap, CalendarDays, Infinity as Inf, Play, Megaphone, Sparkles, Siren, Donut,
  Plus, Minus, LocateFixed, Lock, Star, Banknote, Award, X, ChevronRight, Trophy, Volume2, Vibrate, Wand2, Lightbulb, Monitor, Car, Globe,
  Gamepad2, Info, RotateCcw, Flag, Check, TriangleAlert, Clock, Target, Route, Pause, Timer, Layers, MapPin, Hexagon, Medal, Users, Gauge,
} from 'lucide';

const SET = {
  map: Map, shop: ShoppingBag, shirt: Shirt, settings: Settings, user: User, gift: Gift, tasks: ClipboardList, zap: Zap, calendar: CalendarDays,
  infinity: Inf, play: Play, whistle: Megaphone, zen: Sparkles, siren: Siren, donut: Donut, plus: Plus, minus: Minus, locate: LocateFixed,
  lock: Lock, star: Star, cash: Banknote, token: Hexagon, award: Award, x: X, chevron: ChevronRight, trophy: Trophy, sound: Volume2,
  vibro: Vibrate, effects: Wand2, hints: Lightbulb, quality: Monitor, car: Car, lang: Globe, control: Gamepad2, info: Info, reset: RotateCcw,
  flag: Flag, check: Check, alert: TriangleAlert, clock: Clock, target: Target, route: Route, pause: Pause, timer: Timer, layers: Layers,
  pin: MapPin, medal: Medal, users: Users, gauge: Gauge,
};

const attr = o => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');
export function icon(name, size = 20, cls = '') {
  const node = SET[name]; if (!node) return '';
  const inner = node.map(([tag, a]) => `<${tag} ${attr(a)}/>`).join('');
  return `<svg class="i ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}
// заполнить все [data-i] в документе
export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-i]').forEach(el => { if (!el.firstElementChild) el.innerHTML = icon(el.dataset.i, +(el.dataset.s || 20)); });
}
const fmt = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const money = n => `<span class="amt cash">${icon('cash', 16)}<b>${fmt(n)}</b></span>`;
export const tokens = n => `<span class="amt tok">${icon('token', 15)}<b>${fmt(n)}</b></span>`;
export const starSVG = (on, size = 14) => `<svg class="st ${on ? 'on' : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.84 5.76 6.36.92-4.6 4.49 1.08 6.33L12 17.31 6.32 20.3l1.08-6.33-4.6-4.49 6.36-.92z"/></svg>`;
