/* F1 探索頁（對標 apple.com）：大標題＋工具圖示牆、精選磚塊、依作業類型橫向卡片、所有資源 */
import { icon } from "../icons.js";
import { esc, $, $$, debounce, monoHTML, matchesQuery } from "../util.js";
import { CATEGORIES, categoryById } from "../catalog.js";
import { state, loadResources, subscribe } from "../store.js";
import { openLinkHTML, openTarget } from "../applinks.js";
import { cardHTML, skeletonGrid, emptyHTML, errorHTML, typeTabsHTML } from "../ui.js";

const PAGE = 12;
const view = { cat: "all", type: "all", q: "", shown: PAGE };

export async function render(main) {
  main.innerHTML = `
    <section class="tile hero-tile">
      <h1>對的 AI 工具<br>一問就找到</h1>
      <p class="tile-sub">收錄大學生最常用的工具與範本</p>
      <div class="tile-ctas">
        <a class="btn btn-lg btn-primary" href="#/ai">開始 AI 推薦</a>
        <button class="btn btn-lg btn-outline" type="button" data-scroll="all">瀏覽資源庫</button>
      </div>
      <div class="logo-wall" id="logoWall" aria-hidden="true"></div>
    </section>

    <section class="tile-grid" id="featured" aria-label="本週精選"></section>

    <section class="type-row" id="typeRow" aria-labelledby="typeTitle">
      <div class="container type-head">
        <h2 class="row-title" id="typeTitle">依作業類型找 <span>每一類都替你挑好了</span></h2>
        <div class="type-nav">
          <button type="button" class="icon-btn" data-type-nav="-1" aria-label="上一組類型">${icon("left")}</button>
          <button type="button" class="icon-btn" data-type-nav="1" aria-label="下一組類型">${icon("right")}</button>
        </div>
      </div>
      <div class="type-scroll" id="typeScroll"></div>
    </section>

    <section class="container all" id="all">
      <div class="all-head">
        <h2 class="row-title" id="allTitle">所有資源</h2>
        <div class="all-tools">
          <div class="search-box">
            ${icon("search", "icon-sm")}
            <label for="q" class="sr-only">搜尋資源</label>
            <input id="q" type="search" placeholder="搜尋工具、用途或標籤" value="${esc(view.q)}" autocomplete="off">
          </div>
          <div class="segmented" role="group" aria-label="類型">${typeTabsHTML(view.type)}</div>
        </div>
      </div>
      <div class="cats" role="group" aria-label="依分類篩選">
        ${[{ id: "all", name: "全部" }, ...CATEGORIES].map((c) => `
          <button class="cat" data-cat="${c.id}" aria-pressed="${view.cat === c.id}">${esc(c.name)}</button>`).join("")}
      </div>
      <p class="result-meta" id="meta" aria-live="polite"></p>
      <div id="results">${skeletonGrid()}</div>
    </section>`;

  const toAll = () => $("#all").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  $("[data-scroll]", main).onclick = toAll;
  const setCat = (id) => {
    view.cat = id; view.shown = PAGE;
    $$("[data-cat]", main).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.cat === id)));
    drawResults();
  };
  $$("[data-cat]", main).forEach((b) => (b.onclick = () => setCat(b.dataset.cat)));
  // 電腦版左右箭頭：滑鼠也能翻類型卡片，滑到頭尾時對應的箭頭變灰
  const typeEl = $("#typeScroll");
  const syncTypeNav = () => {
    const max = typeEl.scrollWidth - typeEl.clientWidth - 2;
    $("[data-type-nav='-1']", main).disabled = typeEl.scrollLeft <= 2;
    $("[data-type-nav='1']", main).disabled = typeEl.scrollLeft >= max;
  };
  $$("[data-type-nav]", main).forEach((b) => (b.onclick = () => {
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    typeEl.scrollBy({ left: Number(b.dataset.typeNav) * typeEl.clientWidth * 0.75, behavior: smooth ? "smooth" : "auto" });
  }));
  typeEl.addEventListener("scroll", syncTypeNav, { passive: true });
  $("#typeScroll").addEventListener("click", (e) => {
    const card = e.target.closest("[data-pick]");
    if (card) { setCat(card.dataset.pick); toAll(); }
  });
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
      drawFeatured();
      drawTypes();
      syncTypeNav();
      drawResults();
    } catch (e) {
      $("#results").innerHTML = errorHTML(e);
    }
  }
  load();
  const unsub = subscribe((what) => { if (what === "favorites" || what === "auth") drawResults(); });
  return () => { unsub(); stopSpotlight(); };
}

/* 精選磚塊：步驟輪流亮起，示範使用流程，只在看得到時播放；減少動態效果時不播 */
let spot = null;
function startSpotlight() {
  stopSpotlight();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const shots = $$(".tile-shot");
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
  io.observe($("#featured"));
  spot = () => { io.disconnect(); clearInterval(timer); };
}
function stopSpotlight() { spot?.(); spot = null; }

function drawFeatured() {
  const el = $("#featured");
  const featured = state.resources.filter((r) => r.featured).slice(0, 2);
  if (!featured.length) { el.remove(); return; }
  el.innerHTML = featured.map((r, i) => {
    return `<article class="tile${i === 0 ? " tile-dark" : ""}">
      ${monoHTML(r, "xl")}
      <h2>${esc(r.name)}</h2>
      <p class="tile-sub">${esc(r.tagline || r.desc)}</p>
      <div class="tile-ctas">
        <a class="btn btn-lg btn-primary" href="#/r/${encodeURIComponent(r.id)}" aria-label="進一步了解 ${esc(r.name)}">進一步了解</a>
        ${openLinkHTML(r, "btn btn-lg btn-outline")}
      </div>
      <ol class="tile-shot" aria-label="${esc(r.name)} 使用步驟">
        ${(r.steps || []).slice(0, 4).map((s, n) => `<li class="shot-row step"><span class="shot-num">${n + 1}</span><span>${esc(s)}</span></li>`).join("")}
      </ol>
    </article>`;
  }).join("") + `<article class="tile tile-pick" id="todayPick" aria-live="polite"></article>`;
  drawPick(dayPick());
  startSpotlight();
}

/* 精選最後一張「今天推薦」：每天固定推薦一個非精選的 AI 工具，按「換一個」隨機換 */
const pickPool = () => state.resources.filter((r) => r.type === "tool" && !r.featured);
function dayPick() {
  const pool = pickPool();
  const day = Math.floor((Date.now() + 8 * 3600e3) / 86400e3); // 以台灣時間換日
  return pool.length ? pool[day % pool.length] : null;
}
function drawPick(r) {
  const el = $("#todayPick");
  if (!el) return;
  if (!r) { el.remove(); return; }
  el.dataset.id = r.id;
  el.innerHTML = `
    <small class="tile-eyebrow">今天推薦</small>
    ${monoHTML(r, "xl")}
    <h2>${esc(r.name)}</h2>
    <p class="tile-sub">${esc(r.tagline || r.desc)}</p>
    <div class="tile-ctas">
      <a class="btn btn-lg btn-primary" href="#/r/${encodeURIComponent(r.id)}" aria-label="進一步了解 ${esc(r.name)}">進一步了解</a>
      <button type="button" class="btn btn-lg btn-outline" data-repick>換一個</button>
    </div>`;
  $("[data-repick]", el).onclick = () => {
    const pool = pickPool().filter((x) => x.id !== el.dataset.id);
    if (pool.length) drawPick(pool[Math.floor(Math.random() * pool.length)]);
  };
}

/* 依作業類型：可橫向滑動的大卡片，點了就篩選下方的所有資源 */
function drawTypes() {
  const el = $("#typeScroll");
  el.innerHTML = CATEGORIES.map((c) => {
    const items = state.resources.filter((r) => r.category === c.id);
    if (!items.length) return "";
    return `<button type="button" class="type-card" data-pick="${c.id}" style="--photo:url(${esc(new URL(`images/type-${c.id}.jpg?v=1`, location.href).href)})">
      <strong>${esc(c.name)}</strong>
      <span class="type-names">${items.slice(0, 3).map((r) => esc(r.name)).join("、")}${items.length > 3 ? "⋯" : ""}</span>
      ${typeIcons(items)}
    </button>`;
  }).join("");
}

/* 類型卡片左下角的工具圖示列：只放 AI 工具（範本色塊會重複），同一個工具不重複出現 */
function typeIcons(items) {
  const tools = items.filter((r) => r.type === "tool");
  const seen = new Set();
  const icons = (tools.length ? tools : items).filter((r) => { const k = logoKey(r); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4);
  return `<span class="type-icons" aria-hidden="true">${icons.map((r) => monoHTML(r)).join("")}</span>`;
}
const logoKey = (r) => { try { return new URL(r.url).hostname; } catch { return r.id; } };

/* 工具圖示牆：兩排官方圖示反方向緩慢捲動（純裝飾，報讀器略過） */
function drawLogoWall() {
  const el = $("#logoWall");
  if (!el) return;
  const tools = state.resources.filter((r) => r.type === "tool" && r.url);
  if (tools.length < 6) { el.remove(); return; }
  const half = Math.ceil(tools.length / 2);
  const row = (list, reverse) => {
    // 每份至少約 2000px 寬，大螢幕也不會出現空白；內容放兩份，捲到一半時無縫接回開頭
    const once = list.map((r) => { const t = openTarget(r); return `<a class="logo-tile" href="${esc(t.href)}"${t.external ? ' target="_blank" rel="noopener noreferrer"' : ""} tabindex="-1" title="開啟 ${esc(r.name)}">${monoHTML(r)}</a>`; }).join("");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return `<div class="logo-track"><div class="logo-set">${once}</div></div>`;
    const tiles = once.repeat(Math.max(1, Math.ceil(2000 / (list.length * 104))));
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

function drawResults() {
  const box = $("#results");
  if (!box || !state.resourcesLoaded) return;
  const list = filtered();
  const title = $("#allTitle");
  title.textContent = view.q ? `「${view.q}」的結果` : view.cat === "all" ? "所有資源" : categoryById(view.cat).name;
  $("#meta").textContent = `共 ${list.length} 項`;
  if (!list.length) {
    box.innerHTML = emptyHTML({
      title: "找不到符合的資源",
      text: "換個關鍵字，或直接描述你的作業，讓 Gemini 幫你推薦",
      action: `<div style="display:flex;gap:12px;justify-content:center"><button class="btn btn-secondary" data-clear>清除篩選</button><a class="btn btn-primary" href="#/ai">去 AI 推薦</a></div>`,
    });
    return;
  }
  box.innerHTML = `<div class="grid">${list.slice(0, view.shown).map((r) => cardHTML(r)).join("")}</div>
    ${list.length > view.shown ? `<div class="more"><button class="btn btn-secondary" data-more>顯示更多（還有 ${list.length - view.shown} 項）</button></div>` : ""}`;
}
