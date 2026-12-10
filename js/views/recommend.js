/* F3 AI 任務推薦：描述任務 → Gemini 挑工具排步驟 → 使用者修改 → 採用存到「我的清單」 */
import { icon } from "../icons.js";
import { esc, $, toast, withBusy, errorMessage, monoHTML, fmtDate } from "../util.js";
import { categoryById } from "../catalog.js";
import { state, api, loadResources, findResource, subscribe } from "../store.js";
import { requireLogin, openSheet, openDialog, errorHTML } from "../ui.js";

const MAX_NEED = 500;
const MAX_STEPS = 8;
const EXAMPLES = [
  "下週要交 3000 字通識報告，還要上台簡報 10 分鐘",
  "要讀 5 篇英文論文寫文獻回顧",
  "Python 作業一直出錯，不知道怎麼除錯",
  "期中考前兩週，想有效率地複習",
];

/* 畫面狀態：draft 是目前正在編輯的清單 */
const view = { need: "", draft: null, savedId: null, dirty: false, mine: [] };
let unsubAuth = null;

export async function render(main) {
  const pending = sessionStorage.getItem("aihub.pendingNeed");
  const editId = sessionStorage.getItem("aihub.editPlan");
  sessionStorage.removeItem("aihub.pendingNeed");
  sessionStorage.removeItem("aihub.editPlan");
  if (pending) { view.need = pending.slice(0, MAX_NEED); view.draft = null; view.savedId = null; view.dirty = false; }

  main.innerHTML = `
    <section class="rec-hero container">
      <h1>說說你要完成什麼。</h1>
      <p class="hero-lead">Gemini 會從資源庫挑出適合的工具，排成你可以照著做的步驟。</p>
      <form class="composer" id="composer">
        <label for="need" class="sr-only">描述你的任務</label>
        <textarea id="need" maxlength="${MAX_NEED}" rows="3" placeholder="例如：下週五要交 3000 字的通識報告，還要上台簡報 10 分鐘。英文文獻我讀得很慢。">${esc(view.need)}</textarea>
        <div class="composer-foot">
          <span class="composer-count" id="needCount" aria-live="polite"></span>
          <button class="btn btn-primary" id="genBtn" type="submit" data-busy-label="Gemini 思考中…">${icon("spark", "icon-sm")}<span id="genLabel">產生推薦</span></button>
        </div>
      </form>
    </section>
    <section class="container rec-body" id="recBody"></section>`;

  const needEl = $("#need");
  const count = () => {
    $("#needCount").textContent = `${needEl.value.length} / ${MAX_NEED} 字`;
    $("#genLabel").textContent = view.draft ? "重新產生推薦" : "產生推薦";
  };
  needEl.oninput = () => { view.need = needEl.value; count(); };
  needEl.onkeydown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $("#composer").requestSubmit(); } };
  count();

  $("#composer").onsubmit = (e) => { e.preventDefault(); generate($("#genBtn")); };

  try {
    await loadResources();
  } catch (e) {
    $("#recBody").innerHTML = errorHTML(e);
    $("#recBody [data-retry]")?.addEventListener("click", () => render(main));
    return;
  }
  if (state.user) view.mine = await api().mine.list().catch(() => []);

  if (editId && state.user) {
    const plan = (await api().plans.list().catch(() => [])).find((p) => p.id === editId);
    if (plan) { view.draft = structuredClone(plan); view.need = plan.need || ""; view.savedId = plan.id; view.dirty = false; needEl.value = view.need; count(); }
  }

  if (pending && !view.draft) generate($("#genBtn"));
  else draw();

  unsubAuth?.();
  unsubAuth = subscribe((what) => { if (what === "auth") draw(); });
  return () => { unsubAuth?.(); unsubAuth = null; };
}

/* ---------- 產生推薦 ---------- */
async function generate(button) {
  const need = view.need.trim();
  if (!need) { $("#need").focus(); toast("先描述一下你的任務。", { error: true }); return; }
  if (view.dirty && !(await confirmDiscard())) return;
  if (!(await requireLogin("登入後就能使用 Gemini 推薦，並把結果存到「我的清單」。"))) return;
  await withBusy(button, async () => {
    $("#recBody").innerHTML = loadingHTML();
    try {
      const result = await api().ai.recommend(need, state.resources);
      view.draft = {
        title: result.title,
        summary: result.summary,
        need,
        steps: result.steps.map((s) => ({ ...s, ...snapshot(s.resourceId) })),
      };
      view.savedId = null;
      view.dirty = false;
      draw();
      toast(`Gemini 排好了 ${view.draft.steps.length} 個步驟，可以直接修改`);
      $("#planTitle")?.focus();
    } catch (e) {
      $("#recBody").innerHTML = `<div class="rec-error">${errorHTML(e, false)}</div>`;
      draw({ keepError: true });
    }
  });
  const label = $("#genLabel");
  if (label) label.textContent = view.draft ? "重新產生推薦" : "產生推薦";
}

function confirmDiscard() {
  return openDialog({ iconName: "refresh", title: "要換一份推薦嗎？", text: "你對目前這份清單的修改還沒儲存，換推薦後會消失。", confirm: "換一份", cancel: "先不要" });
}

/* 每一步記下資源的名稱與類型，資源之後被刪除時清單仍看得懂 */
function snapshot(id) {
  const r = lookup(id);
  return r ? { name: r.name, type: r.type, category: r.category } : {};
}
function lookup(id) {
  return findResource(id) || view.mine.find((m) => m.id === id) || null;
}

/* ---------- 畫面 ---------- */
function draw({ keepError = false } = {}) {
  const body = $("#recBody");
  if (!body) return;
  const errorBox = keepError ? body.querySelector(".rec-error")?.outerHTML || "" : "";
  if (!view.draft) {
    body.innerHTML = errorBox + startHTML();
    body.querySelectorAll("[data-example]").forEach((b) => (b.onclick = () => {
      view.need = b.dataset.example;
      $("#need").value = view.need;
      $("#need").dispatchEvent(new Event("input"));
      $("#need").focus();
    }));
    drawRecent();
    return;
  }
  const d = view.draft;
  body.innerHTML = `
    <div class="rec-layout">
      <article class="plan-card">
        <div class="plan-head">
          <label for="planTitle" class="sr-only">清單名稱</label>
          <input id="planTitle" class="plan-title" maxlength="40" value="${esc(d.title)}">
          <span class="tag">${d.steps.length} 個步驟</span>
        </div>
        <span class="ai-pill">${icon("spark", "icon-sm")}由 Gemini 產生 · 每一步都可以修改</span>
        ${d.summary ? `<p class="plan-summary">${esc(d.summary)}</p>` : ""}
        <ol class="steps-edit" id="steps">${d.steps.map(stepHTML).join("")}</ol>
        ${d.steps.length ? "" : `<p class="steps-empty">清單是空的，自己加入一個工具或 Skill 吧。</p>`}
        <button class="btn-link add-step" id="addStep" ${d.steps.length >= MAX_STEPS ? "disabled" : ""}>${icon("plus", "icon-sm")}自己加入一個工具或 Skill</button>
        <div class="plan-foot">
          <button class="btn-link" id="again">${icon("refresh", "icon-sm")}換個推薦</button>
          <button class="btn btn-lg btn-primary" id="adopt" data-busy-label="儲存中…">${icon("check", "icon-sm")}${view.savedId ? "儲存修改" : "採用並存到我的清單"}</button>
        </div>
      </article>
      <aside class="rec-side">
        <div class="side-card" id="sideSummary">${summaryHTML()}</div>
        <div class="side-card" id="recent" hidden></div>
        <p class="side-note">AI 推薦只會從資源庫中挑選工具，內容可能不完全正確，引用資料前請自己確認來源。</p>
      </aside>
    </div>`;
  if (errorBox) body.insertAdjacentHTML("afterbegin", errorBox);
  bind();
  body.querySelectorAll("[data-action]").forEach(autosize);
  drawRecent();
}

function autosize(el) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + 2}px`;
}

function stepHTML(s, i, all) {
  const r = lookup(s.resourceId);
  const res = r || { id: s.resourceId, name: s.name || "已移除的資源", type: s.type || "tool", category: s.category || "other" };
  const cat = categoryById(res.category);
  const badge = res.type === "skill" ? `<span class="tag tag-success">Skill 範本</span>` : `<span class="tag">${esc(cat.name)}</span>`;
  const nameEl = r && findResource(r.id) ? `<a href="#/r/${encodeURIComponent(r.id)}">${esc(res.name)}</a>` : esc(res.name);
  return `
    <li class="step-edit" data-i="${i}">
      <div class="step-order">
        <button class="icon-btn icon-btn-sm" data-move="-1" aria-label="第 ${i + 1} 步往上移" ${i === 0 ? "disabled" : ""}>${icon("up", "icon-sm")}</button>
        <span class="step-num" aria-hidden="true">${i + 1}</span>
        <button class="icon-btn icon-btn-sm" data-move="1" aria-label="第 ${i + 1} 步往下移" ${i === all.length - 1 ? "disabled" : ""}>${icon("down", "icon-sm")}</button>
      </div>
      <div class="step-main">
        <div class="step-title">${monoHTML(res, "sm")}<h3>${nameEl}</h3>${badge}</div>
        ${s.reason ? `<p class="step-reason">${esc(s.reason)}</p>` : ""}
        <label class="sr-only" for="act${i}">第 ${i + 1} 步要做的事</label>
        <textarea class="textarea step-action" id="act${i}" data-action maxlength="300" rows="2" placeholder="這一步你要做什麼？">${esc(s.action)}</textarea>
      </div>
      <button class="icon-btn step-remove" data-remove aria-label="移除第 ${i + 1} 步：${esc(res.name)}">${icon("x", "icon-sm")}</button>
    </li>`;
}

function summaryHTML() {
  const d = view.draft;
  const used = d.steps.map((s) => lookup(s.resourceId) || { id: s.resourceId, name: s.name || "?", type: s.type || "tool", category: s.category || "other" });
  const tools = used.filter((r) => r.type !== "skill");
  const skills = used.length - tools.length;
  const allFree = tools.length > 0 && tools.every((r) => /免費/.test(r.price || ""));
  const status = view.savedId ? (view.dirty ? "有未儲存的修改" : "已儲存") : "尚未儲存";
  return `
    <h2>這份清單</h2>
    <dl class="side-facts">
      <div><dt>步驟</dt><dd>${d.steps.length} 步</dd></div>
      <div><dt>用到的資源</dt><dd class="mono-stack">${used.slice(0, 6).map((r) => monoHTML(r, "sm")).join("") || "—"}</dd></div>
      <div><dt>工具／Skill</dt><dd>${tools.length} 個工具 · ${skills} 個 Skill</dd></div>
      ${tools.length ? `<div><dt>免費可用</dt><dd class="${allFree ? "ok" : ""}">${allFree ? "都有免費方案" : "部分需付費"}</dd></div>` : ""}
      <div><dt>狀態</dt><dd>${status}</dd></div>
    </dl>`;
}

async function drawRecent() {
  const box = $("#recent") || $("#recentStart");
  if (!box || !state.user) return;
  const plans = (await api().plans.list().catch(() => [])).filter((p) => p.id !== view.savedId).slice(0, 3);
  if (!plans.length || !box.isConnected) return;
  box.hidden = false;
  box.innerHTML = `
    <h2>最近的清單</h2>
    <ul class="recent-list">${plans.map((p) => {
      const first = lookup(p.steps?.[0]?.resourceId) || { id: p.id, name: p.title, type: "tool", category: "other" };
      return `<li><button class="recent-item" data-open="${esc(p.id)}">${monoHTML({ ...first, name: p.title, id: p.id, type: "tool" }, "sm")}<span><strong>${esc(p.title)}</strong><small>${esc(fmtDate(p.createdAt))} · ${p.steps?.length || 0} 個步驟</small></span>${icon("right", "icon-sm")}</button></li>`;
    }).join("")}</ul>
    <a class="btn-link" href="#/plans">查看全部清單 ${icon("right", "icon-sm")}</a>`;
  box.querySelectorAll("[data-open]").forEach((b) => (b.onclick = async () => {
    if (view.dirty && !(await confirmDiscard())) return;
    sessionStorage.setItem("aihub.editPlan", b.dataset.open);
    render($("#main"));
  }));
}

function startHTML() {
  return `
    <div class="rec-start">
      <h2 class="sr-only">開始</h2>
      <p class="rec-start-lead">不知道怎麼描述？從這些例子開始：</p>
      <div class="hints">${EXAMPLES.map((x) => `<button class="chip" type="button" data-example="${esc(x)}">${esc(x)}</button>`).join("")}</div>
      <ol class="rec-how">
        <li><span class="step-num">1</span><div><strong>描述任務</strong><p>寫下作業內容、期限，和你卡住的地方。</p></div></li>
        <li><span class="step-num">2</span><div><strong>檢查與修改</strong><p>Gemini 排好步驟，你可以改順序、刪掉或加入工具。</p></div></li>
        <li><span class="step-num">3</span><div><strong>採用存檔</strong><p>存到「我的清單」，之後照著做就好。</p></div></li>
      </ol>
      <div class="side-card rec-recent-start" id="recentStart" hidden></div>
    </div>`;
}

function loadingHTML() {
  return `<div class="rec-loading" role="status"><span class="spinner" aria-hidden="true"></span><p>Gemini 正在從資源庫挑選工具…</p></div>`;
}

/* ---------- 互動 ---------- */
function bind() {
  const d = view.draft;
  const touch = () => { view.dirty = true; const s = $("#sideSummary"); if (s) s.innerHTML = summaryHTML(); };

  $("#planTitle").oninput = (e) => { d.title = e.target.value; touch(); };
  $("#steps").addEventListener("input", (e) => {
    if (!e.target.matches("[data-action]")) return;
    d.steps[Number(e.target.closest("[data-i]").dataset.i)].action = e.target.value;
    autosize(e.target);
    touch();
  });
  $("#steps").addEventListener("click", (e) => {
    const li = e.target.closest("[data-i]");
    if (!li) return;
    const i = Number(li.dataset.i);
    const move = e.target.closest("[data-move]");
    if (move) {
      const j = i + Number(move.dataset.move);
      if (j < 0 || j >= d.steps.length) return;
      [d.steps[i], d.steps[j]] = [d.steps[j], d.steps[i]];
      view.dirty = true;
      draw();
      ($(`#steps [data-i="${j}"] [data-move="${move.dataset.move}"]:not([disabled])`) || $(`#steps [data-i="${j}"] [data-move]:not([disabled])`))?.focus();
      return;
    }
    if (e.target.closest("[data-remove]")) {
      const name = d.steps[i].name || "這一步";
      d.steps.splice(i, 1);
      view.dirty = true;
      draw();
      toast(`已移除 ${name}`);
      ($(`#steps [data-i="${Math.min(i, d.steps.length - 1)}"] [data-remove]`) || $("#addStep"))?.focus();
    }
  });
  $("#addStep").onclick = openPicker;
  $("#again").onclick = () => generate($("#genBtn"));
  $("#adopt").onclick = (e) => adopt(e.currentTarget);
}

async function adopt(button) {
  const d = view.draft;
  if (!d.steps.length) { toast("清單至少要有一個步驟。", { error: true }); return; }
  if (!d.title.trim()) { $("#planTitle").focus(); toast("幫清單取個名稱吧。", { error: true }); return; }
  if (!(await requireLogin("登入後才能把清單存到「我的清單」。"))) return;
  await withBusy(button, async () => {
    try {
      const plan = {
        ...(view.savedId ? { id: view.savedId, createdAt: d.createdAt } : {}),
        title: d.title.trim().slice(0, 40),
        need: (d.need || view.need).trim().slice(0, MAX_NEED),
        summary: d.summary || "",
        steps: d.steps.map((s) => ({ resourceId: s.resourceId, name: s.name || "", type: s.type || "tool", category: s.category || "other", reason: s.reason || "", action: (s.action || "").trim().slice(0, 300), done: Boolean(s.done) })),
      };
      const saved = await api().plans.save(plan);
      view.savedId = saved.id;
      d.id = saved.id;
      d.createdAt = saved.createdAt;
      view.dirty = false;
      toast(plan.id ? "已儲存修改" : "已存到我的清單");
      draw();
    } catch (e) {
      toast(errorMessage(e), { error: true });
    }
  });
}

/* 自己加入工具：從官方資源與自己的私人資源中挑 */
function openPicker() {
  const d = view.draft;
  const used = new Set(d.steps.map((s) => s.resourceId));
  const pool = [...state.resources, ...view.mine.map((m) => ({ ...m, mine: true }))];
  const { body, foot, close } = openSheet({ title: "加入工具或 Skill" });
  body.innerHTML = `
    <div class="search-box picker-search">${icon("search", "icon-sm")}<label for="pickQ" class="sr-only">搜尋資源</label><input id="pickQ" type="search" placeholder="搜尋名稱、用途或標籤" autocomplete="off" autofocus></div>
    <ul class="picker-list" id="pickList"></ul>`;
  foot.innerHTML = `<button class="btn btn-secondary" data-cancel>取消</button>`;
  foot.querySelector("[data-cancel]").onclick = close;
  const list = $("#pickList", body);
  const paint = (q = "") => {
    const k = q.trim().toLowerCase();
    const hits = pool.filter((r) => !k || [r.name, r.desc, ...(r.tags || [])].join(" ").toLowerCase().includes(k)).slice(0, 40);
    list.innerHTML = hits.length ? hits.map((r) => `
      <li><button class="picker-item" data-pick="${esc(r.id)}" ${used.has(r.id) ? "disabled" : ""}>
        ${monoHTML(r, "sm")}<span><strong>${esc(r.name)}</strong><small>${r.mine ? "我的資源 · " : ""}${r.type === "skill" ? "Skill 範本" : esc(categoryById(r.category).name)}</small></span>
        ${used.has(r.id) ? `<span class="tag">已在清單</span>` : icon("plus", "icon-sm")}
      </button></li>`).join("") : `<li class="picker-empty">找不到符合的資源。</li>`;
  };
  paint();
  $("#pickQ", body).oninput = (e) => paint(e.target.value);
  list.onclick = (e) => {
    const b = e.target.closest("[data-pick]");
    if (!b || b.disabled) return;
    const r = pool.find((x) => x.id === b.dataset.pick);
    if (!r) return;
    d.steps.push({ resourceId: r.id, name: r.name, type: r.type, category: r.category, reason: "", action: r.type === "skill" ? "複製這個 Skill 範本，把 { } 裡的文字換成你的內容。" : "" });
    view.dirty = true;
    close();
    draw();
    $(`#act${d.steps.length - 1}`)?.focus();
  };
}
