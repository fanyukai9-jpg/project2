/* Firebase 設定
 * Firebase 主控台 → 專案設定 → 你的應用程式 → 網頁應用程式，把 firebaseConfig 的值貼到這裡。
 * 這些值本來就會出現在前端，安全性由 Firestore 規則與「已授權網域」控管。
 * 留空時，網站會以「本機模擬模式」執行（資料存在瀏覽器，AI 改用關鍵字比對），方便開發與展示。
 */
export const firebaseConfig = {
  apiKey: "AIzaSyD1jTqraPrKDengDAdgDbthWrQXyUPJkvc",
  authDomain: "ai-skill-hub-2026.firebaseapp.com",
  projectId: "ai-skill-hub-2026",
  storageBucket: "ai-skill-hub-2026.firebasestorage.app",
  messagingSenderId: "561032492552",
  appId: "1:561032492552:web:69c44aa27a800f435b03bd",
};

/* Firebase AI Logic 使用的 Gemini 模型。模型更新或下架時改這裡。 */
export const GEMINI_MODEL = "gemini-3.5-flash-lite";

/* Firebase JS SDK 版本（由 gstatic CDN 載入） */
export const FIREBASE_SDK_VERSION = "13.5.0";

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
