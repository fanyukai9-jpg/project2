/* 我的清單：採用過的 AI 推薦，可以照著做、勾選完成、再編輯 */
import { icon } from "../icons.js";
import { esc, $, toast, errorMessage, monoHTML, fmtDate } from "../util.js";
import { state, api, loadResources, findResource } from "../store.js";
import { emptyHTML, errorHTML, openDialog } from "../ui.js";

let plans = [];

export async function render(main) {
  main.innerHTML = `
    <div class="container plans-page">
      <header class="page-head plans-head">
        <div><h1>我的清單</h1><p>採用過的 AI 推薦都在這裡，做完一步就勾一步。</p></div>
        <a class="btn btn-primary" href="#/ai">${icon("spark", "icon-sm")}新的推薦</a>
      </header>
      <div id="planList"><div class="skeleton" style="height:280px"></div></div>
    </div>`;
  await load();
}

async function load() {
  const box = $("#planList");
  try {
    [plans] = await Promise.all([api().plans.list(), loadResources()]);
    draw();
  } catch (e) {
    if (!box?.isConnected) return;
    box.innerHTML = errorHTML(e);
    $("[data-retry]", box)?.addEventListener("click", load);
  }
}

function draw() {
  const box = $("#planList");
  if (!box) return;
  if (!plans.length) {
    box.innerHTML = emptyHTML({ iconName: "list", title: "還沒有清單", text: "描述你的作業，Gemini 會排好步驟；按「採用」後就會存到這裡。", action: `<a class="btn btn-primary" href="#/ai">${icon("spark", "icon-sm")}開始 AI 推薦</a>` });
    return;
  }
  box.innerHTML = `<div class="plan-grid">${plans.map(planHTML).join("")}</div>`;
  box.querySelectorAll("[data-done]").forEach((cb) => (cb.onchange = () => toggleStep(cb)));
  box.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => { sessionStorage.setItem("aihub.editPlan", b.dataset.edit); location.hash = "#/ai"; }));
  box.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => copyPlan(b.dataset.copy)));
  box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => removePlan(b.dataset.del)));
}

function planHTML(p) {
  const steps = p.steps || [];
  const done = steps.filter((s) => s.done).length;
  const pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
  return `
    <article class="plan-item" aria-labelledby="pt-${esc(p.id)}">
      <header class="plan-item-head">
        <div>
          <h2 id="pt-${esc(p.id)}">${esc(p.title)}</h2>
          <p>${esc(fmtDate(p.createdAt))} · ${steps.length} 個步驟${done === steps.length && steps.length ? " · 全部完成" : ""}</p>
        </div>
        <div class="plan-item-tools">
          <button class="icon-btn" data-copy="${esc(p.id)}" aria-label="複製「${esc(p.title)}」成文字">${icon("copy", "icon-sm")}</button>
          <button class="icon-btn" data-edit="${esc(p.id)}" aria-label="編輯「${esc(p.title)}」">${icon("pen", "icon-sm")}</button>
          <button class="icon-btn" data-del="${esc(p.id)}" aria-label="刪除「${esc(p.title)}」">${icon("trash", "icon-sm")}</button>
        </div>
      </header>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="完成進度"><span style="width:${pct}%"></span></div>
      ${p.need ? `<p class="plan-need">${esc(p.need)}</p>` : ""}
      <ol class="plan-steps">${steps.map((s, i) => {
        const r = findResource(s.resourceId);
        const res = r || { id: s.resourceId, name: s.name || "已移除的資源", type: s.type || "tool", category: s.category || "other" };
        return `<li class="${s.done ? "is-done" : ""}">
          <input type="checkbox" id="d-${esc(p.id)}-${i}" data-done="${esc(p.id)}" data-i="${i}" ${s.done ? "checked" : ""}>
          <label for="d-${esc(p.id)}-${i}" class="sr-only">完成第 ${i + 1} 步</label>
          <div>
            <div class="plan-step-title">${monoHTML(res, "xs")}${r ? `<a href="#/r/${encodeURIComponent(r.id)}">${esc(res.name)}</a>` : `<span>${esc(res.name)}</span>`}</div>
            ${s.action ? `<p>${esc(s.action)}</p>` : ""}
          </div>
        </li>`;
      }).join("")}</ol>
    </article>`;
}

async function toggleStep(cb) {
  const p = plans.find((x) => x.id === cb.dataset.done);
  if (!p) return;
  const i = Number(cb.dataset.i);
  p.steps[i] = { ...p.steps[i], done: cb.checked };
  cb.closest("li").classList.toggle("is-done", cb.checked);
  try {
    await api().plans.save({ id: p.id, createdAt: p.createdAt, title: p.title, need: p.need || "", summary: p.summary || "", steps: p.steps });
    draw();
    $(`#d-${CSS.escape(p.id)}-${i}`)?.focus();
  } catch (e) {
    p.steps[i].done = !cb.checked;
    draw();
    toast(errorMessage(e), { error: true });
  }
}

async function copyPlan(id) {
  const p = plans.find((x) => x.id === id);
  if (!p) return;
  const text = [p.title, ...(p.steps || []).map((s, i) => `${i + 1}. ${findResource(s.resourceId)?.name || s.name}：${s.action || ""}`)].join("\n");
  try { await navigator.clipboard.writeText(text); toast("已複製清單"); }
  catch { toast("無法複製，請手動選取文字。", { error: true }); }
}

async function removePlan(id) {
  const p = plans.find((x) => x.id === id);
  if (!p) return;
  const ok = await openDialog({ iconName: "trash", title: `刪除「${p.title}」？`, text: "刪除後無法復原。", confirm: "刪除", danger: true });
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
