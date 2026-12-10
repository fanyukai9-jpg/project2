/* 程式進入點：載入後端、畫導覽列、依網址切換頁面 */
import { icon, LOGO } from "./icons.js";
import { esc, $, toast, errorMessage } from "./util.js";
import { state, initBackend, api, loadFavorites, loadResources, setResources, cachedResources, notify, clearMineCache } from "./store.js";
import { isFirebaseConfigured } from "./config.js";
import { toggleFavorite, requireLogin } from "./ui.js";
import { initTheme, themeButtonHTML, bindThemeButton, toggleTheme, isDark } from "./theme.js";
import { watchReveals, pageIn } from "./motion.js";

const ROUTES = [
  { path: /^\/$/, view: "explore", nav: "explore" },
  { path: /^\/r\/(.+)$/, view: "detail", nav: "explore" },
  { path: /^\/ai$/, view: "recommend", nav: "ai" },
  { path: /^\/favorites$/, view: "favorites", nav: "favorites", auth: true },
  { path: /^\/mine$/, view: "mine", nav: "mine", auth: true },
  { path: /^\/plans$/, view: "plans", nav: "plans", auth: true },
  { path: /^\/admin$/, view: "admin", nav: "admin", auth: true, admin: true },
];
const NAV = [
  { id: "explore", href: "#/", label: "探索" },
  { id: "ai", href: "#/ai", label: "AI 推薦" },
  { id: "favorites", href: "#/favorites", label: "我的收藏" },
  { id: "mine", href: "#/mine", label: "我的資源" },
  { id: "plans", href: "#/plans", label: "我的清單" },
];

let cleanup = null;
let renderId = 0;

/* 網址格式：#/路徑?參數，例如 #/ai?need=… 或 #/ai?plan=ID */
function currentRoute() {
  const [path, qs = ""] = location.hash.replace(/^#/, "").split("?");
  return { path: decodeURIComponent(path) || "/", query: new URLSearchParams(qs) };
}

function renderShell(active) {
  $("#brand").innerHTML = `${LOGO}<span>AI 資源庫</span>`;
  const links = [...NAV, ...(state.user?.isAdmin ? [{ id: "admin", href: "#/admin", label: "管理後台" }] : [])];
  $("#navLinks").innerHTML = links.map((n) => `<a href="${n.href}" ${n.id === active ? 'aria-current="page"' : ""}>${n.label}</a>`).join("");
  activeNav = active;
  setMobileMenu(false);
  renderUser();
}

/* 手機版選單內容：頁面連結＋帳號、深淺色、登入登出（手機上沒有導覽列，這些都放在選單裡） */
let activeNav = "";
function drawMobileMenu() {
  const menu = $("#mobileMenu");
  const u = state.user;
  const links = [...NAV, ...(u?.isAdmin ? [{ id: "admin", href: "#/admin", label: "管理後台" }] : [])];
  menu.innerHTML = `
    ${links.map((n) => `<a href="${n.href}" ${n.id === activeNav ? 'aria-current="page"' : ""}>${n.label}</a>`).join("")}
    <div class="mobile-menu-foot">
      ${u ? `<p>${esc(u.name)}${u.email ? ` · ${esc(u.email)}` : ""}</p>` : ""}
      <button type="button" data-mm="theme">${isDark() ? "切換成淺色模式" : "切換成深色模式"}</button>
      ${state.authReady ? `<button type="button" data-mm="${u ? "logout" : "login"}">${u ? "登出" : state.backend.mode === "mock" ? "登入（示範）" : "用 Google 登入"}</button>` : ""}
    </div>`;
  menu.querySelector('[data-mm="theme"]').onclick = () => { toggleTheme(); renderUser(); };
  const auth = menu.querySelector('[data-mm="login"], [data-mm="logout"]');
  if (auth) auth.onclick = async () => {
    setMobileMenu(false);
    try {
      if (u) { await api().auth.signOut(); toast("已登出"); } else await api().auth.signIn();
    } catch (e) { toast(errorMessage(e), { error: true }); }
  };
}

/* 手機版：上下都沒有導覽列，只有右上角一個不起眼的選單鈕，點了打開全螢幕大字選單 */
const BURGER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h16M4 15h16"/></svg>';
const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
function setMobileMenu(open) {
  const btn = $("#menuToggle"), menu = $("#mobileMenu");
  menu.hidden = !open;
  btn.setAttribute("aria-expanded", String(open));
  btn.setAttribute("aria-label", open ? "關閉選單" : "開啟選單");
  btn.innerHTML = open ? CLOSE : BURGER;
  document.documentElement.classList.toggle("menu-open", open);
  if (open) menu.querySelector("a")?.focus();
}

function renderUser() {
  drawMobileMenu();
  const box = $("#navRight");
  if (!state.authReady) { box.innerHTML = themeButtonHTML(); bindThemeButton(renderUser); return; }
  const u = state.user;
  if (!u) {
    box.innerHTML = `${themeButtonHTML()}<button class="btn btn-sm btn-secondary" id="loginBtn">${state.backend.mode === "mock" ? "登入（示範）" : "用 Google 登入"}</button>`;
    bindThemeButton(renderUser);
    $("#loginBtn").onclick = async () => {
      try { await api().auth.signIn(); } catch (e) { toast(errorMessage(e), { error: true }); }
    };
    return;
  }
  const initial = esc([...(u.name || "?")][0]);
  box.innerHTML = `${themeButtonHTML()}
    <div class="user-menu">
      <button id="userBtn" aria-haspopup="menu" aria-expanded="false" aria-label="帳號選單：${esc(u.name)}">
        ${u.photo ? `<img class="avatar" src="${esc(u.photo)}" alt="" referrerpolicy="no-referrer">` : `<span class="avatar">${initial}</span>`}
      </button>
      <div class="menu" id="userMenu" role="menu" hidden>
        <div class="menu-head"><b>${esc(u.name)}</b><small>${esc(u.email || "")}${u.isAdmin ? " · 管理者" : ""}</small></div>
        <a href="#/mine" role="menuitem">${icon("folder", "icon-sm")}我的資源</a>
        <a href="#/plans" role="menuitem">${icon("list", "icon-sm")}我的清單</a>
        ${u.isAdmin ? `<a href="#/admin" role="menuitem">${icon("shield", "icon-sm")}管理後台</a>` : ""}
        <button role="menuitem" id="logoutBtn">${icon("logout", "icon-sm")}登出</button>
      </div>
    </div>`;
  bindThemeButton(renderUser);
  const btn = $("#userBtn"), menu = $("#userMenu");
  const setOpen = (open) => { menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); if (open) menu.querySelector("a,button")?.focus(); };
  btn.onclick = (e) => { e.stopPropagation(); setOpen(menu.hidden); };
  menu.addEventListener("keydown", (e) => { if (e.key === "Escape") { setOpen(false); btn.focus(); } });
  $("#logoutBtn").onclick = async () => {
    try { await api().auth.signOut(); toast("已登出"); } catch (e) { toast(errorMessage(e), { error: true }); }
  };
}

/* 捲動位置：點進新頁面一律從最上面開始；按返回／前進時回到當時的位置
   每一筆瀏覽紀錄有自己的編號（history.state.k），位置存在 sessionStorage
   不用平滑捲動，因為 Safari 換內容時會中斷平滑捲動，停在半路 */
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
const POS_KEY = "aihub.scroll";
const readPos = () => { try { return JSON.parse(sessionStorage.getItem(POS_KEY)) || {}; } catch { return {}; } };
let positions = readPos();
let saveTimer = 0;
window.addEventListener("scroll", () => {
  const k = history.state?.k;
  if (!k) return;
  positions[k] = window.scrollY;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { sessionStorage.setItem(POS_KEY, JSON.stringify(positions)); } catch { /* 存不了就算了 */ } }, 150);
}, { passive: true });
/* 這次換頁要捲到哪：新開的頁面回傳 0，返回／前進回傳當時的位置 */
function targetScroll() {
  const k = history.state?.k;
  if (k) return positions[k] ?? 0;
  history.replaceState({ ...(history.state || {}), k: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }, "");
  return 0;
}
function scrollToY(y) {
  window.scrollTo({ top: y, left: 0, behavior: "instant" });
}

async function route() {
  const { path, query } = currentRoute();
  const match = ROUTES.map((r) => ({ r, m: path.match(r.path) })).find((x) => x.m) || { r: ROUTES[0], m: [] };
  const { r, m } = match;
  const id = ++renderId;
  renderShell(r.nav);
  cleanup?.();
  cleanup = null;
  const main = $("#main");
  const y = targetScroll();
  scrollToY(0);

  if (r.auth && !state.authReady) {
    // 還在確認登入身分：先放骨架，頁面程式也先下載；有上次的資料就先畫出來
    main.innerHTML = `<div class="container"><div class="skeleton" style="height:320px;margin-top:96px"></div></div>`;
    import(`./views/${r.view}.js`).then((mod) => { if (id === renderId && !state.authReady) mod.preview?.(main); }).catch(() => {});
    return;
  }
  if (r.auth && !state.user) {
    main.innerHTML = loginGate();
    $("#gateLogin", main).onclick = () => requireLogin("登入後才能使用這個頁面");
    return;
  }
  if (r.admin && !state.user?.isAdmin) {
    main.innerHTML = `<div class="container page-head"><h1>沒有存取權限</h1><p>管理後台只開放給管理者使用</p><p><a class="btn btn-primary" href="#/" style="margin-top:16px">回到首頁</a></p></div>`;
    return;
  }
  try {
    const mod = await import(`./views/${r.view}.js`);
    if (id !== renderId) return;
    const result = await mod.render(main, { params: m.slice(1), query });
    if (id !== renderId) { result?.(); return; }
    cleanup = typeof result === "function" ? result : null;
    scrollToY(y);
    if (y) requestAnimationFrame(() => scrollToY(y));
    pageIn(main);
    const h1 = main.querySelector("h1");
    document.title = h1 ? `${h1.textContent.replace(/\s+/g, " ").trim()} · AI 資源庫` : "AI 工具與 Skill 資源庫";
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="container page-head"><h1>頁面載入失敗</h1><p>${esc(errorMessage(e))}</p></div>`;
  }
}

function loginGate() {
  return `<div class="container" style="padding:96px 20px;text-align:center">
    <h1 style="font:600 40px/1.15 var(--font-display);letter-spacing:-0.03em">登入後就能使用</h1>
    <p style="color:var(--color-ink-2);font-size:17px;margin-top:12px">收藏、我的資源、清單與 AI 推薦都會存在你的帳號，換裝置也找得到</p>
    <button class="btn btn-lg btn-primary" id="gateLogin" style="margin-top:28px">${state.backend.mode === "mock" ? "以示範帳號登入" : "用 Google 登入"}</button>
  </div>`;
}

/* 首頁與資源詳細頁只需要官方資源：有快取（或內建初始資料）就先畫出來，不等 Firebase SDK 下載完 */
async function fastFirstPaint() {
  if (!isFirebaseConfigured) return false;
  const { path } = currentRoute();
  if (!isPublicPath(path)) { route(); return false; } // 需要登入的頁面：先放骨架（我的資源有快取就先畫），不等 SDK
  let list = cachedResources();
  if (!list) {
    try { list = (await import("../data/seed.js")).SEED_RESOURCES; } catch { return false; }
  }
  const id = path.startsWith("/r/") ? decodeURIComponent(path.slice(3)) : "";
  if (state.backend || (id && !list.some((r) => r.id === id))) return false; // Firebase 已經好了、或快取裡沒有這個資源，就走正常流程
  setResources(list);
  await route();
  return true;
}

/* Firebase 好了之後重新讀官方資源；和先前畫的資料不同才重畫 */
async function refreshResources() {
  const before = JSON.stringify(state.resources);
  try { await loadResources(true); } catch (e) { console.error(e); return; }
  const { path } = currentRoute();
  if (JSON.stringify(state.resources) !== before && isPublicPath(path)) route();
}
const NO_FAV = /^\/(mine|plans|admin)$/;
const isPublicPath = (path) => path === "/" || path.startsWith("/r/");

async function start() {
  initTheme(renderUser);
  watchReveals($("#main"));
  const painted = fastFirstPaint();
  try {
    await initBackend();
  } catch (e) {
    console.error(e);
    $("#main").innerHTML = `<div class="container page-head"><h1>無法連線到 Firebase</h1><p>請檢查網路連線與 js/config.js 的設定，（${esc(e.message)}）</p></div>`;
    return;
  }
  if (state.backend.mode === "mock") {
    const b = $("#setupBanner");
    b.hidden = false;
    b.textContent = "本機模擬模式：尚未設定 Firebase，資料只存在這個瀏覽器，AI 改用關鍵字比對，設定方式請看 README";
  }
  // 收藏按鈕：全站事件委派
  document.addEventListener("click", (e) => {
    const fav = e.target.closest("[data-fav]");
    if (fav) { e.preventDefault(); e.stopPropagation(); toggleFavorite(fav.dataset.fav); return; }
    if (e.target.closest("[data-skip]")) { e.preventDefault(); $("#main").focus(); return; }
    const jump = e.target.closest("[data-scroll]");
    if (jump) document.getElementById(jump.dataset.scroll)?.scrollIntoView({ behavior: "smooth", block: "start" });
    // 點選單以外的地方就關閉帳號選單
    const menu = $("#userMenu");
    if (menu && !menu.hidden && !e.target.closest(".user-menu")) { menu.hidden = true; $("#userBtn")?.setAttribute("aria-expanded", "false"); }
  });
  window.addEventListener("hashchange", route);
  $("#menuToggle").onclick = () => setMobileMenu($("#mobileMenu").hidden);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#mobileMenu").hidden) { setMobileMenu(false); $("#menuToggle").focus(); }
  });
  matchMedia("(min-width: 901px)").addEventListener("change", (e) => { if (e.matches) setMobileMenu(false); });
  // 官方圖示：載入成功才顯示；失敗或只拿到預設的 16px 小圖就退回字母方塊
  document.addEventListener("load", (e) => {
    const img = e.target;
    if (!img.matches?.("img[data-logo]")) return;
    if (img.naturalWidth && img.naturalWidth < 32) img.remove();
    else img.parentElement?.classList.add("has-logo");
  }, true);
  document.addEventListener("error", (e) => { if (e.target.matches?.("img[data-logo]")) e.target.remove(); }, true);

  const fast = await painted;
  let firstAuth = true;
  api().auth.onChange(async (user) => {
    const changed = !state.authReady || state.user?.uid !== user?.uid || state.user?.isAdmin !== user?.isAdmin;
    if (state.user?.uid !== user?.uid) state.favoritesLoaded = false;
    state.user = user;
    state.authReady = true;
    if (!user) clearMineCache();
    // 我的資源、清單、管理後台用不到收藏，不必等收藏讀完才畫頁面
    const favs = loadFavorites().catch((e) => console.error(e));
    if (NO_FAV.test(currentRoute().path)) favs.then(() => notify("favorites"));
    else await favs;
    // 身分改變時整頁重畫；否則只通知目前頁面更新。先用快取畫好的首頁第一次確認身分時不重畫，只更新導覽列和收藏
    const keep = firstAuth && fast && isPublicPath(currentRoute().path);
    if (changed && !keep) route();
    else { if (keep) renderShell(activeNav); notify("auth"); }
    if (firstAuth && fast) refreshResources();
    firstAuth = false;
  });
  if (!state.authReady && !fast) route();
}

start();
