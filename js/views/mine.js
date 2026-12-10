/* F5 私人資源、F6 AI 自動整理、F7 推薦到官方資源庫 */
import { icon } from "../icons.js";
import { esc, $, toast, withBusy, errorMessage, monoHTML, fmtDate, safeUrl, normalizeTags } from "../util.js";
import { CATEGORIES, UNCATEGORIZED, categoryById } from "../catalog.js";
import { state, api, subscribe } from "../store.js";
import { emptyHTML, errorHTML, openSheet, openDialog, tagEditor } from "../ui.js";

const LIMITS = { name: 40, desc: 200, template: 4000, input: 4000 };
const view = { type: "all", tag: "all", list: [], subs: new Map() };

export async function render(main) {
  main.innerHTML = `
    <div class="container mine-page">
      <header class="page-head">
        <h1>我的資源</h1>
        <p>只有你看得到。覺得好用，也可以推薦到官方資源庫。</p>
      </header>
      <div class="mine-tools" id="mineTools" hidden></div>
      <div id="mineList"><div class="skeleton" style="height:320px"></div></div>
    </div>`;
  await load();
  return subscribe((what) => { if (what === "auth" && state.user) load(); });
}

async function load() {
  try {
    const [list, subs] = await Promise.all([api().mine.list(), api().submissions.listMine()]);
    view.list = list;
    view.subs = latestBySource(subs);
    draw();
  } catch (e) {
    const box = $("#mineList");
    if (!box) return;
    box.innerHTML = errorHTML(e);
    $("[data-retry]", box)?.addEventListener("click", load);
  }
}

/* 同一個私人資源可能送審多次，只看最新一次 */
function latestBySource(subs) {
  const map = new Map();
  for (const s of subs) {
    const prev = map.get(s.sourceId);
    if (!prev || time(s.createdAt) > time(prev.createdAt)) map.set(s.sourceId, s);
  }
  return map;
}
const time = (v) => (typeof v === "number" ? v : v?.toMillis?.() || 0);

function allTags() {
  const count = new Map();
  view.list.forEach((r) => (r.tags || []).forEach((t) => count.set(t, (count.get(t) || 0) + 1)));
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

function draw() {
  const box = $("#mineList");
  const tools = $("#mineTools");
  if (!box) return;
  const list = view.list;
  const tags = allTags().slice(0, 6);
  if (view.tag !== "all" && !tags.includes(view.tag)) view.tag = "all";
  const count = (t) => list.filter((r) => t === "all" || r.type === t).length;

  tools.hidden = false;
  tools.innerHTML = `
    <div class="segmented" role="group" aria-label="類型">
      ${[["all", "全部"], ["tool", "AI 工具"], ["skill", "Skill 範本"]].map(([v, l]) => `<button data-type="${v}" aria-pressed="${view.type === v}">${l} ${count(v)}</button>`).join("")}
    </div>
    <div class="mine-tags" role="group" aria-label="依標籤篩選">
      ${tags.map((t) => `<button class="chip" data-tag="${esc(t)}" aria-pressed="${view.tag === t}"># ${esc(t)}</button>`).join("")}
    </div>
    <button class="btn btn-primary" id="addBtn">${icon("plus", "icon-sm")}新增資源</button>`;
  tools.querySelectorAll("[data-type]").forEach((b) => (b.onclick = () => { view.type = b.dataset.type; draw(); }));
  tools.querySelectorAll("[data-tag]").forEach((b) => (b.onclick = () => { view.tag = view.tag === b.dataset.tag ? "all" : b.dataset.tag; draw(); }));
  $("#addBtn").onclick = () => openEditor();

  if (!list.length) {
    box.innerHTML = emptyHTML({ iconName: "folder", title: "還沒有私人資源", text: "貼上一個網址或一段提示詞，Gemini 會幫你填好名稱、簡介、分類和標籤。", action: `<button class="btn btn-primary" data-first>${icon("spark", "icon-sm")}新增第一個資源</button>` });
    $("[data-first]", box).onclick = () => openEditor();
    return;
  }
  const shown = list.filter((r) => (view.type === "all" || r.type === view.type) && (view.tag === "all" || (r.tags || []).includes(view.tag)));
  box.innerHTML = shown.length
    ? `<ul class="mine-list">${shown.map(rowHTML).join("")}</ul>`
    : emptyHTML({ iconName: "search", title: "沒有符合的資源", text: "換個類型或標籤看看。" });
  box.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => openEditor(view.list.find((r) => r.id === b.dataset.open))));
}

function statusOf(res) {
  const sub = view.subs.get(res.id);
  if (!sub) return { label: "私人", cls: "", note: "" };
  if (sub.status === "pending") return { label: "審核中", cls: "tag-warning", note: `${fmtDate(time(sub.createdAt))}送出`, sub };
  if (sub.status === "approved") return { label: "已加入官方庫", cls: "tag-success", note: `${fmtDate(time(sub.reviewedAt))}核准`, sub };
  return { label: "已退回", cls: "tag-danger", note: fmtDate(time(sub.reviewedAt)), sub };
}

function rowHTML(res) {
  const st = statusOf(res);
  const cat = categoryById(res.category);
  return `
    <li class="mine-row">
      <button class="mine-open" data-open="${esc(res.id)}" aria-label="編輯 ${esc(res.name)}">
        ${monoHTML(res, "sm")}
        <span class="mine-main">
          <strong>${esc(res.name)}</strong>
          <span class="mine-desc">${esc(res.desc || "")}</span>
          <span class="mine-tagrow"><span class="tag">${esc(cat.name)}</span>${(res.tags || []).slice(0, 3).map((t) => `<span class="tag"># ${esc(t)}</span>`).join("")}</span>
        </span>
        <span class="mine-status"><span class="tag ${st.cls}">${st.label}</span>${st.note ? `<small>${esc(st.note)}</small>` : ""}</span>
        ${icon("right", "icon-sm")}
      </button>
      ${st.sub?.status === "rejected" && st.sub.rejectReason ? `<p class="mine-reject">退回原因：${esc(st.sub.rejectReason)}</p>` : ""}
    </li>`;
}

/* ---------- 新增／編輯面板 ---------- */
function openEditor(existing = null) {
  const isNew = !existing;
  const res = existing ? structuredClone(existing) : { type: "tool", name: "", desc: "", category: "other", tags: [], url: "", template: "" };
  const st = existing ? statusOf(existing) : { label: "私人" };
  const canSubmit = !st.sub || st.sub.status === "rejected";
  let snapshot = null;

  const { body, foot, close } = openSheet({ title: isNew ? "新增資源" : "編輯資源" });
  body.innerHTML = `
    <div class="field">
      <label for="aiInput">貼上網址或提示詞</label>
      <div class="ai-row">
        <div class="input-icon">${icon("link", "icon-sm")}<textarea id="aiInput" class="textarea" rows="1" maxlength="${LIMITS.input}" placeholder="https://… 或一段你常用的提示詞"></textarea></div>
        <button type="button" class="btn btn-dark" id="aiBtn" data-busy-label="整理中…">${icon("spark", "icon-sm")}AI 幫我整理</button>
      </div>
    </div>
    <div id="aiNote"></div>
    <div class="field">
      <label for="fName">名稱 <span class="ai-badge" data-ai="name" hidden>${icon("spark", "icon-xs")}AI 建議</span></label>
      <input id="fName" class="input" maxlength="${LIMITS.name}" value="${esc(res.name)}" required>
      <p class="field-error" id="errName" hidden></p>
    </div>
    <div class="field">
      <label for="fDesc">簡介 <span class="ai-badge" data-ai="desc" hidden>${icon("spark", "icon-xs")}AI 建議</span></label>
      <textarea id="fDesc" class="textarea" rows="3" maxlength="${LIMITS.desc}">${esc(res.desc)}</textarea>
    </div>
    <div class="field-row">
      <div class="field">
        <label for="fType">類型 <span class="ai-badge" data-ai="type" hidden>${icon("spark", "icon-xs")}AI 建議</span></label>
        <select id="fType" class="select"><option value="tool">AI 工具</option><option value="skill">Skill 範本</option></select>
      </div>
      <div class="field">
        <label for="fCat">分類 <span class="ai-badge" data-ai="category" hidden>${icon("spark", "icon-xs")}AI 建議</span></label>
        <select id="fCat" class="select">${[...CATEGORIES, UNCATEGORIZED].map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      </div>
    </div>
    <div class="field" id="urlField">
      <label for="fUrl">網址</label>
      <input id="fUrl" class="input" type="url" inputmode="url" placeholder="https://" value="${esc(res.url || "")}">
      <p class="field-error" id="errUrl" hidden></p>
    </div>
    <div class="field" id="tplField">
      <label for="fTpl">提示詞範本 <button type="button" class="btn-link field-action" id="copyTpl">${icon("copy", "icon-sm")}複製</button></label>
      <textarea id="fTpl" class="textarea mono-text" rows="6" maxlength="${LIMITS.template}" placeholder="用 { } 標出要替換的地方，例如：請幫我把 {主題} 整理成大綱">${esc(res.template || "")}</textarea>
    </div>
    <div class="field">
      <label for="fTags">標籤 <span class="ai-badge" data-ai="tags" hidden>${icon("spark", "icon-xs")}AI 建議</span></label>
      <div id="tagBox"></div>
    </div>
    ${canSubmit
      ? `<label class="checkbox"><input type="checkbox" id="fSubmit"><span><strong>儲存後推薦到官方資源庫</strong><br>管理者審核通過後，所有人都看得到。${st.sub?.status === "rejected" ? "上次被退回，修改後可以再送一次。" : ""}</span></label>`
      : `<div class="notice ${st.sub.status === "approved" ? "notice-info" : "notice-warning"}">${icon(st.sub.status === "approved" ? "check" : "inbox", "icon-sm")}<div>${st.sub.status === "approved" ? "這個資源已經加入官方資源庫。這裡的修改只會改你的私人版本。" : "已送出審核，等管理者處理中。"}</div></div>`}
    ${isNew ? "" : `<button type="button" class="btn-link btn-link-danger" id="delBtn">${icon("trash", "icon-sm")}刪除這個資源</button>`}`;
  foot.innerHTML = `<button class="btn btn-secondary" data-cancel>取消</button><button class="btn btn-primary" data-save data-busy-label="儲存中…">儲存</button>`;

  const f = {
    name: $("#fName", body), desc: $("#fDesc", body), type: $("#fType", body), category: $("#fCat", body),
    url: $("#fUrl", body), template: $("#fTpl", body),
  };
  f.type.value = res.type;
  f.category.value = categoryById(res.category).id;
  const tags = tagEditor($("#tagBox", body), { id: "fTags", initial: res.tags, suggestions: allTags(), onChange: () => clearAi("tags") });
  const syncType = () => {
    const skill = f.type.value === "skill";
    $("#urlField", body).hidden = skill;
    $("#tplField", body).hidden = !skill;
  };
  syncType();
  f.type.onchange = () => { syncType(); clearAi("type"); };
  f.category.onchange = () => clearAi("category");
  f.name.oninput = () => { clearAi("name"); showError("errName", ""); };
  f.desc.oninput = () => clearAi("desc");
  f.url.oninput = () => showError("errUrl", "");

  function markAi(key, on) {
    const el = key === "tags" ? $(".tag-input", body) : f[key];
    el?.classList.toggle("ai-filled", on);
    const badge = body.querySelector(`[data-ai="${key}"]`);
    if (badge) badge.hidden = !on;
  }
  function clearAi(key) { markAi(key, false); }
  function showError(id, msg) {
    const el = $(`#${id}`, body);
    el.textContent = msg;
    el.hidden = !msg;
    const input = id === "errName" ? f.name : f.url;
    if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  }
  const current = () => ({ type: f.type.value, name: f.name.value, desc: f.desc.value, category: f.category.value, tags: tags.get(), url: f.url.value, template: f.template.value });
  const fill = (v) => {
    f.type.value = v.type; f.name.value = v.name; f.desc.value = v.desc; f.category.value = categoryById(v.category).id;
    f.url.value = v.url || ""; f.template.value = v.template || ""; tags.set(v.tags || []);
    syncType();
  };

  /* F6：AI 自動整理 */
  $("#aiBtn", body).onclick = (e) => withBusy(e.currentTarget, async () => {
    const input = $("#aiInput", body).value.trim();
    if (!input) { $("#aiInput", body).focus(); toast("先貼上網址或提示詞。", { error: true }); return; }
    try {
      const out = await api().ai.organize(input);
      snapshot = current();
      fill({ ...snapshot, ...out, url: out.url || snapshot.url, template: out.template || snapshot.template, name: out.name || snapshot.name, desc: out.desc || snapshot.desc });
      ["name", "desc", "type", "category", "tags"].forEach((k) => markAi(k, Array.isArray(out[k]) ? out[k].length > 0 : Boolean(out[k])));
      $("#aiNote", body).innerHTML = `<div class="notice notice-info ai-note">${icon("check", "icon-sm")}<div>Gemini 已填好下面的欄位，請確認後再儲存。</div><button type="button" class="btn-link" id="undoAi">還原</button></div>`;
      $("#undoAi", body).onclick = () => {
        fill(snapshot);
        ["name", "desc", "type", "category", "tags"].forEach((k) => markAi(k, false));
        $("#aiNote", body).innerHTML = "";
        toast("已還原成整理前的內容");
      };
      f.name.focus();
    } catch (err) {
      $("#aiNote", body).innerHTML = `<div class="notice notice-danger" role="alert">${icon("alert", "icon-sm")}<div>${esc(errorMessage(err))}</div></div>`;
    }
  });

  $("#copyTpl", body).onclick = async () => {
    try { await navigator.clipboard.writeText(f.template.value); toast("已複製範本"); }
    catch { toast("無法複製，請手動選取文字。", { error: true }); }
  };

  $("#delBtn", body)?.addEventListener("click", async () => {
    const ok = await openDialog({ iconName: "trash", title: `刪除「${existing.name}」？`, text: "刪除後無法復原。已經加入官方資源庫的版本不會被刪除。", confirm: "刪除", danger: true });
    if (!ok) return;
    try {
      await api().mine.remove(existing.id);
      close();
      toast("已刪除");
      load();
    } catch (err) { toast(errorMessage(err), { error: true }); }
  });

  foot.querySelector("[data-cancel]").onclick = close;
  foot.querySelector("[data-save]").onclick = (e) => withBusy(e.currentTarget, async () => {
    const v = current();
    const name = v.name.trim();
    const url = v.type === "tool" ? v.url.trim() : "";
    let bad = false;
    if (!name) { showError("errName", "請輸入名稱。"); bad = true; }
    if (url && !safeUrl(url)) { showError("errUrl", "網址要以 http:// 或 https:// 開頭。"); bad = true; }
    if (bad) { (body.querySelector("[aria-invalid='true']"))?.focus(); return; }
    const data = {
      ...(existing?.id ? { id: existing.id, createdAt: existing.createdAt } : {}),
      type: v.type === "skill" ? "skill" : "tool",
      name: name.slice(0, LIMITS.name),
      desc: v.desc.trim().slice(0, LIMITS.desc),
      category: categoryById(v.category).id,
      tags: normalizeTags(v.tags),
      url: url ? safeUrl(url) : "",
      template: v.type === "skill" ? v.template.slice(0, LIMITS.template) : "",
    };
    const submit = $("#fSubmit", body)?.checked;
    try {
      const saved = await api().mine.save(data);
      existing = existing || saved; // 送審失敗後重按儲存，改為更新同一筆，不會重複新增
      if (submit) await api().submissions.create({ ...data, id: saved.id });
      close();
      toast(submit ? "已儲存，並送出審核" : isNew ? "已新增到我的資源" : "已儲存修改");
      load();
    } catch (err) {
      toast(errorMessage(err), { error: true });
    }
  });
}
