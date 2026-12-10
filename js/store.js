/* 全站共用狀態：登入者、官方資源、收藏 */
import { isFirebaseConfigured } from "./config.js";

export const state = {
  backend: null,
  user: null,
  authReady: false,
  resources: [],
  resourcesLoaded: false,
  favorites: new Map(),
  favoritesLoaded: false,
};

export async function initBackend() {
  const mod = isFirebaseConfigured ? await import("./backend-firebase.js") : await import("./backend-mock.js");
  state.backend = mod.backend;
  await state.backend.init();
  return state.backend;
}

export const api = () => state.backend;

const subs = new Set();
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
export function notify(what) { subs.forEach((fn) => fn(what)); }

export async function loadResources(force = false) {
  if (state.resourcesLoaded && !force) return state.resources;
  const list = await api().resources.list();
  setResources(list);
  if (state.backend?.mode === "firebase") saveCachedResources(list);
  return state.resources;
}

/* 官方資源的本機快取：下次開網站先用上次的資料立刻畫出首頁，Firebase 載入後再更新 */
const CACHE_KEY = "aihub.resources.v1";
export function cachedResources() {
  try {
    const list = JSON.parse(localStorage.getItem(CACHE_KEY));
    return Array.isArray(list) && list.length ? list : null;
  } catch { return null; }
}
function saveCachedResources(list) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(list)); } catch { /* 空間不足就不快取 */ }
}

/* 官方資源用 Map 建索引，查詢不用每次掃整個陣列 */
let index = new Map();
export function setResources(list) {
  list = list.map(noPeriods);
  state.resources = list;
  state.resourcesLoaded = true;
  index = new Map(list.map((r) => [r.id, r]));
}

/* 全站不出現句號：官方資源的文字（含 Firestore 舊資料、管理者新增的內容）顯示前統一拿掉句號 */
const KEEP = new Set(["id", "url", "type", "category"]);
function stripPeriod(text) {
  return text.replace(/。(?=$|[」』）"'\s])/gm, "").replace(/。/g, "，");
}
function noPeriods(value, key = "") {
  if (typeof value === "string") return KEEP.has(key) ? value : stripPeriod(value);
  if (Array.isArray(value)) return value.map((v) => noPeriods(v));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, noPeriods(v, k)]));
  return value;
}

export async function loadFavorites(force = false) {
  if (!state.user) { state.favorites = new Map(); state.favoritesLoaded = true; return state.favorites; }
  if (state.favoritesLoaded && !force) return state.favorites;
  const list = await api().favorites.list();
  state.favorites = new Map(list.map((f) => [f.resourceId, f]));
  state.favoritesLoaded = true;
  return state.favorites;
}

export const findResource = (id) => index.get(id);

/* 清單中的一步對應的資源；資源被刪除時用步驟裡記下的名稱 */
export function stepResource(step, lookup = findResource) {
  return lookup(step.resourceId) || { id: step.resourceId, name: step.name || "已移除的資源", type: step.type || "tool", category: step.category || "other", removed: true };
}

/* 我的資源的本機快取（views/mine.js 讀寫），登出時清掉，免得下一個人看到 */
export const MINE_CACHE_KEY = "aihub.mine.v1";
export function clearMineCache() {
  try { localStorage.removeItem(MINE_CACHE_KEY); } catch { /* 忽略 */ }
}
