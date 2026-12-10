// 远程配置（热更新）：启动时拉一次远程 JSON，覆盖包内的数值 / 文案 / 开关。
// 特点：
//  · 不阻塞游戏 —— 先用缓存立即生效，再后台刷新；拉不到就用包内默认值
//  · 离线可用 —— 成功过的配置存在本地，下次开游戏秒开
//  · 改数值不用重新提审（注意：远程内容不在 TapTap 审核范围内，自行把关）
import { TUNE } from '../data/data.js';

const CACHE_KEY = 'mh-wildlands-remote-cfg';
const URL_KEY = 'mh-wildlands-remote-cfg-url';
const TIMEOUT = 2500; // 拉取超时(ms)，超时就用缓存/默认值
const CACHE_TTL = 10 * 60 * 1000; // 缓存有效期，过期才回源

export const remote = {
  url: '',
  version: 'builtin',
  loadedAt: 0,
  source: 'builtin', // builtin | cache | network
  error: null,
  applying: false,
};

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    if (!c || typeof c !== 'object') return null;
    return c;
  } catch (e) {
    return null;
  }
}

function writeCache(data, version) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ data, version, at: Date.now() }));
  } catch (e) {
    /* 存储不可用就跳过 */
  }
}

/** 把远程配置合并进 TUNE（只覆盖 TUNE 里已存在的键，防止远程写错字段把游戏改坏） */
export function applyConfig(data) {
  if (!data || typeof data !== 'object') return false;
  let n = 0;
  for (const k in data) {
    if (!(k in TUNE)) continue;
    const v = data[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && TUNE[k] && typeof TUNE[k] === 'object') {
      for (const k2 in v) {
        if (typeof v[k2] === typeof TUNE[k][k2]) {
          TUNE[k][k2] = v[k2];
          n++;
        }
      }
    } else if (typeof v === typeof TUNE[k]) {
      TUNE[k] = v;
      n++;
    }
  }
  return n > 0;
}

/** 当前生效的远程配置地址：URL 参数 > 设置里存的 > 内置常量 */
export function currentUrl() {
  try {
    const q = new URLSearchParams(location.search).get('cfg');
    if (q) return q;
  } catch (e) {
    /* 忽略 */
  }
  try {
    const u = localStorage.getItem(URL_KEY);
    if (u) return u;
  } catch (e) {
    /* 忽略 */
  }
  return TUNE.remoteConfigUrl || '';
}

export function setUrl(u) {
  const url = String(u || '').trim();
  remote.url = url;
  try {
    if (url) localStorage.setItem(URL_KEY, url);
    else localStorage.removeItem(URL_KEY);
  } catch (e) {
    /* 忽略 */
  }
  return url;
}

async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    // 加个时间戳避免 CDN / 代理缓存住旧配置
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(url + sep + '_t=' + Date.now(), { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 启动时调用：先用缓存立即生效，再后台去拉最新的。
 * @param {Function} onDone 拿到 {version, source, error} 后回调（HUD 用它显示状态）
 */
export async function initRemoteConfig(onDone) {
  const url = currentUrl();
  remote.url = url;
  if (typeof window !== 'undefined') window.__mhRemote = remote; // 方便调试
  const cached = readCache();
  if (cached && cached.data) {
    applyConfig(cached.data);
    remote.version = cached.version || 'cached';
    remote.loadedAt = cached.at || 0;
    remote.source = 'cache';
  }
  const notify = (extra) => {
    remote.error = (extra && extra.error) || null;
    if (onDone) onDone(remote);
  };
  notify();
  if (!url) return; // 没配地址就用包内默认值
  try {
    const data = await fetchJson(url);
    const version = String((data && data.version) || 'remote');
    applyConfig(data);
    remote.version = version;
    remote.loadedAt = Date.now();
    remote.source = 'network';
    writeCache(data, version);
    notify();
  } catch (e) {
    remote.error = String(e && e.message ? e.message : e).slice(0, 80);
    notify();
  }
}

/** 手动刷新（设置里点"重新拉取"） */
export async function refreshRemoteConfig(onDone) {
  const url = currentUrl();
  remote.url = url;
  if (!url) {
    remote.error = '没有配置远程地址';
    if (onDone) onDone(remote);
    return;
  }
  try {
    const data = await fetchJson(url);
    const version = String((data && data.version) || 'remote');
    applyConfig(data);
    remote.version = version;
    remote.loadedAt = Date.now();
    remote.source = 'network';
    remote.error = null;
    writeCache(data, version);
  } catch (e) {
    remote.error = String(e && e.message ? e.message : e).slice(0, 80);
  }
  if (onDone) onDone(remote);
}
