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
  setResources(await api().resources.list());
  return state.resources;
}

/* 官方資源用 Map 建索引，查詢不用每次掃整個陣列 */
let index = new Map();
export function setResources(list) {
  state.resources = list;
  state.resourcesLoaded = true;
  index = new Map(list.map((r) => [r.id, r]));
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
