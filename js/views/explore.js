/* F1 探索頁（App Store 式）：探索大標＋搜尋、Today 精選、工具圖示牆、分類貨架；篩選或搜尋時改為結果列表 */
import { icon, GEMINI } from "../icons.js";
import { esc, $, $$, debounce, monoHTML, matchesQuery } from "../util.js";
import { CATEGORIES, categoryById } from "../catalog.js";
import { state, loadResources, subscribe } from "../store.js";
import { cardHTML, skeletonGrid, emptyHTML, errorHTML, typeTabsHTML } from "../ui.js";

const PAGE = 12;
const SHELF = 6;
const HINTS = ["寫期末報告", "讀英文論文", "Python 除錯", "考前複習"];
const view = { cat: "all", type: "all", q: "", shown: PAGE };

export async function render(main) {
  const today = new Date().toLocaleDateString("zh-TW", { month: "long", day: "numeric", weekday: "long" });
  main.innerHTML = `
    <section class="container store-top">
      <header class="store-head">
        <div>
          <p class="store-date">${esc(today)}</p>
          <h1>探索</h1>
        </div>
        <div class="search-box store-search">
          ${icon("search", "icon-sm")}
          <label for="q" class="sr-only">搜尋資源</label>
          <input id="q" type="search" placeholder="搜尋工具、用途或標籤" value="${esc(view.q)}" autocomplete="off">
        </div>
      </header>
      <form class="ask" id="askForm" role="search">
        <label for="askInput" class="sr-only">描述你的作業</label>
        ${GEMINI}
        <input id="askInput" maxlength="500" autocomplete="off" placeholder="描述你的作業，Gemini 幫你排好要用的工具">
        <button class="ask-go" type="submit" aria-label="產生推薦">${icon("send", "icon-sm")}</button>
      </form>
      <div class="hints">${HINTS.map((h) => `<button class="chip" type="button" data-hint="${esc(h)}">${esc(h)}</button>`).join("")}</div>
      <div class="today" id="today" aria-label="今日精選"></div>
    </section>

    <div class="logo-wall" id="logoWall" aria-hidden="true"></div>

    <section class="container all" id="all">
      <div class="all-head">
        <div class="cats" role="group" aria-label="依分類篩選">
          ${[{ id: "all", name: "全部" }, ...CATEGORIES].map((c) => `
            <button class="cat" data-cat="${c.id}" aria-pressed="${view.cat === c.id}">${esc(c.name)}</button>`).join("")}
        </div>
        <div class="segmented" role="group" aria-label="類型">${typeTabsHTML(view.type)}</div>
      </div>
      <h2 class="section-title" id="allTitle" hidden></h2>
      <p class="result-meta" id="meta" aria-live="polite"></p>
      <div id="results">${skeletonGrid()}</div>
    </section>`;

  $("#askForm").onsubmit = (e) => {
    e.preventDefault();
    const text = $("#askInput").value.trim();
    if (!text) { $("#askInput").focus(); return; }
    location.hash = `#/ai?need=${encodeURIComponent(text)}`;
  };
  $$("[data-hint]", main).forEach((b) => (b.onclick = () => { $("#askInput").value = `我要${b.dataset.hint}，`; $("#askInput").focus(); }));
  const setCat = (id) => {
    view.cat = id; view.shown = PAGE;
    $$("[data-cat]", main).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.cat === id)));
    drawResults();
  };
  $$("[data-cat]", main).forEach((b) => (b.onclick = () => setCat(b.dataset.cat)));
  $$("[data-type]", main).forEach((b) => (b.onclick = () => {
    view.type = b.dataset.type; view.shown = PAGE;
    $$("[data-type]", main).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    drawResults();
  }));
  $("#q").addEventListener("input", debounce((e) => {
    view.q = e.target.value; view.shown = PAGE; drawResults();
    if (view.q && window.scrollY < $("#all").offsetTop - 300) $("#all").scrollIntoView({ behavior: "smooth" });
  }, 200));
  $("#results").addEventListener("click", (e) => {
    const go = e.target.closest("[data-shelf]");
    if (go) { setCat(go.dataset.shelf); $("#all").scrollIntoView({ behavior: "smooth" }); }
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
      drawToday();
      drawLogoWall();
      drawResults();
    } catch (e) {
      $("#results").innerHTML = errorHTML(e);
    }
  }
  load();
  const unsub = subscribe((what) => { if (what === "favorites" || what === "auth") drawResults(); });
  return () => { unsub(); stopSpotlight(); };
}

/* Today 精選：步驟輪流亮起，示範使用流程。只在看得到時播放；減少動態效果時不播。 */
let spot = null;
function startSpotlight() {
  stopSpotlight();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const shots = $$(".today-steps");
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
    if (e.isIntersecting) { tick(); timer = setInterval(tick, 1400); }
  }, { threshold: 0.3 });
  io.observe($("#today"));
  spot = () => { io.disconnect(); clearInterval(timer); };
}
function stopSpotlight() { spot?.(); spot = null; }

function drawToday() {
  const el = $("#today");
  const featured = state.resources.filter((r) => r.featured).slice(0, 2);
  if (!featured.length) { el.remove(); return; }
  el.innerHTML = featured.map((r, i) => `
    <article class="today-card${i === 1 ? " dark" : ""}">
      <p class="today-eyebrow">${esc(categoryById(r.category).name)}</p>
      <h2>${esc(r.tagline || r.name)}</h2>
      <ol class="today-steps" aria-label="${esc(r.name)} 使用步驟">
        ${(r.steps || []).slice(0, 4).map((s, n) => `<li class="shot-row step"><span class="shot-num">${n + 1}</span><span>${esc(s)}</span></li>`).join("")}
      </ol>
      <footer class="today-app">
        ${monoHTML(r, "sm")}
        <div><b>${esc(r.name)}</b><small>${esc(r.price || "")}</small></div>
        <a class="pill-btn" href="#/r/${encodeURIComponent(r.id)}" aria-label="查看 ${esc(r.name)}">查看</a>
      </footer>
    </article>`).join("");
  startSpotlight();
}

/* 工具圖示牆：兩排官方圖示反方向緩慢捲動（純裝飾，報讀器略過） */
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

function filtered() {
  return state.resources.filter((r) =>
    (view.cat === "all" || r.category === view.cat) &&
    (view.type === "all" || r.type === view.type) &&
    matchesQuery(r, view.q));
}

/* 貨架的一列：圖示、名稱、一行簡介、查看 */
function appRow(r) {
  return `<article class="app-row">
    ${monoHTML(r, "sm")}
    <div class="app-row-main"><h3><a href="#/r/${encodeURIComponent(r.id)}">${esc(r.name)}</a></h3><p>${esc(r.desc)}</p></div>
    <a class="pill-btn" href="#/r/${encodeURIComponent(r.id)}" tabindex="-1" aria-hidden="true">查看</a>
  </article>`;
}

function drawResults() {
  const box = $("#results");
  if (!box || !state.resourcesLoaded) return;
  const title = $("#allTitle");
  // 沒有篩選：依分類排成貨架
  if (view.cat === "all" && view.type === "all" && !view.q) {
    title.hidden = true;
    box.innerHTML = CATEGORIES.map((c) => {
      const items = state.resources.filter((r) => r.category === c.id);
      if (!items.length) return "";
      return `<section class="shelf" aria-labelledby="shelf-${c.id}">
        <div class="shelf-head"><h2 id="shelf-${c.id}">${esc(c.name)}</h2>${items.length > SHELF ? `<button class="btn-link" data-shelf="${c.id}">查看全部 ${items.length} 項 ${icon("right", "icon-sm")}</button>` : ""}</div>
        <div class="shelf-grid">${items.slice(0, SHELF).map(appRow).join("")}</div>
      </section>`;
    }).join("");
    return;
  }
  const list = filtered();
  title.hidden = false;
  title.textContent = view.q ? `「${view.q}」的結果：${list.length} 項` : `${view.cat === "all" ? "全部" : categoryById(view.cat).name}：${list.length} 項`;
  $("#meta").textContent = "";
  if (!list.length) {
    box.innerHTML = emptyHTML({
      title: "找不到符合的資源",
      text: "換個關鍵字，或直接描述你的作業，讓 Gemini 幫你推薦。",
      action: `<div style="display:flex;gap:12px;justify-content:center"><button class="btn btn-secondary" data-clear>清除篩選</button><a class="btn btn-primary" href="#/ai">去 AI 推薦</a></div>`,
    });
    return;
  }
  box.innerHTML = `<div class="grid">${list.slice(0, view.shown).map((r) => cardHTML(r)).join("")}</div>
    ${list.length > view.shown ? `<div class="more"><button class="btn btn-secondary" data-more>顯示更多（還有 ${list.length - view.shown} 項）</button></div>` : ""}`;
}
