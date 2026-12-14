/* ============ Карты: геометрия игровых участков (Map Configuration) ============
   v / h — число полос в каждую сторону на вертикальной / горизонтальной дороге.
   arms — какие стороны перекрёстка существуют (N — север/верх, S, W, E).
   lane — ширина полосы. Одна карта поддерживает разные сценарии уровней. */
export const MAPS = {
  cross:    { name: 'Перекрёсток',             arms: ['N', 'S', 'W', 'E'], v: 1, h: 1, lane: 36 },
  narrow:   { name: 'Узкий перекрёсток',       arms: ['N', 'S', 'W', 'E'], v: 1, h: 1, lane: 31, narrow: true },
  tee:      { name: 'Т-образный',              arms: ['S', 'W', 'E'],      v: 1, h: 1, lane: 36 },
  teeWide:  { name: 'Т-образный, 2 полосы',    arms: ['S', 'W', 'E'],      v: 1, h: 2, lane: 34 },
  avenue:   { name: 'Проспект и улица',        arms: ['N', 'S', 'W', 'E'], v: 1, h: 2, lane: 34 },
  big:      { name: 'Большой перекрёсток',     arms: ['N', 'S', 'W', 'E'], v: 2, h: 2, lane: 33 },
};

// Визуальные темы районов (только оформление, на правила не влияют)
export const THEMES = {
  // приглушённая «картографическая» палитра (дизайн-код 1.0): крыши как здания на карте, асфальт графитовый
  oldtown:    { road: '#5C5F63', walk: '#EEEDE8', ground: '#E4E2DB', roofs: ['#D9D5CC', '#CFCAC0', '#E2DED6', '#C7C1B6'], walls: '#F1EFEA', trees: .25 },
  sleep:      { road: '#5A5D62', walk: '#EFEEEA', ground: '#DDE5D3', roofs: ['#D6D8DA', '#CBCED1', '#E0E1E2', '#C2C6CA'], walls: '#F3F3F1', trees: .5 },
  center:     { road: '#54575C', walk: '#ECEBE7', ground: '#E1E0DB', roofs: ['#BFC3C8', '#CDD0D4', '#A9AEB5', '#D8DADD'], walls: '#EDEEEF', trees: .12 },
  market:     { road: '#5A5C60', walk: '#EFEDE7', ground: '#E6E1D6', roofs: ['#D8D0C2', '#CCC3B3', '#E1DBD0', '#BDB4A5'], walls: '#F2EFE9', trees: .2 },
  industrial: { road: '#55585C', walk: '#E3E2DE', ground: '#D9D7D1', roofs: ['#B9BBBE', '#C6C4BF', '#A7AAAE', '#CFCDC8'], walls: '#DEDDD9', trees: .1 },
  highway:    { road: '#4F5256', walk: '#E9E9E6', ground: '#D7E0CD', roofs: ['#C5C9CD', '#D2D5D8', '#B5BAC0'], walls: '#ECEDEE', trees: .35 },
};
