import { icon } from "./icons.js";
import { categoryById, TYPES } from "./catalog.js";

/* 所有使用者或 AI 產生的文字都要先跳脫再放進 HTML，避免 XSS */
export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* 只允許 http(s) 連結，避免 javascript: 等危險網址 */
export function safeUrl(url) {
  try {
    const u = new URL(String(url || "").trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
  } catch {
    return "";
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/* 接受毫秒數或 Firestore Timestamp */
export function toMillis(v) {
  if (typeof v === "number") return v;
  return v?.toMillis?.() || (v?.seconds ? v.seconds * 1000 : 0);
}

export function fmtDate(value) {
  const ms = toMillis(value);
  if (!ms) return "";
  return new Date(ms).toLocaleDateString("zh-TW", { month: "long", day: "numeric" });
}

export function relTime(value) {
  const ms = toMillis(value);
  if (!ms) return "";
  const diff = Date.now() - ms;
  const h = Math.floor(diff / 3600000);
  if (h < 1) return "剛剛";
  if (h < 24) return `${h} 小時前`;
  if (h < 48) return "昨天";
  return fmtDate(ms);
}

/* Skill 範本的分類色（tokens.css 的 --cat-<id>），給色塊、卡片光暈、詳細頁預覽框用 */
export function catStyle(res) {
  return res.type === "skill" ? ` style="--cat:var(--cat-${categoryById(res.category).id})"` : "";
}

const GRADS = 8;
export function monoHTML(res, size = "") {
  const cls = size ? `mono mono-${size}` : "mono";
  if (res.type === "skill") { const c = categoryById(res.category); return `<span class="${cls} mono-skill"${catStyle(res)} aria-hidden="true">${icon(c.icon + "-fill")}</span>`; }
  const name = String(res.name || "?").replace(/^(Google|GitHub|Microsoft)\s+/i, "");
  const letter = [...name.trim()][0] || "?";
  const n = [...String(res.id || res.name)].reduce((a, c) => a + c.charCodeAt(0), 0) % GRADS;
  const logo = logoUrl(res.url);
  const local = logo.startsWith("icons/");
  const img = logo ? `<img class="logo" src="${esc(logo)}" alt="" ${local ? "" : 'loading="lazy" '}decoding="async" referrerpolicy="no-referrer"${local ? "" : " data-logo"}>` : "";
  return `<span class="${cls} g${n}${local ? " has-logo" : ""}" aria-hidden="true">${esc(letter.toUpperCase())}${img}</span>`;
}

/* 官方圖示：內建工具的圖示已存在 icons/ 資料夾（網站自己的檔案，一進來就顯示）
   其他網域才向 Google 圖示服務取得（只送出網域名稱）
   載入失敗或只拿到預設小圖時，app.js 會移除圖片，退回字母方塊 */
const LOCAL_LOGOS = {
  "aistudio.google.com": "png", "apps.ankiweb.net": "png", "bolt.new": "png", "chat.deepseek.com": "png",
  "chatgpt.com": "png", "claude.ai": "png", "consensus.app": "png", "copilot.microsoft.com": "png",
  "cursor.com": "png", "elevenlabs.io": "png", "elicit.com": "png", "elsaspeak.com": "png",
  "gamma.app": "jpg", "gemini.google.com": "png", "github.com": "png", "grok.com": "png",
  "ideogram.ai": "png", "jenni.ai": "png", "lovable.dev": "jpg", "miro.com": "png",
  "notebooklm.google.com": "png", "obsidian.md": "jpg", "otter.ai": "png", "papago.naver.com": "png",
  "photomath.com": "png", "quillbot.com": "png", "quizlet.com": "png", "replit.com": "png",
  "runwayml.com": "png", "scholar.google.com": "png", "scispace.com": "png", "scite.ai": "png",
  "suno.com": "png", "translate.google.com": "png", "v0.app": "png", "windsurf.com": "png",
  "www.adobe.com": "png", "www.beautiful.ai": "png", "www.canva.com": "jpg", "www.capcut.com": "png",
  "www.connectedpapers.com": "png", "www.deepl.com": "png", "www.descript.com": "png", "www.duolingo.com": "png",
  "www.figma.com": "png", "www.forestapp.cc": "png", "www.goodnotes.com": "png", "www.grammarly.com": "png",
  "www.khanmigo.ai": "png", "www.napkin.ai": "png", "www.notion.com": "png", "www.perplexity.ai": "png",
  "www.remove.bg": "png", "www.researchrabbit.ai": "png", "www.semanticscholar.org": "png", "www.wolframalpha.com": "png",
  "www.wordtune.com": "png", "www.zotero.org": "png",
};
export function logoUrl(url) {
  const safe = safeUrl(url);
  if (!safe) return "";
  const host = new URL(safe).hostname;
  if (Object.hasOwn(LOCAL_LOGOS, host)) return `icons/${host}.${LOCAL_LOGOS[host]}?v=2`;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`;
}

export function kindHTML(res) {
  const extra = res.type === "skill" ? "可一鍵複製" : res.price || "";
  return `<div class="kind ${res.type === "skill" ? "skill" : ""}">${TYPES[res.type] || ""}${extra ? " · " + esc(extra) : ""}</div>`;
}

/* 提示訊息 */
export function toast(message, { error = false } = {}) {
  let region = $(".toast-region");
  if (!region) {
    region = document.createElement("div");
    region.className = "toast-region";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    document.body.append(region);
  }
  const el = document.createElement("div");
  el.className = "toast" + (error ? " error" : "");
  el.innerHTML = (error ? icon("alert", "icon-sm") : icon("check", "icon-sm")) + `<span>${esc(message)}</span>`;
  region.append(el);
  setTimeout(() => el.remove(), 2800);
}

/* 讓按鈕在非同步動作期間顯示載入中並停用 */
export async function withBusy(button, task) {
  if (!button) return task();
  const original = button.innerHTML;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.innerHTML = `<span class="spinner" aria-hidden="true"></span>${button.dataset.busyLabel ? `<span>${esc(button.dataset.busyLabel)}</span>` : ""}`;
  try {
    return await task();
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.innerHTML = original;
    }
  }
}

export function errorMessage(err) {
  const code = err?.code || "";
  const map = {
    "permission-denied": "你沒有權限進行這個操作",
    "unavailable": "目前無法連線，請檢查網路後再試一次",
    "auth/popup-blocked": "瀏覽器擋住了登入視窗，請允許彈出視窗後再試一次",
    "auth/unauthorized-domain": "這個網址還沒加入 Firebase 的已授權網域",
    "auth/network-request-failed": "網路連線失敗，請稍後再試",
  };
  const own = /[\u4e00-\u9fff]/.test(err?.message || "") ? err.message : ""; // 自己寫的中文錯誤才直接顯示
  if (!map[code] && !own) console.error(err);
  return map[code] || map[code.replace("firestore/", "")] || own || "發生錯誤，請稍後再試";
}

export function debounce(fn, ms = 200) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function normalizeTags(input) {
  const list = Array.isArray(input) ? input : String(input || "").split(/[,，、\s]+/);
  return [...new Set(list.map((t) => String(t).replace(/^#/, "").trim()).filter(Boolean))].slice(0, 8).map((t) => t.slice(0, 20));
}

/* 複製文字到剪貼簿並提示 */
export async function copyText(text, okMessage = "已複製") {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMessage);
  } catch {
    toast("無法複製，請手動選取文字", { error: true });
  }
}

/* 依出現次數排序標籤（次數相同依筆畫） */
export function tagsByFrequency(tagLists) {
  const count = new Map();
  tagLists.forEach((tags) => (tags || []).forEach((t) => count.set(t, (count.get(t) || 0) + 1)));
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant")).map(([t]) => t);
}

/* 資源是否符合搜尋字（名稱、簡介、標籤） */
export function matchesQuery(res, q) {
  const k = String(q || "").trim().toLowerCase();
  return !k || [res.name, res.desc, ...(res.tags || [])].join(" ").toLowerCase().includes(k);
}

/* 太長的標題：一行顯示，放不下時文字循環往左跑（跑馬燈）
   el 可以是 input（點一下照常編輯，編輯時停止跑動）或一般文字元素；回傳 refresh()，內容改變後呼叫 */
export function marquee(el) {
  const isInput = el.tagName === "INPUT";
  const host = isInput ? el.parentElement : el;
  host.classList.add("marquee-host");
  let box = host.querySelector(":scope > .marquee");
  if (!box) {
    box = document.createElement("span");
    box.className = "marquee";
    box.setAttribute("aria-hidden", "true");
    host.appendChild(box);
  }
  if (isInput) {
    // 跑動的文字要和輸入框裡的文字對齊
    const cs = getComputedStyle(el);
    box.style.padding = `0 ${parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth)}px 0 ${parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth)}px`;
  } else if (!el.querySelector(":scope > .marquee-text")) {
    const span = document.createElement("span");
    span.className = "marquee-text";
    span.textContent = el.textContent;
    el.replaceChildren(span, box);
    el.classList.add("marquee-static");
  }
  const text = () => (isInput ? el.value : el.querySelector(".marquee-text").textContent);
  const refresh = () => {
    const t = text();
    box.innerHTML = `<span class="marquee-track"><span>${esc(t)}</span><span>${esc(t)}</span></span>`;
    const first = box.firstElementChild.firstElementChild;
    const room = isInput ? el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight) : host.clientWidth;
    const w = first.getBoundingClientRect().width - 48; // 扣掉兩段之間的空白
    const over = w > room + 1;
    host.classList.toggle("is-overflow", over);
    // 每秒約跑 40px，至少 6 秒一圈
    if (over) box.style.setProperty("--marquee-dur", `${Math.max(6, (w + 48) / 40)}s`);
  };
  if (isInput) el.addEventListener("input", refresh);
  new ResizeObserver(refresh).observe(host);
  refresh();
  return refresh;
}
