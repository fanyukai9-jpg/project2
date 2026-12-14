/* Firebase 版本：Google 登入（Auth）、Cloud Firestore、Gemini（Firebase AI Logic）
 * SDK 由 gstatic CDN 以 ES 模組載入，不需要打包工具 */
import { firebaseConfig, GEMINI_MODEL, FIREBASE_SDK_VERSION } from "./config.js";
import { SEED_RESOURCES } from "../data/seed.js";
import { recommendPrompt, recommendSchema, validateRecommend, organizePrompt, organizeSchema, validateOrganize } from "./ai-core.js";
import { toMillis, toast, errorMessage } from "./util.js";

const CDN = (name) => `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-${name}.js`;
let A, F, AI, app, auth, db, ai;
let user = null;
const listeners = [];

const docData = (d) => {
  const data = d.data();
  for (const k of ["createdAt", "updatedAt", "reviewedAt"]) if (k in data) data[k] = toMillis(data[k]);
  return { ...data, id: d.id };
};
function requireUser() {
  if (!user) throw Object.assign(new Error("請先登入"), { code: "permission-denied" });
  return user;
}
/* 寫入前整理：拿掉 id 與時間欄位（時間一律由伺服器產生），Firestore 也不接受 undefined */
function clean(obj) {
  const { id, submissionId, createdAt, updatedAt, ...rest } = obj;
  return JSON.parse(JSON.stringify(rest));
}
/* 加上伺服器時間；新文件才有 createdAt，更新時保留原本的建立時間 */
function stamped(obj, isNew) {
  const data = { ...clean(obj), updatedAt: F.serverTimestamp() };
  if (isNew) data.createdAt = F.serverTimestamp();
  return data;
}
/* 等伺服器確認寫入，但最多等 ms 毫秒：Firestore 的寫入一送出就會留在本機佇列並自動重試，
 * 有些網路環境（VPN、防毒、公司網路）會讓伺服器的確認回應晚好幾十秒才到，按鈕就會一直轉圈
 * 超過時間先讓畫面往下走，之後如果真的失敗再跳出提示 */
async function committed(promise, ms = 8000) {
  let late = false;
  const timer = new Promise((resolve) => setTimeout(() => { late = true; resolve("queued"); }, ms));
  promise.catch((e) => { if (late) toast(`剛才的審核沒有存進資料庫：${errorMessage(e)}，請重新整理再試一次`, { error: true }); });
  return Promise.race([promise.then(() => "saved"), timer]);
}
const userCol = (name) => F.collection(db, "users", requireUser().uid, name);

async function loadAI() {
  if (!ai) {
    AI = await import(CDN("ai"));
    ai = AI.getAI(app, { backend: new AI.GoogleAIBackend() });
  }
  return AI;
}
async function generateJSON(prompt, schemaFn) {
  const { getGenerativeModel, Schema } = await loadAI();
  const model = getGenerativeModel(ai, {
    model: GEMINI_MODEL,
    generationConfig: { responseMimeType: "application/json", responseSchema: schemaFn(Schema), temperature: 0.4 },
  });
  const result = await model.generateContent(prompt);
  try {
    return JSON.parse(result.response.text());
  } catch {
    throw new Error("AI 回傳的格式不正確，請再試一次");
  }
}

export const backend = {
  mode: "firebase",

  async init() {
    const [appMod, authMod, fsMod] = await Promise.all([import(CDN("app")), import(CDN("auth")), import(CDN("firestore"))]);
    A = authMod; F = fsMod;
    app = appMod.initializeApp(firebaseConfig);
    auth = A.getAuth(app);
    auth.languageCode = "zh-TW";
    db = F.getFirestore(app);
    A.onAuthStateChanged(auth, async (u) => {
      if (u) {
        let isAdmin = false;
        try { isAdmin = (await F.getDoc(F.doc(db, "admins", u.uid))).exists(); } catch { isAdmin = false; }
        user = { uid: u.uid, name: u.displayName || u.email, email: u.email, photo: u.photoURL || "", isAdmin };
      } else {
        user = null;
      }
      listeners.forEach((cb) => cb(user));
    });
  },

  auth: {
    onChange(cb) { listeners.push(cb); return () => listeners.splice(listeners.indexOf(cb), 1); },
    async signIn() {
      try {
        await A.signInWithPopup(auth, new A.GoogleAuthProvider());
      } catch (e) {
        if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return null;
        throw e;
      }
      return user;
    },
    async signOut() { await A.signOut(auth); },
  },

  resources: {
    async list() {
      const snap = await F.getDocs(F.query(F.collection(db, "resources"), F.orderBy("createdAt", "desc")));
      return snap.docs.map(docData);
    },
    async get(id) {
      const d = await F.getDoc(F.doc(db, "resources", id));
      return d.exists() ? docData(d) : null;
    },
    async save(res) {
      requireUser();
      const ref = res.id ? F.doc(db, "resources", res.id) : F.doc(F.collection(db, "resources"));
      await F.setDoc(ref, stamped(res, !res.id), { merge: true });
      return { ...res, id: ref.id };
    },
    async remove(id) { requireUser(); await F.deleteDoc(F.doc(db, "resources", id)); },
    async importSeed() {
      requireUser();
      const existing = new Set((await F.getDocs(F.collection(db, "resources"))).docs.map((d) => d.id));
      const batch = F.writeBatch(db);
      let n = 0;
      for (const r of SEED_RESOURCES) {
        if (existing.has(r.id)) continue;
        batch.set(F.doc(db, "resources", r.id), stamped(r, true));
        n++;
      }
      if (n) await batch.commit();
      return n;
    },
  },

  favorites: {
    async list() { return (await F.getDocs(userCol("favorites"))).docs.map((d) => ({ ...docData(d), resourceId: d.id })); },
    async add(resourceId) { await F.setDoc(F.doc(userCol("favorites"), resourceId), { resourceId, tags: [], createdAt: F.serverTimestamp() }); },
    async remove(resourceId) { await F.deleteDoc(F.doc(userCol("favorites"), resourceId)); },
    async setTags(resourceId, tags) { await F.updateDoc(F.doc(userCol("favorites"), resourceId), { tags }); },
  },

  mine: {
    async list() {
      const snap = await F.getDocs(F.query(userCol("myResources"), F.orderBy("updatedAt", "desc")));
      return snap.docs.map(docData);
    },
    async save(res) {
      const ref = res.id ? F.doc(userCol("myResources"), res.id) : F.doc(userCol("myResources"));
      const data = stamped(res, !res.id);
      await F.setDoc(ref, data, { merge: true });
      return { ...res, id: ref.id };
    },
    async remove(id) { await F.deleteDoc(F.doc(userCol("myResources"), id)); },
  },

  plans: {
    async list() {
      const snap = await F.getDocs(F.query(userCol("plans"), F.orderBy("createdAt", "desc")));
      return snap.docs.map(docData);
    },
    async save(plan) {
      const ref = plan.id ? F.doc(userCol("plans"), plan.id) : F.doc(userCol("plans"));
      const data = stamped(plan, !plan.id);
      await F.setDoc(ref, data, { merge: true });
      return { ...plan, id: ref.id };
    },
    async remove(id) { await F.deleteDoc(F.doc(userCol("plans"), id)); },
  },

  submissions: {
    async create(resource) {
      const u = requireUser();
      const ref = await F.addDoc(F.collection(db, "submissions"), {
        ownerUid: u.uid, ownerName: u.name || "", sourceId: resource.id || "", resource: clean(resource),
        status: "pending", createdAt: F.serverTimestamp(),
      });
      return { id: ref.id, status: "pending", sourceId: resource.id };
    },
    async listMine() {
      const u = requireUser();
      const snap = await F.getDocs(F.query(F.collection(db, "submissions"), F.where("ownerUid", "==", u.uid)));
      return snap.docs.map(docData);
    },
    async listAll() {
      requireUser();
      const snap = await F.getDocs(F.query(F.collection(db, "submissions"), F.orderBy("createdAt", "desc")));
      return snap.docs.map(docData);
    },
    async approve(sub) {
      requireUser();
      const batch = F.writeBatch(db);
      const resRef = F.doc(F.collection(db, "resources"));
      batch.set(resRef, stamped(sub.resource, true));
      batch.update(F.doc(db, "submissions", sub.id), { status: "approved", resourceId: resRef.id, reviewedAt: F.serverTimestamp() });
      const status = await committed(batch.commit());
      const now = Date.now();
      // 回傳新的官方資源，畫面直接加進清單，不必再向伺服器重讀一次全部資源
      return { status, resource: { ...clean(sub.resource), id: resRef.id, createdAt: now, updatedAt: now } };
    },
    async reject(sub, reason) {
      requireUser();
      const status = await committed(F.updateDoc(F.doc(db, "submissions", sub.id), { status: "rejected", rejectReason: reason, reviewedAt: F.serverTimestamp() }));
      return { status };
    },
  },

  ai: {
    async recommend(need, catalog) {
      requireUser();
      const data = await generateJSON(recommendPrompt(need, catalog), recommendSchema);
      return validateRecommend(data, catalog, need);
    },
    async organize(input) {
      requireUser();
      const data = await generateJSON(organizePrompt(input), organizeSchema);
      return validateOrganize(data, input);
    },
  },
};
