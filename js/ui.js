/* 共用畫面元件：資源卡片、登入提示、側邊面板、確認對話框、收藏 */
import { icon } from "./icons.js";
import { esc, monoHTML, catStyle, kindHTML, toast, errorMessage, normalizeTags, $ } from "./util.js";
import { categoryById, CATEGORIES, UNCATEGORIZED, TYPES } from "./catalog.js";
import { state, api, notify, loadFavorites } from "./store.js";
import { openLinkHTML } from "./applinks.js";

export function cardHTML(res, { showFav = true, extraTags = [], actions = "", showTags = false } = {}) {
  const tags = [...extraTags.map((t) => ["# " + t, "tag tag-accent"]), [categoryById(res.category).name, "tag"], ...(res.tags || []).slice(0, 2).map((t) => [t, "tag"])];
  return `
    <article class="card${showTags ? " card-show-tags" : ""}${res.type === "skill" ? " card-skill" : ""}"${catStyle(res)}>
      ${showFav ? favButton(res) : ""}
      ${monoHTML(res)}
      <div>
        <h3><a class="card-link" href="#/r/${encodeURIComponent(res.id)}">${esc(res.name)}</a></h3>
        ${kindHTML(res)}
      </div>
      <p>${esc(res.desc)}</p>
      <div class="tags">${tags.slice(0, Math.max(3, extraTags.length + 1)).map(([t, cls]) => `<span class="${cls}">${esc(t)}</span>`).join("")}</div>
      ${actions ? `<div class="card-actions">${actions}</div>` : ""}
      ${openLinkHTML(res, "open-pill card-open")}
    </article>`;
}

export function favButton(res, fav = state.favorites.has(res.id)) {
  return `<button class="fav-btn" data-fav="${esc(res.id)}" aria-pressed="${fav}" aria-label="${fav ? "取消收藏" : "收藏"} ${esc(res.name)}">${icon("star")}</button>`;
}

/* 收藏按鈕統一處理（事件委派） */
export async function toggleFavorite(id) {
  if (!(await requireLogin("登入後就能收藏工具，換電腦也找得到。"))) return;
  await loadFavorites();
  const had = state.favorites.has(id);
  try {
    if (had) {
      await api().favorites.remove(id);
      state.favorites.delete(id);
    } else {
      await api().favorites.add(id);
      state.favorites.set(id, { resourceId: id, tags: [], createdAt: Date.now() });
    }
    document.querySelectorAll(`[data-fav="${CSS.escape(id)}"]`).forEach((b) => {
      b.setAttribute("aria-pressed", String(!had));
      b.setAttribute("aria-label", b.getAttribute("aria-label").replace(had ? "取消收藏" : "收藏", had ? "收藏" : "取消收藏"));
      if (b.dataset.label !== undefined) b.querySelector("span").textContent = had ? "收藏" : "已收藏";
    });
    toast(had ? "已取消收藏" : "已加入收藏");
    notify("favorites");
  } catch (e) {
    toast(errorMessage(e), { error: true });
  }
}

/* 需要登入的動作：未登入就跳出說明對話框 */
export async function requireLogin(reason = "登入後才能使用這個功能。") {
  if (state.user) return true;
  const ok = await openDialog({
    iconName: "user",
    title: "請先登入",
    text: reason,
    confirm: state.backend.mode === "mock" ? "以示範帳號登入" : "用 Google 登入",
    cancel: "先不要",
  });
  if (!ok) return false;
  try {
    await api().auth.signIn();
  } catch (e) {
    toast(errorMessage(e), { error: true });
  }
  return Boolean(state.user);
}

let lastFocus = null;
function trapFocus(container, onClose) {
  lastFocus = document.activeElement;
  const focusables = () => [...container.querySelectorAll("button, a[href], input, textarea, select, [tabindex]:not([tabindex='-1'])")].filter((el) => !el.disabled && el.offsetParent !== null);
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    if (e.key === "Tab") {
      const f = focusables();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  container.addEventListener("keydown", onKey);
  setTimeout(() => (container.querySelector("[autofocus]") || focusables()[0])?.focus(), 30);
  return () => { container.removeEventListener("keydown", onKey); lastFocus?.focus?.(); };
}

export function openDialog({ iconName = "alert", title, text, confirm = "確定", cancel = "取消", danger = false }) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "overlay";
    const box = document.createElement("div");
    box.className = "dialog";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "dlgTitle");
    box.innerHTML = `
      <div class="dialog-icon">${icon(iconName, "icon-lg")}</div>
      <h2 id="dlgTitle">${esc(title)}</h2>
      ${text ? `<p>${esc(text)}</p>` : ""}
      <div class="actions">
        <button class="btn btn-lg ${danger ? "btn-danger" : "btn-primary"}" data-ok autofocus>${esc(confirm)}</button>
        ${cancel ? `<button class="btn btn-lg btn-secondary" data-cancel>${esc(cancel)}</button>` : ""}
      </div>`;
    document.body.append(overlay, box);
    document.body.style.overflow = "hidden";
    const close = (val) => { release(); overlay.remove(); box.remove(); document.body.style.overflow = ""; resolve(val); };
    const release = trapFocus(box, () => close(false));
    overlay.onclick = () => close(false);
    box.querySelector("[data-ok]").onclick = () => close(true);
    box.querySelector("[data-cancel]")?.addEventListener("click", () => close(false));
  });
}

/* 右側滑出面板，回傳 { body, foot, close } */
export function openSheet({ title, onClose }) {
  const overlay = document.createElement("div");
  overlay.className = "overlay";
  const sheet = document.createElement("aside");
  sheet.className = "sheet";
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-labelledby", "sheetTitle");
  sheet.innerHTML = `
    <div class="sheet-head"><h2 id="sheetTitle">${esc(title)}</h2><button class="icon-btn" data-close aria-label="關閉">${icon("x", "icon-sm")}</button></div>
    <div class="sheet-body"></div>
    <div class="sheet-foot"></div>`;
  document.body.append(overlay, sheet);
  document.body.style.overflow = "hidden";
  let release;
  const close = () => {
    if (!sheet.isConnected) return;
    window.removeEventListener("hashchange", close);
    release(); overlay.remove(); sheet.remove(); document.body.style.overflow = ""; onClose?.();
  };
  release = trapFocus(sheet, close);
  window.addEventListener("hashchange", close, { once: true });
  overlay.onclick = close;
  sheet.querySelector("[data-close]").onclick = close;
  return { sheet, body: $(".sheet-body", sheet), foot: $(".sheet-foot", sheet), close };
}

export function emptyHTML({ title, text, action = "" }) {
  return `<div class="empty"><h2 class="empty-title">${esc(title)}</h2><p>${esc(text)}</p>${action}</div>`;
}

export function skeletonGrid(n = 8) {
  return `<div class="grid" aria-busy="true" aria-label="載入中">${Array.from({ length: n }, () => '<div class="skeleton" style="height:236px"></div>').join("")}</div>`;
}

export function errorHTML(e, retry = true) {
  return `<div class="notice notice-danger" role="alert">${icon("alert", "icon-sm")}<div>${esc(errorMessage(e))}${retry ? ' <button class="btn-link" data-retry style="font-size:14px;min-height:0">重新載入</button>' : ""}</div></div>`;
}

/* 標籤輸入元件：Enter 或逗號新增、× 刪除、點常用標籤加入 */
export function tagEditor(root, { id, initial = [], suggestions = [], max = 8, onChange } = {}) {
  let tags = normalizeTags(initial).slice(0, max);
  root.innerHTML = `
    <div class="tag-input"><span data-chips></span><input id="${id}" maxlength="20" autocomplete="off"></div>
    <p class="field-hint">最多 ${max} 個，每個 20 字以內，輸入後按 Enter。</p>
    <div data-sug></div>`;
  const input = root.querySelector("input");
  const paint = () => {
    root.querySelector("[data-chips]").innerHTML = tags.map((t, i) => `<span class="tag tag-accent">${esc(t)}<button type="button" data-del="${i}" aria-label="移除標籤 ${esc(t)}">${icon("x", "icon-xs")}</button></span>`).join("");
    const sug = suggestions.filter((t) => !tags.includes(t)).slice(0, 12);
    root.querySelector("[data-sug]").innerHTML = sug.length ? `<span class="field-label">常用標籤</span><div class="chip-row">${sug.map((t) => `<button type="button" class="chip" data-add="${esc(t)}">${icon("plus", "icon-sm")}${esc(t)}</button>`).join("")}</div>` : "";
    input.disabled = tags.length >= max;
    input.placeholder = input.disabled ? `已達 ${max} 個上限` : "新增標籤…";
  };
  const set = (next, notify = true) => { tags = normalizeTags(next).slice(0, max); paint(); if (notify) onChange?.(tags); };
  const add = (raw) => {
    const before = tags.length;
    const next = normalizeTags([...tags, ...normalizeTags(raw)]).slice(0, max);
    if (next.length === before && raw.trim()) toast(before >= max ? `最多 ${max} 個標籤` : "這個標籤已經有了", { error: true });
    input.value = "";
    set(next);
    input.focus();
  };
  input.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === ",") && !e.isComposing) { e.preventDefault(); if (input.value.trim()) add(input.value); }
    if (e.key === "Backspace" && !input.value && tags.length) set(tags.slice(0, -1));
  });
  root.addEventListener("click", (e) => {
    const del = e.target.closest("[data-del]");
    if (del) { set(tags.filter((_, i) => i !== Number(del.dataset.del))); input.focus(); return; }
    const sug = e.target.closest("[data-add]");
    if (sug) { add(sug.dataset.add); return; }
    if (e.target.classList.contains("tag-input")) input.focus();
  });
  paint();
  return {
    get: () => { if (input.value.trim()) add(input.value); return [...tags]; },
    set: (next) => set(next, false),
    input,
    box: root.querySelector(".tag-input"),
  };
}

/* 類型篩選按鈕（全部／AI 工具／Skill 範本）；items 給了就顯示數量 */
export function typeTabsHTML(current, items = null) {
  const n = (t) => (items ? ` ${items.filter((r) => t === "all" || r.type === t).length}` : "");
  return [["all", "全部"], ...Object.entries(TYPES)].map(([v, l]) => `<button data-type="${v}" aria-pressed="${current === v}">${l}${n(v)}</button>`).join("");
}

export function typeOptionsHTML() {
  return Object.entries(TYPES).map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
}

export function categoryOptionsHTML() {
  return [...CATEGORIES, UNCATEGORIZED].map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
}

/* 載入失敗：顯示錯誤與「重新載入」 */
export function showLoadError(box, e, onRetry) {
  if (!box?.isConnected) return;
  box.innerHTML = errorHTML(e);
  box.querySelector("[data-retry]")?.addEventListener("click", onRetry);
}
