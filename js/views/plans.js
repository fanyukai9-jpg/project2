/* 我的清單：採用過的 AI 推薦，可以照著做、勾選完成、再編輯 */
import { icon } from "../icons.js";
import { esc, $, toast, errorMessage, fmtDate, copyText, marquee } from "../util.js";
import { api, loadResources, stepResource } from "../store.js";
import { openLinkHTML } from "../applinks.js";
import { emptyHTML, showLoadError, openDialog } from "../ui.js";

let plans = [];
const picked = {}; // 每張清單目前點開的站（沒點過就顯示下一站）

export async function render(main) {
  main.innerHTML = `
    <div class="container plans-page">
      <header class="page-head plans-head">
        <div><h1>我的清單</h1><p>採用過的 AI 推薦都在這裡，做完一站就往下一站</p></div>
        <a class="btn btn-primary" href="#/ai">新的推薦</a>
      </header>
      <div id="planList"><div class="skeleton" style="height:280px"></div></div>
    </div>`;
  await load();
}

async function load() {
  try {
    [plans] = await Promise.all([api().plans.list(), loadResources()]);
    draw();
  } catch (e) {
    showLoadError($("#planList"), e, load);
  }
}

function draw() {
  const box = $("#planList");
  if (!box) return;
  if (!plans.length) {
    box.innerHTML = emptyHTML({ title: "還沒有清單", text: "描述你的作業，Gemini 會排好步驟；按「採用」後就會存到這裡", action: `<a class="btn btn-primary" href="#/ai">開始 AI 推薦</a>` });
    return;
  }
  box.innerHTML = `<div class="plan-grid">${plans.map(planHTML).join("")}</div>`;
  box.querySelectorAll("[data-done]").forEach((b) => (b.onclick = () => toggleStep(b)));
  box.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => { picked[b.dataset.pick] = Number(b.dataset.i); draw(); }));
  box.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => { location.hash = `#/ai?plan=${encodeURIComponent(b.dataset.edit)}`; }));
  box.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => copyPlan(b.dataset.copy)));
  box.querySelectorAll("[data-copy-tpl]").forEach((b) => (b.onclick = () => copyText(stepResource({ resourceId: b.dataset.copyTpl }).template || "", "已複製範本")));
  box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => removePlan(b.dataset.del)));
  // 標題不換行，太長就循環跑動；點標題一樣可以進去編輯
  box.querySelectorAll(".plan-item-head h2").forEach((h) => { marquee(h); h.onclick = () => { location.hash = `#/ai?plan=${encodeURIComponent(h.dataset.plan)}`; }; });
}

function planHTML(p) {
  const steps = p.steps || [];
  const done = steps.filter((s) => s.done).length;
  return `
    <article class="plan-item" aria-labelledby="pt-${esc(p.id)}">
      <header class="plan-item-head">
        <div>
          <h2 id="pt-${esc(p.id)}" data-plan="${esc(p.id)}" title="點一下編輯">${esc(p.title)}</h2>
          <p>${esc(fmtDate(p.createdAt))} · ${steps.length} 個步驟${done === steps.length && steps.length ? " · 全部完成" : ""}</p>
        </div>
        <div class="plan-item-tools">
          <button class="icon-btn" data-copy="${esc(p.id)}" aria-label="複製「${esc(p.title)}」成文字">${icon("copy", "icon-sm")}</button>
          <button class="icon-btn" data-edit="${esc(p.id)}" aria-label="編輯「${esc(p.title)}」">${icon("pen", "icon-sm")}</button>
          <button class="icon-btn" data-del="${esc(p.id)}" aria-label="刪除「${esc(p.title)}」">${icon("trash", "icon-sm")}</button>
        </div>
      </header>
      ${p.need ? `<p class="plan-need">${esc(p.need)}</p>` : ""}
      ${routeHTML(p, steps, done)}
    </article>`;
}

async function toggleStep(btn) {
  const p = plans.find((x) => x.id === btn.dataset.done);
  if (!p) return;
  const i = Number(btn.dataset.i);
  const next = !p.steps[i].done;
  p.steps[i] = { ...p.steps[i], done: next };
  if (next) delete picked[p.id]; // 完成後自動跳到下一站
  try {
    await api().plans.save({ id: p.id, createdAt: p.createdAt, title: p.title, need: p.need || "", summary: p.summary || "", steps: p.steps });
    draw();
    document.querySelector(`[data-pick="${CSS.escape(p.id)}"][aria-current="step"]`)?.focus();
  } catch (e) {
    p.steps[i].done = !next;
    draw();
    toast(errorMessage(e), { error: true });
  }
}

/* 像捷運路線圖：每一步是一站，做完的站塗滿；下面只顯示目前這一站要做什麼 */
function routeHTML(p, steps, done) {
  if (!steps.length) return "";
  const next = steps.findIndex((s) => !s.done);
  const sel = Math.min(picked[p.id] ?? (next < 0 ? steps.length - 1 : next), steps.length - 1);
  const reach = next < 0 ? steps.length - 1 : next;
  const pct = steps.length > 1 ? (reach / (steps.length - 1)) * 100 : 100;
  const s = steps[sel];
  const res = stepResource(s);
  const allDone = next < 0;
  const label = allDone && picked[p.id] === undefined ? "全部完成" : s.done ? `第 ${sel + 1} 站 · 已完成` : sel === next ? `下一站 · 第 ${sel + 1} 站` : `第 ${sel + 1} 站`;
  return `
    <div class="mrt" style="--pct:${pct}%">
      <div class="mrt-scroll">
        <ol class="mrt-line" style="--n:${steps.length}" aria-label="進度：完成 ${done} / ${steps.length} 站">${steps.map((st, i) => {
          const r = stepResource(st);
          return `<li class="st${st.done ? " done" : ""}${i === next ? " next" : ""}">
            <button type="button" data-pick="${esc(p.id)}" data-i="${i}" ${i === sel ? 'aria-current="step"' : ""} aria-label="第 ${i + 1} 站 ${esc(r.name)}，${st.done ? "已完成" : "未完成"}">
              <span class="st-dot" aria-hidden="true"></span><span class="st-name">${esc(r.name)}</span><span class="st-n">第 ${i + 1} 站</span>
            </button>
          </li>`;
        }).join("")}</ol>
      </div>
      <div class="st-card${s.done ? " is-done" : ""}">
        <small>${label}</small>
        <h3>${res.removed ? esc(res.name) : `<a href="#/r/${encodeURIComponent(res.id)}">${esc(res.name)}</a>`}</h3>
        <p>${s.action ? esc(s.action) : `<span class="muted">（還沒寫這一步要做什麼）</span>`}</p>
        <div class="st-actions">
          <button class="btn btn-sm ${s.done ? "btn-secondary" : "btn-primary"}" data-done="${esc(p.id)}" data-i="${sel}">${s.done ? "取消完成" : "完成這一站"}</button>
          ${res.removed ? "" : openLinkHTML(res, "open-pill")}
          ${res.template ? `<button class="btn btn-sm btn-secondary" data-copy-tpl="${esc(res.id)}">${icon("copy", "icon-sm")}複製範本</button>` : ""}
        </div>
      </div>
    </div>`;
}

async function copyPlan(id) {
  const p = plans.find((x) => x.id === id);
  if (!p) return;
  const text = [p.title, ...(p.steps || []).map((s, i) => `${i + 1}. ${stepResource(s).name}：${s.action || ""}`)].join("\n");
  copyText(text, "已複製清單");
}

async function removePlan(id) {
  const p = plans.find((x) => x.id === id);
  if (!p) return;
  const ok = await openDialog({ iconName: "trash", title: `刪除「${p.title}」？`, text: "刪除後無法復原", confirm: "刪除", danger: true });
  if (!ok) return;
  try {
    await api().plans.remove(id);
    plans = plans.filter((x) => x.id !== id);
    draw();
    toast("已刪除清單");
  } catch (e) {
    toast(errorMessage(e), { error: true });
  }
}
