/* 共用畫面元件：資源卡片、登入提示、側邊面板、確認對話框、收藏 */
import { icon } from "./icons.js";
import { esc, monoHTML, kindHTML, toast, errorMessage, $ } from "./util.js";
import { categoryById } from "./catalog.js";
import { state, api, notify, loadFavorites } from "./store.js";

export function cardHTML(res, { showFav = true, extraTags = [], actions = "" } = {}) {
  const fav = state.favorites.has(res.id);
  const tags = [...extraTags.map((t) => ["# " + t, "tag tag-accent"]), [categoryById(res.category).name, "tag"], ...(res.tags || []).slice(0, 2).map((t) => [t, "tag"])];
  return `
    <article class="card">
      ${showFav ? favButton(res, fav) : ""}
      ${monoHTML(res)}
      <div>
        <h3><a class="card-link" href="#/r/${encodeURIComponent(res.id)}">${esc(res.name)}</a></h3>
        ${kindHTML(res)}
      </div>
      <p>${esc(res.desc)}</p>
      <div class="tags">${tags.slice(0, Math.max(3, extraTags.length + 1)).map(([t, cls]) => `<span class="${cls}">${esc(t)}</span>`).join("")}</div>
      ${actions ? `<div class="card-actions">${actions}</div>` : ""}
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
  const close = () => { release(); overlay.remove(); sheet.remove(); document.body.style.overflow = ""; onClose?.(); };
  release = trapFocus(sheet, close);
  overlay.onclick = close;
  sheet.querySelector("[data-close]").onclick = close;
  return { sheet, body: $(".sheet-body", sheet), foot: $(".sheet-foot", sheet), close };
}

export function emptyHTML({ iconName = "inbox", title, text, action = "" }) {
  return `<div class="empty"><div class="empty-icon">${icon(iconName, "icon-lg")}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
}

export function skeletonGrid(n = 8) {
  return `<div class="grid" aria-busy="true" aria-label="載入中">${Array.from({ length: n }, () => '<div class="skeleton" style="height:236px"></div>').join("")}</div>`;
}

export function errorHTML(e, retry = true) {
  return `<div class="notice notice-danger" role="alert">${icon("alert", "icon-sm")}<div>${esc(errorMessage(e))}${retry ? ' <button class="btn-link" data-retry style="font-size:14px;min-height:0">重新載入</button>' : ""}</div></div>`;
}
