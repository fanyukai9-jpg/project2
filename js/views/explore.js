/* F1 探索頁：搜尋、分類篩選、精選與資源卡片 */
import { icon } from "../icons.js";
import { esc, $, $$, debounce, monoHTML, matchesQuery } from "../util.js";
import { CATEGORIES } from "../catalog.js";
import { state, loadResources, subscribe } from "../store.js";
import { cardHTML, skeletonGrid, emptyHTML, errorHTML, typeTabsHTML } from "../ui.js";
import { splitHeadline } from "../motion.js";

const PAGE = 12;
const HINTS = ["寫期末報告", "讀英文論文", "Python 除錯", "考前複習"];
const view = { cat: "all", type: "all", q: "", shown: PAGE };

export async function render(main) {
  main.innerHTML = `
    <section class="hero container">
      <h1>對的 AI 工具，<br>一問就找到。</h1>
      <p class="hero-lead">收錄大學生最常用的 AI 工具與 Skill 範本。描述你的作業，Gemini 幫你挑好工具、排好步驟。</p>
      <div class="hero-ctas"><a class="btn btn-lg btn-primary" href="#/ai">開始 AI 推薦</a><button class="btn-link" data-scroll="all">瀏覽資源庫 ${icon("right", "icon-sm")}</button></div>
      <form class="ask" id="askForm" role="search">
        <label for="askInput" class="sr-only">描述你的任務</label>
        ${icon("spark")}
        <input id="askInput" maxlength="500" autocomplete="off" placeholder="描述你的任務，例如：下週要交 3000 字報告，還要上台簡報">
        <button class="ask-go" type="submit" aria-label="產生 AI 推薦">${icon("send", "icon-sm")}</button>
      </form>
      <div class="hints">${HINTS.map((h) => `<button class="chip" type="button" data-hint="${esc(h)}">${esc(h)}</button>`).join("")}</div>
    </section>

    <div class="logo-wall" id="logoWall" aria-hidden="true"></div>

    <div class="cats container" role="group" aria-label="依分類篩選">
      ${[{ id: "all", name: "全部", icon: "grid" }, ...CATEGORIES].map((c) => `
        <button class="cat" data-cat="${c.id}" aria-pressed="${view.cat === c.id}"><span class="cat-icon">${icon(c.icon, "icon-lg")}</span>${esc(c.name)}</button>`).join("")}
    </div>

    <section class="features" id="features" aria-label="本週精選"></section>

    <section class="container all" id="all">
      <div class="all-head">
        <h2 class="section-title" id="allTitle">所有資源。</h2>
        <div class="all-tools">
          <div class="search-box">
            ${icon("search", "icon-sm")}
            <label for="q" class="sr-only">搜尋資源</label>
            <input id="q" type="search" placeholder="搜尋工具、用途或標籤" value="${esc(view.q)}" autocomplete="off">
          </div>
          <div class="segmented" role="group" aria-label="類型">
            ${typeTabsHTML(view.type)}
          </div>
        </div>
      </div>
      <p class="result-meta" id="meta" aria-live="polite"></p>
      <div id="results">${skeletonGrid()}</div>
    </section>`;

  splitHeadline($(".hero h1", main));
  const go = (text) => { location.hash = `#/ai?need=${encodeURIComponent(text)}`; };
  $("#askForm").onsubmit = (e) => {
    e.preventDefault();
    const text = $("#askInput").value.trim();
    if (!text) { $("#askInput").focus(); return; }
    go(text);
  };
  $$("[data-hint]", main).forEach((b) => (b.onclick = () => { $("#askInput").value = `我要${b.dataset.hint}，`; $("#askInput").focus(); }));
  $$("[data-cat]", main).forEach((b) => (b.onclick = () => {
    view.cat = b.dataset.cat; view.shown = PAGE;
    $$("[data-cat]", main).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    drawResults();
    if (window.scrollY < $("#all").offsetTop - 200) $("#all").scrollIntoView({ behavior: "smooth" });
  }));
  $$("[data-type]", main).forEach((b) => (b.onclick = () => {
    view.type = b.dataset.type; view.shown = PAGE;
    $$("[data-type]", main).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    drawResults();
  }));
  $("#q").addEventListener("input", debounce((e) => { view.q = e.target.value; view.shown = PAGE; drawResults(); }, 150));
  $("#results").addEventListener("click", (e) => {
    if (e.target.closest("[data-more]")) { view.shown += PAGE; drawResults(); }
    if (e.target.closest("[data-clear]")) {
      Object.assign(view, { q: "", cat: "all", type: "all", shown: PAGE });
      $("#q").value = "";
      main.querySelectorAll("[data-cat], [data-type]").forEach((x) => x.setAttribute("aria-pressed", String((x.dataset.cat || x.dataset.type) === "all")));
      drawResults();
    }
    if (e.target.closest("[data-retry]")) load();
  });

  async function load() {
    try {
      await loadResources();
      drawLogoWall();
      drawFeatures();
      drawResults();
    } catch (e) {
      $("#results").innerHTML = errorHTML(e);
    }
  }
  load();
  const unsub = subscribe((what) => { if (what === "favorites" || what === "auth") drawResults(); });
  return () => { unsub(); stopSpotlight(); };
}

/* 精選區：步驟輪流亮起，示範使用流程。只在看得到時播放；減少動態效果時不播。 */
let spot = null;
function startSpotlight() {
  stopSpotlight();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const shots = $$(".feature-shot");
  if (!shots.length) return;
  let step = 0, timer = 0;
  const tick = () => {
    shots.forEach((s) => {
      const rows = $$(".shot-row.step", s);
      rows.forEach((r, i) => r.classList.toggle("on", i === step % rows.length));
    });
    step++;
  };
  const io = new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (e.isIntersecting) { tick(); timer = setInterval(tick, 1100); }
  }, { threshold: 0.3 });
  io.observe($("#features"));
  spot = () => { io.disconnect(); clearInterval(timer); };
}
function stopSpotlight() { spot?.(); spot = null; }

function filtered() {
  return state.resources.filter((r) =>
    (view.cat === "all" || r.category === view.cat) &&
    (view.type === "all" || r.type === view.type) &&
    matchesQuery(r, view.q));
}

function drawResults() {
  const box = $("#results");
  if (!box || !state.resourcesLoaded) return;
  const list = filtered();
  $("#allTitle").innerHTML = view.cat === "all" && view.type === "all" && !view.q
    ? `所有資源。<span>${state.resources.length} 項，持續更新。</span>`
    : `找到 ${list.length} 項。`;
  $("#meta").textContent = "";
  if (!list.length) {
    box.innerHTML = emptyHTML({
      iconName: "search", title: "找不到符合的資源",
      text: "換個關鍵字，或直接描述你的作業，讓 AI 幫你推薦。",
      action: `<div style="display:flex;gap:12px;justify-content:center"><button class="btn btn-secondary" data-clear>清除篩選</button><a class="btn btn-primary" href="#/ai">去 AI 推薦</a></div>`,
    });
    return;
  }
  box.innerHTML = `<div class="grid">${list.slice(0, view.shown).map((r) => cardHTML(r)).join("")}</div>
    ${list.length > view.shown ? `<div class="more"><button class="btn btn-secondary" data-more>顯示更多資源（還有 ${list.length - view.shown} 項）</button></div>` : ""}`;
}

function drawFeatures() {
  const el = $("#features");
  const featured = state.resources.filter((r) => r.featured).slice(0, 2);
  if (!featured.length) { el.remove(); return; }
  el.innerHTML = `<div class="feature-grid">${featured.map((r, i) => `
    <article class="feature ${i === 1 ? "dark" : ""}">
      <h2>${esc(r.name)}</h2>
      <p>${esc(r.tagline || r.desc)}</p>
      <div class="feature-ctas"><a class="btn btn-primary" href="#/r/${encodeURIComponent(r.id)}">了解更多</a><button class="btn btn-outline fav-pill" data-fav="${esc(r.id)}" data-label aria-pressed="${state.favorites.has(r.id)}" aria-label="${state.favorites.has(r.id) ? "取消收藏" : "收藏"} ${esc(r.name)}">${icon("star", "icon-sm")}<span>${state.favorites.has(r.id) ? "已收藏" : "收藏"}</span></button></div>
      <div class="feature-shot" aria-hidden="true">
        <div class="shot-row">${monoHTML(r, "xs")}<div><b>${esc(r.name)}</b><small>${esc(r.tags?.join(" · ") || "")}</small></div></div>
        ${(r.steps || []).slice(0, 4).map((s, n) => `<div class="shot-row step"><span class="shot-num">${n + 1}</span><div>${esc(s)}</div></div>`).join("")}
      </div>
    </article>`).join("")}</div>`;
  startSpotlight();
}

/* 首頁工具圖示牆：兩排官方圖示反方向緩慢捲動（純裝飾，報讀器略過） */
function drawLogoWall() {
  const el = $("#logoWall");
  if (!el) return;
  const tools = state.resources.filter((r) => r.type === "tool" && r.url);
  if (tools.length < 6) { el.remove(); return; }
  const half = Math.ceil(tools.length / 2);
  const row = (list, reverse) => {
    // 每份至少約 2000px 寬，大螢幕也不會出現空白；內容放兩份，捲到一半時無縫接回開頭
    const once = list.map((r) => `<span class="logo-tile" title="${esc(r.name)}">${monoHTML(r)}</span>`).join("");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return `<div class="logo-track"><div class="logo-set">${once}</div></div>`;
    const tiles = once.repeat(Math.max(1, Math.ceil(2000 / (list.length * 92))));
    return `<div class="logo-track${reverse ? " reverse" : ""}"><div class="logo-set">${tiles}</div><div class="logo-set dup">${tiles}</div></div>`;
  };
  el.innerHTML = row(tools.slice(0, half), false) + row(tools.slice(half), true);
}
