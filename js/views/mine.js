/* F5 私人資源、F6 AI 自動整理、F7 推薦到官方資源庫 */
import { icon } from "../icons.js";
import { esc, $, toast, withBusy, errorMessage, monoHTML, fmtDate, safeUrl, normalizeTags, toMillis, copyText, tagsByFrequency } from "../util.js";
import { categoryById } from "../catalog.js";
import { state, api, subscribe, MINE_CACHE_KEY } from "../store.js";
import { emptyHTML, showLoadError, openSheet, openDialog, tagEditor, typeTabsHTML, typeOptionsHTML, categoryOptionsHTML } from "../ui.js";

const LIMITS = { name: 40, desc: 200, template: 4000, input: 4000 };
const AI_KEYS = ["name", "desc", "type", "category", "tags"];
const view = { type: "all", tag: "all", list: [], subs: new Map() };

/* 上次看到的清單存在這台裝置，下次打開先畫出來，再向 Firebase 讀最新的（登出時清掉） */
function readCache() {
  try { return JSON.parse(localStorage.getItem(MINE_CACHE_KEY) || "null"); } catch { return null; }
}
function saveCache() {
  if (!state.user) return;
  try { localStorage.setItem(MINE_CACHE_KEY, JSON.stringify({ uid: state.user.uid, list: view.list, subs: [...view.subs] })); } catch { /* 空間不足就不快取 */ }
}
function useCache(cache) {
  view.list = cache.list || [];
  view.subs = new Map(cache.subs || []);
  draw();
}

/* 還在確認登入身分時：有上次的清單就先顯示（暫時不能操作） */
export function preview(main) {
  const cache = readCache();
  if (!cache) return;
  shell(main);
  useCache(cache);
  $("#mineTools").inert = true;
  $("#mineList").inert = true;
}

function shell(main) {
  main.innerHTML = `
    <div class="container mine-page">
      <header class="page-head">
        <h1>我的資源</h1>
        <p>只有你看得到，覺得好用，也可以推薦到官方資源庫</p>
      </header>
      <div class="mine-tools" id="mineTools" hidden></div>
      <div id="mineList"><div class="skeleton" style="height:320px"></div></div>
    </div>`;
}

export async function render(main) {
  shell(main);
  const cache = readCache();
  if (cache && cache.uid === state.user?.uid) useCache(cache);
  await load();
  return subscribe((what) => { if (what === "auth" && state.user) load(); });
}

async function load() {
  try {
    const [list, subs] = await Promise.all([api().mine.list(), api().submissions.listMine()]);
    view.list = list;
    view.subs = latestBySource(subs);
    draw();
    saveCache();
  } catch (e) {
    showLoadError($("#mineList"), e, load);
  }
}

/* 同一個私人資源可能送審多次，只看最新一次 */
function latestBySource(subs) {
  const map = new Map();
  for (const s of subs) {
    const prev = map.get(s.sourceId);
    if (!prev || toMillis(s.createdAt) > toMillis(prev.createdAt)) map.set(s.sourceId, s);
  }
  return map;
}

const allTags = () => tagsByFrequency(view.list.map((r) => r.tags));

function draw() {
  const box = $("#mineList");
  const tools = $("#mineTools");
  if (!box) return;
  const list = view.list;
  const tags = allTags().slice(0, 6);
  if (view.tag !== "all" && !tags.includes(view.tag)) view.tag = "all";

  tools.hidden = false;
  tools.innerHTML = `
    <div class="segmented" role="group" aria-label="類型">
      ${typeTabsHTML(view.type, list)}
    </div>
    <div class="mine-tags" role="group" aria-label="依標籤篩選">
      ${tags.map((t) => `<button class="chip" data-tag="${esc(t)}" aria-pressed="${view.tag === t}"># ${esc(t)}</button>`).join("")}
    </div>
    <button class="btn btn-primary" id="addBtn">${icon("plus", "icon-sm")}新增資源</button>`;
  tools.querySelectorAll("[data-type]").forEach((b) => (b.onclick = () => { view.type = b.dataset.type; draw(); }));
  tools.querySelectorAll("[data-tag]").forEach((b) => (b.onclick = () => { view.tag = view.tag === b.dataset.tag ? "all" : b.dataset.tag; draw(); }));
  $("#addBtn").onclick = () => openEditor();

  if (!list.length) {
    box.innerHTML = emptyHTML({ title: "還沒有私人資源", text: "貼上一個網址或一段提示詞，Gemini 會幫你填好名稱、簡介、分類和標籤", action: `<button class="btn btn-primary" data-first>新增第一個資源</button>` });
    $("[data-first]", box).onclick = () => openEditor();
    return;
  }
  const shown = list.filter((r) => (view.type === "all" || r.type === view.type) && (view.tag === "all" || (r.tags || []).includes(view.tag)));
  box.innerHTML = shown.length
    ? `<ul class="mine-list">${shown.map(rowHTML).join("")}</ul>`
    : emptyHTML({ title: "沒有符合的資源", text: "換個類型或標籤看看" });
  box.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => openEditor(view.list.find((r) => r.id === b.dataset.open))));
}

function statusOf(res) {
  const sub = view.subs.get(res.id);
  if (!sub) return { label: "私人", cls: "", note: "" };
  if (sub.status === "pending") return { label: "審核中", cls: "tag-warning", note: `${fmtDate(sub.createdAt)}送出`, sub };
  if (sub.status === "approved") return { label: "已加入官方庫", cls: "tag-success", note: `${fmtDate(sub.reviewedAt)}核准`, sub };
  return { label: "已退回", cls: "tag-danger", note: fmtDate(sub.reviewedAt), sub };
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
          <span class="mine-tagrow">${res.category && res.category !== "other" ? `<span class="tag">${esc(cat.name)}</span>` : ""}${(res.tags || []).slice(0, 3).map((t) => `<span class="tag"># ${esc(t)}</span>`).join("")}</span>
        </span>
        <span class="mine-status"><span class="tag ${st.cls}">${st.label}</span>${st.note ? `<small>${esc(st.note)}</small>` : ""}</span>
        ${icon("right", "icon-sm")}
      </button>
      ${st.sub?.status === "rejected" && st.sub.rejectReason ? `<p class="mine-reject"><span>退回原因：${esc(st.sub.rejectReason)}</span><button class="btn-link" data-open="${esc(res.id)}">修改後重新送審</button></p>` : ""}
    </li>`;
}

/* ---------- 新增／編輯面板 ---------- */
function openEditor(existing = null) {
  const isNew = !existing;
  const res = existing || { type: "tool", name: "", desc: "", category: "other", tags: [], url: "", template: "" };
  const st = statusOf(res);
  const canSubmit = !st.sub || st.sub.status === "rejected";
  let snapshot = null;

  const { body, foot, close } = openSheet({ title: isNew ? "新增資源" : "編輯資源" });
  body.innerHTML = `
    <div class="field">
      <label for="aiInput">貼上網址或提示詞</label>
      <div class="ai-row">
        <div class="input-icon">${icon("link", "icon-sm")}<textarea id="aiInput" class="textarea" rows="1" maxlength="${LIMITS.input}" placeholder="https://… 或一段你常用的提示詞"></textarea></div>
        <button type="button" class="btn btn-outline" id="aiBtn" data-busy-label="整理中…">AI 幫我整理</button>
      </div>
    </div>
    <div id="aiNote"></div>
    <div class="field">
      <label for="fName"><span>名稱 <small class="req">必填</small></span><span class="ai-badge" data-ai="name" hidden>AI 建議</span></label>
      <input id="fName" class="input" maxlength="${LIMITS.name}" value="${esc(res.name)}" required>
      <p class="field-error" id="errName" hidden></p>
    </div>
    <div class="field">
      <label for="fDesc">簡介 <span class="ai-badge" data-ai="desc" hidden>AI 建議</span></label>
      <textarea id="fDesc" class="textarea" rows="3" maxlength="${LIMITS.desc}">${esc(res.desc)}</textarea>
    </div>
    <div class="field-row">
      <div class="field">
        <label for="fType">類型 <span class="ai-badge" data-ai="type" hidden>AI 建議</span></label>
        <select id="fType" class="select">${typeOptionsHTML()}</select>
      </div>
      <div class="field">
        <label for="fCat">分類 <span class="ai-badge" data-ai="category" hidden>AI 建議</span></label>
        <select id="fCat" class="select">${categoryOptionsHTML()}</select>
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
      <label for="fTags">標籤 <span class="ai-badge" data-ai="tags" hidden>AI 建議</span></label>
      <div id="tagBox"></div>
    </div>
    ${canSubmit
      ? (st.sub?.status === "rejected" ? `<div class="notice notice-danger">${icon("alert", "icon-sm")}<div>上次被退回：${esc(st.sub.rejectReason || "")}<br>修改後勾選下方「推薦到官方資源庫」就能再送一次</div></div>` : "")
      : `<div class="notice ${st.sub.status === "approved" ? "notice-info" : "notice-warning"}">${icon(st.sub.status === "approved" ? "check" : "inbox", "icon-sm")}<div>${st.sub.status === "approved" ? "這個資源已經加入官方資源庫，這裡的修改只會改你的私人版本" : "已送出審核，等管理者處理中"}</div></div>`}
    ${isNew ? "" : `<button type="button" class="btn-link btn-link-danger" id="delBtn">${icon("trash", "icon-sm")}刪除這個資源</button>`}`;
  foot.innerHTML = `${canSubmit ? `<label class="checkbox foot-check"><input type="checkbox" id="fSubmit"><span>推薦到官方資源庫<small>管理者核准後所有人都看得到</small></span></label>` : ""}<button class="btn btn-secondary" data-cancel>取消</button><button class="btn btn-primary" data-save data-busy-label="儲存中…">儲存</button>`;

  const f = {
    name: $("#fName", body), desc: $("#fDesc", body), type: $("#fType", body), category: $("#fCat", body),
    url: $("#fUrl", body), template: $("#fTpl", body),
  };
  f.type.value = res.type;
  f.category.value = categoryById(res.category).id;
  const tags = tagEditor($("#tagBox", body), { id: "fTags", initial: res.tags, suggestions: allTags(), onChange: () => markAi("tags") });
  const syncType = () => {
    const skill = f.type.value === "skill";
    $("#urlField", body).hidden = skill;
    $("#tplField", body).hidden = !skill;
  };
  syncType();
  f.type.onchange = () => { syncType(); markAi("type"); };
  f.category.onchange = () => markAi("category");
  f.name.oninput = () => { markAi("name"); showError("errName", ""); };
  f.desc.oninput = () => markAi("desc");
  f.url.oninput = () => showError("errUrl", "");

  /* 標示哪些欄位是 AI 填的；使用者一改就拿掉標示 */
  function markAi(key, on = false) {
    (key === "tags" ? tags.box : f[key]).classList.toggle("ai-filled", on);
    body.querySelector(`[data-ai="${key}"]`).hidden = !on;
  }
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
    if (!input) { $("#aiInput", body).focus(); toast("先貼上網址或提示詞", { error: true }); return; }
    try {
      const out = await api().ai.organize(input);
      snapshot = current();
      fill({ ...snapshot, ...out, url: out.url || snapshot.url, template: out.template || snapshot.template, name: out.name || snapshot.name, desc: out.desc || snapshot.desc });
      AI_KEYS.forEach((k) => markAi(k, Array.isArray(out[k]) ? out[k].length > 0 : Boolean(out[k])));
      $("#aiNote", body).innerHTML = `<div class="notice notice-info ai-note">${icon("check", "icon-sm")}<div>Gemini 已填好下面的欄位，請確認後再儲存</div><button type="button" class="btn-link" id="undoAi">還原</button></div>`;
      $("#undoAi", body).onclick = () => {
        fill(snapshot);
        AI_KEYS.forEach((k) => markAi(k));
        $("#aiNote", body).innerHTML = "";
        toast("已還原成整理前的內容");
      };
      f.name.focus();
    } catch (err) {
      $("#aiNote", body).innerHTML = `<div class="notice notice-danger" role="alert">${icon("alert", "icon-sm")}<div>${esc(errorMessage(err))}</div></div>`;
    }
  });

  $("#copyTpl", body).onclick = () => copyText(f.template.value, "已複製範本");

  $("#delBtn", body)?.addEventListener("click", async () => {
    const ok = await openDialog({ iconName: "trash", title: `刪除「${existing.name}」？`, text: "刪除後無法復原，已經加入官方資源庫的版本不會被刪除", confirm: "刪除", danger: true });
    if (!ok) return;
    try {
      await api().mine.remove(existing.id);
      view.list = view.list.filter((r) => r.id !== existing.id);
      close();
      toast("已刪除");
      draw();
      saveCache();
    } catch (err) { toast(errorMessage(err), { error: true }); }
  });

  foot.querySelector("[data-cancel]").onclick = close;
  foot.querySelector("[data-save]").onclick = (e) => withBusy(e.currentTarget, async () => {
    const v = current();
    const name = v.name.trim();
    const url = v.type === "tool" ? v.url.trim() : "";
    let bad = false;
    if (!name) { showError("errName", "請輸入名稱"); bad = true; }
    if (url && !safeUrl(url)) { showError("errUrl", "網址要以 http:// 或 https:// 開頭"); bad = true; }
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
    const submit = $("#fSubmit", foot)?.checked;
    try {
      const saved = await api().mine.save(data);
      existing = existing || saved; // 送審失敗後重按儲存，改為更新同一筆，不會重複新增
      view.list = [{ ...data, ...saved, updatedAt: Date.now() }, ...view.list.filter((r) => r.id !== saved.id)];
      if (submit) {
        const sub = await api().submissions.create({ ...data, id: saved.id });
        view.subs.set(saved.id, { ...sub, sourceId: saved.id, status: "pending", createdAt: Date.now() });
      }
      close();
      toast(submit ? "已儲存，並送出審核" : isNew ? "已新增到我的資源" : "已儲存修改");
      draw();
      saveCache();
    } catch (err) {
      toast(errorMessage(err), { error: true });
    }
  });
}
