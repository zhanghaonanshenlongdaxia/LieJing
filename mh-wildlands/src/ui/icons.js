// 程序化 SVG 图标（24×24 描边风格，跟随 currentColor）
// 不引外部图片资源：包体体积不变，图标随主题色一起变。
const P = {
  // HUD
  heart: '<path d="M12 20.2S4.8 15.9 4.8 11a4 4 0 0 1 7.2-2.4A4 4 0 0 1 19.2 11c0 4.9-7.2 9.2-7.2 9.2z"/>',
  boot: '<path d="M7 3.6h3.6v7.2h3.4c2.6 0 4.4 1.8 4.4 4.2v3.4H7z"/><path d="M7 13.8h11.4"/>',
  sword: '<path d="M19.2 3.4 8.4 14.2"/><path d="m5.6 13.6 4.8 4.8"/><path d="m3.4 18.8 2.2-2.2"/><path d="m6.6 16.4 2 2"/><path d="m17.4 5.2 1.8-1.8"/>',
  katana: '<path d="M2.4 16.6h5.2L17.6 6.6l-2-2-10 10z"/><path d="m2.4 16.6-1.2 1.2"/><path d="m5.6 13.4-3 3"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.2V12l3.2 2"/>',
  skull: '<path d="M6 10.4a6 6 0 0 1 12 0c0 2-1 3.2-2.2 4v2.4c0 .9-.7 1.6-1.6 1.6H9.8c-.9 0-1.6-.7-1.6-1.6v-2.4C7 13.6 6 12.4 6 10.4z"/><circle cx="9.4" cy="10.6" r="1.1"/><circle cx="14.6" cy="10.6" r="1.1"/>',
  gear: '<circle cx="12" cy="12" r="3.1"/><path d="M12 2.8v2.4M12 18.8v2.4M4.5 7.5l2 1.2M17.5 15.3l2 1.2M4.5 16.5l2-1.2M17.5 8.7l2-1.2"/>',
  target: '<circle cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="2.4"/><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3"/>',
  shield: '<path d="M12 3.2 5 6v5.4c0 4 2.8 7.6 7 9.4 4.2-1.8 7-5.4 7-9.4V6z"/>',
  bolt: '<path d="M13.4 2.6 5.6 13.4h5.2l-.8 8 8-11.2h-5.4z"/>',
  sheath: '<path d="M7 3.8h10v3.6H7z"/><path d="M9.6 7.4h4.8v12.8H9.6z"/><path d="M7 16.2h10"/>',
  compass: '<circle cx="12" cy="12" r="8.6"/><path d="m15.4 8.6-2 5.4-5.4 2 2-5.4z"/>',
  // 菜单
  scroll: '<path d="M6.4 4.2h11v13.4a2.6 2.6 0 0 1-2.6 2.6H8.6"/><path d="M6.4 4.2a2 2 0 0 0-2 2v1.6h2.6"/><path d="M9.4 8.6h5.4M9.4 12.2h5.4"/>',
  bag: '<path d="M5.4 8.4h13.2l-1 11.2H6.4z"/><path d="M9 8.4V6.2a3 3 0 0 1 6 0v2.2"/>',
  anvil: '<path d="M4.4 8.6h7.2c0 2 1.4 3.2 3.4 3.2h5.6l-1.6 3.4H8.6L4.4 8.6z"/><path d="M9 15.2h6.4l-1 3.6H9z"/>',
  star: '<path d="m12 3.6 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 10l6.1-.9z"/>',
  // 道具 / 素材
  potion: '<path d="M9.6 3.4h4.8v3.2l3.2 5.4v6.6a2.4 2.4 0 0 1-2.4 2.4H8.8a2.4 2.4 0 0 1-2.4-2.4V12l3.2-5.4z"/><path d="M6.6 13.6h10.8"/>',
  meal: '<path d="M5.4 4.6v7a2.6 2.6 0 0 0 5.2 0v-7"/><path d="M8 11.6v7.8"/><path d="M15.6 4.6c-1.4 1.6-2 3.4-2 5.6s.8 3.6 2 4.4v5"/>',
  stone: '<path d="m4.6 14.8 4-8.2 7.8-2.4 3 6.2-3.8 7-7.6 1.6z"/><path d="m8.6 6.6 4 7.8"/>',
  trap: '<path d="M4.4 12h15.2"/><path d="M6.6 12 4 16.4h5.2zM17.4 12 14.8 16.4H20z"/><path d="M12 12V6.6"/><path d="M9.4 6.6h5.2"/>',
  tranq: '<circle cx="12" cy="15.4" r="5.2"/><path d="M12 10.2V4.4"/><path d="m9.6 5.6 2.4-2 2.4 2"/>',
  scale: '<path d="M6 5.4c2.6 0 4 1.8 4 4.4 0 2.8-2 5.6-4 7.6-2-2-4-4.8-4-7.6 0-2.6 1.4-4.4 4-4.4z"/><path d="M6 9.8v3.4"/>',
  fang: '<path d="M9 4.4c1.4 3.6 3.6 5.4 3.6 9.2 0 3-1.2 5.4-3.6 6.8-2.4-1.4-3.6-3.8-3.6-6.8 0-3.8 2.2-5.6 3.6-9.2z"/>',
  horn: '<path d="M7 19.6c-1.8-2.6-2.4-5.6-1.8-8.6C5.8 7 8 4.6 11.4 4.2c-1 2.4-.6 4.4 1.2 6 1.8 1.6 3.6 2 5.4 1.4-.4 3.6-2 6.2-4.8 7.6z"/>',
  shell: '<path d="M12 3.6c4.6 0 8 3.4 8 8 0 4.2-3.6 6.6-8 6.6S4 15.8 4 11.6c0-4.6 3.4-8 8-8z"/><path d="M12 3.6v14.6M7 6.6l10 8.6M17 6.6 7 15.2"/>',
  gem: '<path d="m12 3 6 6-6 12-6-12z"/><path d="M6 9h12"/>',
  tail: '<path d="M17.6 4.4c1.6 4 1 7.4-1.8 10.2-2.6 2.6-5.8 3.6-9.4 3-1.6-3.4-1.2-6.6 1.2-9.6 1.8-2.2 4.2-3.4 7-3.6z"/>',
  plate: '<path d="M12 3.6 19 8v8l-7 4.4L5 16V8z"/><path d="M12 9.4 15.6 12 12 14.6 8.4 12z"/>',
};

// 道具 / 素材 id → 图标
const MAP = {
  potion: 'potion',
  mega: 'potion',
  ration: 'meal',
  whetstone: 'stone',
  trap: 'trap',
  tranq: 'tranq',
  jagras_scale: 'scale',
  jagras_fang: 'fang',
  jagras_tail: 'tail',
  anja_scale: 'scale',
  anja_fang: 'fang',
  anja_plate: 'plate',
  rath_scale: 'scale',
  rath_shell: 'shell',
  rath_plate: 'plate',
  rath_tail: 'tail',
  nerg_shell: 'shell',
  nerg_horn: 'horn',
  nerg_tail: 'tail',
  nerg_gem: 'gem',
};

/** 返回一个 <svg> 字符串 */
export function icon(name, cls = '') {
  const body = P[name] || P.star;
  return (
    `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" ` +
    `stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
  );
}

/** 道具 id → 图标名 */
export function itemIcon(id) {
  return MAP[id] || 'star';
}
