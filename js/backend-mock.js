/* 本機模擬模式：沒有 Firebase 設定時使用，資料存在瀏覽器 localStorage
 * 介面與 backend-firebase.js 完全相同，畫面程式不需要知道現在是哪一種 */
import { SEED_RESOURCES } from "../data/seed.js";
import { mockRecommend, mockOrganize } from "./ai-core.js";
import { uid } from "./util.js";

const KEY = "aihub.mock.v1";
const DEMO_USER = { uid: "demo-user", name: "示範同學", email: "demo@example.com", photo: "", isAdmin: true };

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (data && Array.isArray(data.resources)) return data;
  } catch { /* 讀不到就重建 */ }
  const now = Date.now();
  return {
    signedIn: false,
    resources: SEED_RESOURCES.map((r, i) => ({ ...r, createdAt: now - i * 1000, updatedAt: now - i * 1000 })),
    favorites: [], mine: [], plans: [], submissions: [],
  };
}
let db = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const clone = (v) => structuredClone(v);
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
let listeners = [];
const currentUser = () => (db.signedIn ? { ...DEMO_USER } : null);
const emit = () => listeners.forEach((cb) => cb(currentUser()));
function requireUser() {
  if (!db.signedIn) throw Object.assign(new Error("請先登入"), { code: "permission-denied" });
}

export const backend = {
  mode: "mock",
  async init() {},

  auth: {
    onChange(cb) { listeners.push(cb); cb(currentUser()); return () => { listeners = listeners.filter((l) => l !== cb); }; },
    async signIn() { await wait(300); db.signedIn = true; save(); emit(); return currentUser(); },
    async signOut() { db.signedIn = false; save(); emit(); },
  },

  resources: {
    async list() { await wait(); return clone(db.resources).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); },
    async get(id) { await wait(60); return clone(db.resources.find((r) => r.id === id) || null); },
    async save(res) {
      requireUser();
      const now = Date.now();
      const item = { ...res, id: res.id || uid(), updatedAt: now, createdAt: res.createdAt || now };
      db.resources = [item, ...db.resources.filter((r) => r.id !== item.id)];
      save();
      return clone(item);
    },
    async remove(id) { requireUser(); db.resources = db.resources.filter((r) => r.id !== id); save(); },
    async importSeed() {
      requireUser();
      const ids = new Set(db.resources.map((r) => r.id));
      const now = Date.now();
      const added = SEED_RESOURCES.filter((r) => !ids.has(r.id)).map((r) => ({ ...r, createdAt: now, updatedAt: now }));
      db.resources.push(...added);
      save();
      return added.length;
    },
  },

  favorites: {
    async list() { requireUser(); await wait(60); return clone(db.favorites); },
    async add(resourceId) {
      requireUser();
      if (!db.favorites.some((f) => f.resourceId === resourceId)) db.favorites.unshift({ resourceId, tags: [], createdAt: Date.now() });
      save();
    },
    async remove(resourceId) { requireUser(); db.favorites = db.favorites.filter((f) => f.resourceId !== resourceId); save(); },
    async setTags(resourceId, tags) {
      requireUser();
      const f = db.favorites.find((x) => x.resourceId === resourceId);
      if (f) f.tags = tags;
      save();
    },
  },

  mine: {
    async list() { requireUser(); await wait(); return clone(db.mine).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); },
    async save(res) {
      requireUser();
      const now = Date.now();
      const item = { ...res, id: res.id || uid(), updatedAt: now, createdAt: res.createdAt || now };
      db.mine = [item, ...db.mine.filter((r) => r.id !== item.id)];
      save();
      return clone(item);
    },
    async remove(id) { requireUser(); db.mine = db.mine.filter((r) => r.id !== id); save(); },
  },

  plans: {
    async list() { requireUser(); await wait(); return clone(db.plans).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); },
    async save(plan) {
      requireUser();
      const item = { ...plan, id: plan.id || uid(), createdAt: plan.createdAt || Date.now(), updatedAt: Date.now() };
      db.plans = [item, ...db.plans.filter((p) => p.id !== item.id)];
      save();
      return clone(item);
    },
    async remove(id) { requireUser(); db.plans = db.plans.filter((p) => p.id !== id); save(); },
  },

  submissions: {
    async create(resource) {
      requireUser();
      const sub = { id: uid(), ownerUid: DEMO_USER.uid, ownerName: DEMO_USER.name, sourceId: resource.id, resource: stripPrivate(resource), status: "pending", createdAt: Date.now() };
      db.submissions.unshift(sub);
      save();
      return clone(sub);
    },
    async listMine() { requireUser(); return clone(db.submissions.filter((s) => s.ownerUid === DEMO_USER.uid)); },
    async listAll() { requireUser(); await wait(); return clone(db.submissions); },
    async approve(sub) {
      requireUser();
      const s = db.submissions.find((x) => x.id === sub.id);
      const res = await backend.resources.save({ ...sub.resource, id: uid() });
      Object.assign(s, { status: "approved", reviewedAt: Date.now(), resourceId: res.id });
      save();
      return { status: "saved", resource: clone(db.resources.find((r) => r.id === res.id) || res) };
    },
    async reject(sub, reason) {
      requireUser();
      const s = db.submissions.find((x) => x.id === sub.id);
      Object.assign(s, { status: "rejected", rejectReason: reason, reviewedAt: Date.now() });
      save();
      return { status: "saved" };
    },
  },

  ai: {
    async recommend(need, catalog) { requireUser(); await wait(900); return mockRecommend(need, catalog); },
    async organize(input) { requireUser(); await wait(700); return mockOrganize(input); },
  },
};

function stripPrivate(res) {
  const { id, submissionId, createdAt, updatedAt, ...rest } = res;
  return rest;
}
