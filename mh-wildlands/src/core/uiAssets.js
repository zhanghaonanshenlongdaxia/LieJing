// UI 贴图皮肤：把 src/assets/ui/*.webp 以 base64 内联进包（和 tex / audio 同一套做法），
// 通过 CSS 变量注入，style.css 里用 html.ui-art 选择器按需引用。
// 画质「低」档不注入，HUD 自动退回纯 CSS 渐变皮肤（省内存和流量）。

const files = import.meta.glob('../assets/ui/*.webp', { eager: true, query: '?inline', import: 'default' });

/** 素材名 -> data URI */
export const UI_ART = {};
for (const path in files) {
  const m = path.match(/\/ui\/(.+)\.webp$/);
  if (m) UI_ART[m[1]] = files[path];
}

/** 皮肤必需的素材；缺任何一张就整套不启用，HUD 退回 CSS 兜底 */
const REQUIRED = [
  'plate_leather', 'plate_parchment', 'nameplate', 'hp_frame', 'minimap_frame',
  'banner_scroll', 'btn_base_large', 'btn_base_small', 'slot_octagon',
  'joy_base', 'joy_knob',
];

/** 菜单皮肤必需的素材；缺任何一张就只关菜单皮，HUD 皮肤不受影响 */
const MENU_REQUIRED = [
  'panel_leather', 'title_plaque', 'tab_plain', 'tab_active', 'desc_bar',
  'card_parchment', 'btn_brass', 'btn_amber', 'portrait_frame', 'chip_brass',
];

/** 道具 id -> 素材名（没配到的走 SVG 兜底） */
export const ITEM_ART = {
  potion: 'ico_potion_s',
  mega: 'ico_potion_l',
  ration: 'ico_meal',
  whetstone: 'ico_stone',
  trap: 'ico_trap',
  tranq: 'ico_tranq',
};

let styleEl = null;

/**
 * 注入 / 撤掉 UI 贴图变量。
 * enabled=false 时不注入任何贴图，CSS 退回渐变皮肤。
 */
export function setUiArt(enabled) {
  const root = document.documentElement;
  if (!enabled || !REQUIRED.every((k) => UI_ART[k])) {
    root.classList.remove('ui-art', 'ui-art-menu');
    if (styleEl) {
      styleEl.remove();
      styleEl = null;
    }
    return;
  }
  if (!styleEl) {
    // CSS 变量名统一用连字符（--ui-plate-leather），素材文件名用下划线
    const css = ':root{' + Object.keys(UI_ART)
      .map((k) => `--ui-${k.replace(/_/g, '-')}:url(${UI_ART[k]})`).join(';') + '}';
    styleEl = document.createElement('style');
    styleEl.id = 'mh-ui-art';
    styleEl.textContent = css;
    document.head.appendChild(styleEl);
  }
  root.classList.add('ui-art');
  root.classList.toggle('ui-art-menu', MENU_REQUIRED.every((k) => UI_ART[k]));
}

/** 画质档是否启用 UI 贴图：低档关闭，其余开启 */
export function uiArtForQuality(q) {
  return q !== 'low';
}

/** 当前是否有贴图可用（素材目录为空时返回 false，CSS 永远走兜底） */
export function hasUiArt() {
  return REQUIRED.every((k) => UI_ART[k]);
}
