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
  state.resources = await api().resources.list();
  state.resourcesLoaded = true;
  return state.resources;
}

export async function loadFavorites(force = false) {
  if (!state.user) { state.favorites = new Map(); state.favoritesLoaded = true; return state.favorites; }
  if (state.favoritesLoaded && !force) return state.favorites;
  const list = await api().favorites.list();
  state.favorites = new Map(list.map((f) => [f.resourceId, f]));
  state.favoritesLoaded = true;
  return state.favorites;
}

export const findResource = (id) => state.resources.find((r) => r.id === id);
