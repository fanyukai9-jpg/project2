/* F8 管理後台：審核使用者推薦、維護官方資源庫 */
import { icon } from "../icons.js";
import { esc, $, toast, withBusy, errorMessage, monoHTML, relTime, fmtDate, safeUrl, normalizeTags, toMillis, copyText, debounce, matchesQuery } from "../util.js";
import { TYPES, categoryById } from "../catalog.js";
import { SEED_RESOURCES } from "../../data/seed.js";
import { state, api, loadResources, setResources } from "../store.js";
import { openSheet, openDialog, emptyHTML, showLoadError, tagEditor, typeTabsHTML, typeOptionsHTML, categoryOptionsHTML } from "../ui.js";

/* 與 CSS 的版面斷點相同：窄螢幕時清單與詳細內容上下排列 */
const NARROW = "(max-width: 900px)";

const view = { section: "pending", type: "all", selected: null, subs: [], q: "" };
const SECTIONS = [
  { group: "審核", items: [{ id: "pending", label: "待審核", icon: "inbox" }, { id: "done", label: "已處理", icon: "check" }] },
  { group: "官方資源庫", items: [{ id: "resources", label: "所有資源", icon: "grid" }] },
  { group: "系統", items: [{ id: "admins", label: "管理者名單", icon: "shield" }] },
];

export async function render(main) {
  main.innerHTML = `
    <div class="admin">
      <nav class="admin-nav" id="adminNav" aria-label="管理後台"></nav>
      <section class="admin-list" id="adminList" aria-labelledby="adminTitle"></section>
      <section class="admin-detail" id="adminDetail" aria-label="詳細內容"></section>
    </div>`;
  await refresh();
}

async function refresh() {
  try {
    const [subs] = await Promise.all([api().submissions.listAll(), loadResources(true)]);
    view.subs = subs.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    draw();
  } catch (e) {
    showLoadError($("#adminList"), e, refresh);
  }
}

const pending = () => view.subs.filter((s) => s.status === "pending");
const done = () => view.subs.filter((s) => s.status !== "pending").sort((a, b) => toMillis(b.reviewedAt) - toMillis(a.reviewedAt));

function draw() {
  if (!$("#adminNav")) return;
  drawNav();
  drawList();
  drawDetail();
}

function drawNav() {
  const counts = { pending: pending().length, done: done().length, resources: state.resources.length };
  $("#adminNav").innerHTML = SECTIONS.map((g) => `
    <p class="admin-group">${g.group}</p>
    ${g.items.map((it) => `<button class="admin-nav-item" data-section="${it.id}" ${view.section === it.id ? 'aria-current="page"' : ""}>
      ${icon(it.icon, "icon-sm")}<span>${it.label}</span>${counts[it.id] !== undefined ? `<span class="${it.id === "pending" && counts.pending ? "count count-accent" : "count"}">${counts[it.id]}</span>` : ""}
    </button>`).join("")}`).join("") + `
    <div class="admin-me">${monoHTML({ id: state.user.uid, name: state.user.name, type: "tool" }, "xs")}<span><strong>${esc(state.user.name)}</strong><small>管理者 · 已登入</small></span></div>`;
  $("#adminNav").querySelectorAll("[data-section]").forEach((b) => (b.onclick = () => {
    view.section = b.dataset.section;
    view.selected = null;
    view.type = "all";
    view.q = "";
    draw();
  }));
}

/* ---------- 中間清單 ---------- */
function drawList() {
  const box = $("#adminList");
  const s = view.section;
  if (s === "admins") {
    box.innerHTML = `<header class="admin-head"><h1 id="adminTitle">管理者名單</h1><p>管理者身分存在 Firestore 的 admins 集合</p></header>`;
    return;
  }
  if (s === "resources") {
    box.innerHTML = `
      <header class="admin-head">
        <div class="admin-head-row"><h1 id="adminTitle">所有資源</h1><button class="btn btn-sm btn-primary" id="newRes">${icon("plus", "icon-sm")}新增</button></div>
        <p>所有人都看得到的官方資源</p>
        <div class="search-box admin-search">${icon("search", "icon-sm")}<label for="adminQ" class="sr-only">搜尋官方資源</label><input id="adminQ" type="search" placeholder="搜尋名稱或標籤" value="${esc(view.q)}"></div>
        ${typeTabs(state.resources)}
      </header>
      <div id="adminItems">${resourceItemsHTML()}</div>`;
    $("#newRes").onclick = () => editResource();
    $("#adminQ").oninput = debounce((e) => { view.q = e.target.value; $("#adminItems").innerHTML = resourceItemsHTML(); }, 150);
  } else {
    const all = s === "pending" ? pending() : done();
    const list = all.filter((x) => view.type === "all" || x.resource?.type === view.type);
    box.innerHTML = `
      <header class="admin-head">
        <h1 id="adminTitle">${s === "pending" ? "待審核" : "已處理"}</h1>
        <p>${s === "pending" ? "使用者推薦到官方庫的資源" : "核准與退回的紀錄"}</p>
        ${typeTabs(all.map((x) => x.resource || {}))}
      </header>
      ${list.length ? `<ul class="admin-items">${list.map((x) => itemHTML({
        key: x.id, res: x.resource || {},
        meta: `${TYPES[x.resource?.type] || ""} · ${categoryById(x.resource?.category).name} · ${esc(x.ownerName || "使用者")}`,
        when: s === "pending" ? relTime(x.createdAt) : "",
        badge: s === "done" ? (x.status === "approved" ? `<span class="tag tag-success">已核准</span>` : `<span class="tag tag-danger">已退回</span>`) : "",
      })).join("")}</ul>` : `<div class="admin-empty"><p>${s === "pending" ? "目前沒有待審核的資源" : "還沒有處理過的紀錄"}</p>${s === "pending" ? `<button class="btn btn-secondary btn-sm admin-empty-go" data-goto="done">查看已處理</button>` : ""}</div>`}`;
  }
  // 事件委派：清單內容重畫後不必重新綁定
  box.onclick = (e) => {
    const type = e.target.closest("[data-type]");
    if (type) { view.type = type.dataset.type; drawList(); return; }
    if (e.target.closest("[data-goto]")) { view.section = "done"; draw(); return; }
    if (e.target.closest("#seedBtn")) { withBusy(e.target.closest("#seedBtn"), importSeed); return; }
    const pick = e.target.closest("[data-pick]");
    if (!pick) return;
    view.selected = pick.dataset.pick;
    box.querySelectorAll("[data-pick]").forEach((b) => (b === pick ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    drawDetail();
    if (matchMedia(NARROW).matches) $("#adminDetail").scrollIntoView({ behavior: "smooth", block: "start" });
  };
  if (!view.selected && !matchMedia(NARROW).matches) {
    const first = box.querySelector("[data-pick]");
    if (first) { view.selected = first.dataset.pick; first.setAttribute("aria-current", "true"); }
  }
}

function resourceItemsHTML() {
  if (!state.resources.length) {
    return `<div class="admin-empty">${emptyHTML({ title: "官方資源庫是空的", text: `先匯入網站內建的 ${SEED_RESOURCES.length} 個初始資源，再慢慢增修`, action: `<button class="btn btn-primary" id="seedBtn" data-busy-label="匯入中…">${icon("upload", "icon-sm")}匯入初始資源</button>` })}</div>`;
  }
  const list = state.resources.filter((r) => (view.type === "all" || r.type === view.type) && matchesQuery(r, view.q));
  const have = new Set(state.resources.map((r) => r.id));
  const missing = SEED_RESOURCES.filter((r) => !have.has(r.id)).length;
  const seedBar = missing ? `<div class="admin-seedbar"><span>網站內建資源有 ${missing} 個還沒加入資料庫</span><button class="btn btn-primary btn-sm" id="seedBtn" data-busy-label="匯入中…">${icon("upload", "icon-sm")}匯入</button></div>` : "";
  return seedBar + (list.length
    ? `<ul class="admin-items">${list.map((r) => itemHTML({ key: r.id, res: r, meta: `${TYPES[r.type]} · ${categoryById(r.category).name}`, when: r.featured ? "精選" : "" })).join("")}</ul>`
    : `<p class="admin-empty">沒有符合的資源</p>`);
}

function typeTabs(items) {
  return `<div class="admin-tabs" role="group" aria-label="類型">${typeTabsHTML(view.type, items)}</div>`;
}

function itemHTML({ key, res, meta, when = "", badge = "" }) {
  return `<li><button class="admin-item" data-pick="${esc(key)}" ${view.selected === key ? 'aria-current="true"' : ""}>
    ${monoHTML(res.name ? res : { ...res, name: "?" }, "sm")}
    <span class="admin-item-main"><strong>${esc(res.name || "（未命名）")}</strong><small>${meta}</small></span>
    ${badge || (when ? `<small class="admin-when">${esc(when)}</small>` : "")}
  </button></li>`;
}

/* ---------- 右側詳細 ---------- */
function drawDetail() {
  const box = $("#adminDetail");
  const s = view.section;
  if (s === "admins") { box.innerHTML = adminsHTML(); $("#copyUid", box).onclick = copyUid; return; }
  if (!view.selected) {
    const empty = s === "pending" && !pending().length;
    box.innerHTML = `<div class="admin-placeholder">${icon(empty ? "check" : "inbox", "icon-lg")}<p>${empty ? "審核都處理完了" : "從清單選一個項目查看內容"}</p>${empty ? `<button class="btn btn-secondary" data-goto="done">查看已處理</button>` : ""}</div>`;
    box.querySelector("[data-goto]")?.addEventListener("click", () => { view.section = "done"; draw(); });
    return;
  }

  if (s === "resources") {
    const r = state.resources.find((x) => x.id === view.selected);
    if (!r) { view.selected = null; drawDetail(); return; }
    box.innerHTML = `
      ${detailHead(r, `${r.featured ? "精選 · " : ""}更新於 ${fmtDate(r.updatedAt || r.createdAt) || "—"}`)}
      ${factsHTML(r)}
      <div class="admin-actions">
        <button class="btn btn-outline btn-danger-outline" id="delRes">${icon("trash", "icon-sm")}刪除</button>
        <a class="btn btn-secondary" href="#/r/${encodeURIComponent(r.id)}">查看公開頁面</a>
        <button class="btn btn-primary" id="editRes">${icon("pen", "icon-sm")}編輯</button>
      </div>`;
    $("#editRes").onclick = () => editResource(r);
    $("#delRes").onclick = () => removeResource(r);
    return;
  }

  const sub = view.subs.find((x) => x.id === view.selected);
  if (!sub) { view.selected = null; drawDetail(); return; }
  const r = sub.resource || {};
  const head = detailHead(r, `${sub.ownerName || "使用者"} 送出於 ${fmtDate(sub.createdAt)}`);
  if (sub.status !== "pending") {
    box.innerHTML = `${head}${factsHTML(r)}
      <div class="notice ${sub.status === "approved" ? "notice-info" : "notice-danger"}">${icon(sub.status === "approved" ? "check" : "alert", "icon-sm")}<div>${sub.status === "approved" ? `已於 ${fmtDate(sub.reviewedAt)} 核准並加入官方庫` : `已於 ${fmtDate(sub.reviewedAt)} 退回：${esc(sub.rejectReason || "")}`}</div></div>`;
    return;
  }
  box.innerHTML = `${head}${factsHTML(r)}
    <form class="review-box" id="reviewForm">
      <label for="reason" class="field-label">退回原因（退回時必填，送審者會看到）</label>
      <input id="reason" class="input" maxlength="200" placeholder="例如：內容與現有資源重複">
      <p class="field-error" id="reasonErr" hidden></p>
      <div class="review-actions">
        <button type="button" class="btn btn-lg btn-outline btn-danger-outline" id="rejectBtn" data-busy-label="退回中…">退回</button>
        <button type="submit" class="btn btn-lg btn-primary" id="approveBtn" data-busy-label="處理中…">${icon("check", "icon-sm")}核准並加入官方庫</button>
      </div>
    </form>`;
  const reason = $("#reason");
  reason.oninput = () => { $("#reasonErr").hidden = true; reason.removeAttribute("aria-invalid"); };
  $("#reviewForm").onsubmit = (e) => { e.preventDefault(); withBusy($("#approveBtn"), () => review(sub, "approve")); };
  $("#rejectBtn").onclick = (e) => {
    const text = reason.value.trim();
    if (!text) {
      $("#reasonErr").textContent = "請寫下退回原因，讓送審者知道怎麼修改";
      $("#reasonErr").hidden = false;
      reason.setAttribute("aria-invalid", "true");
      reason.focus();
      return;
    }
    withBusy(e.currentTarget, () => review(sub, "reject", text));
  };
}

function detailHead(r, sub) {
  return `<header class="admin-detail-head">${monoHTML(r.name ? r : { ...r, name: "?" })}<div><h2>${esc(r.name || "（未命名）")}</h2><p>${esc(sub)}</p></div></header>`;
}

function factsHTML(r) {
  const url = safeUrl(r.url);
  const rows = [
    ["類型", esc(TYPES[r.type] || "—")],
    ["分類", esc(categoryById(r.category).name)],
    ["標籤", (r.tags || []).length ? `<span class="chip-row">${r.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</span>` : "—"],
    ["簡介", esc(r.desc || "—")],
    ...(r.type === "tool" ? [["網址", url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}<span class="sr-only">（在新分頁開啟）</span></a>` : "—"], ["價格", esc(r.price || "—")]] : []),
    ...(r.type === "skill" && r.template ? [["提示詞內容", `<pre class="tpl-box">${esc(r.template)}</pre>`]] : []),
  ];
  return `<dl class="admin-facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
}

function adminsHTML() {
  return `
    <header class="admin-detail-head"><span class="mono mono-skill">${icon("shield")}</span><div><h2>如何新增管理者</h2><p>為了安全，網站本身不能修改管理者名單</p></div></header>
    <div class="admin-facts admin-steps">
      <ol>
        <li>請對方先用 Google 登入一次網站</li>
        <li>到 Firebase 主控台 → Authentication → 使用者，複製對方的「使用者 UID」</li>
        <li>到 Firestore → admins 集合，新增一份文件，文件 ID 填那個 UID（欄位可以只放 name）</li>
        <li>對方重新整理網頁，導覽列就會出現「管理後台」</li>
      </ol>
      <div class="uid-row"><span>你的 UID</span><code>${esc(state.user.uid)}</code><button class="btn btn-sm btn-secondary" id="copyUid">${icon("copy", "icon-sm")}複製</button></div>
    </div>`;
}

const copyUid = () => copyText(state.user.uid, "已複製 UID");

/* ---------- 動作 ---------- */
async function review(sub, action, reason = "") {
  try {
    let result;
    if (action === "approve") {
      result = await api().submissions.approve(sub);
      Object.assign(sub, { status: "approved", reviewedAt: Date.now(), resourceId: result.resource.id });
      // 新資源直接加進畫面上的清單，不再整批重讀（網路慢時重讀會讓按鈕卡在處理中）
      setResources([result.resource, ...state.resources.filter((r) => r.id !== result.resource.id)]);
    } else {
      result = await api().submissions.reject(sub, reason.slice(0, 200));
      Object.assign(sub, { status: "rejected", rejectReason: reason.slice(0, 200), reviewedAt: Date.now() });
    }
    const slow = result?.status === "queued" ? "，網路較慢正在同步，先不要關閉網頁" : "";
    toast((action === "approve" ? `已核准「${sub.resource?.name}」，加入官方庫` : "已退回，送審者會看到原因") + slow);
    view.selected = null;
    draw();
  } catch (e) {
    toast(errorMessage(e), { error: true });
  }
}

async function importSeed() {
  try {
    const n = await api().resources.importSeed();
    toast(n ? `已匯入 ${n} 個初始資源` : "初始資源都已經在資料庫裡了");
    await loadResources(true);
    draw();
  } catch (e) {
    toast(errorMessage(e), { error: true });
  }
}

async function removeResource(r) {
  const ok = await openDialog({ iconName: "trash", title: `刪除「${r.name}」？`, text: "所有人都會看不到這個資源，收藏它的人也會從收藏中消失，此動作無法復原", confirm: "刪除", danger: true });
  if (!ok) return;
  try {
    await api().resources.remove(r.id);
    setResources(state.resources.filter((x) => x.id !== r.id));
    toast("已刪除");
    view.selected = null;
    draw();
  } catch (e) {
    toast(errorMessage(e), { error: true });
  }
}

/* 新增或編輯官方資源 */
function editResource(existing = null) {
  const r = existing ? structuredClone(existing) : { type: "tool", name: "", desc: "", category: "write", tags: [], url: "", price: "", template: "", steps: [], featured: false };
  const { body, foot, close } = openSheet({ title: existing ? `編輯「${r.name}」` : "新增官方資源" });
  body.innerHTML = `
    <div class="field"><label for="aName">名稱</label><input id="aName" class="input" maxlength="40" value="${esc(r.name)}" autofocus><p class="field-error" id="aNameErr" hidden></p></div>
    <div class="field-row">
      <div class="field"><label for="aType">類型</label><select id="aType" class="select">${typeOptionsHTML()}</select></div>
      <div class="field"><label for="aCat">分類</label><select id="aCat" class="select">${categoryOptionsHTML()}</select></div>
    </div>
    <div class="field"><label for="aDesc">簡介</label><textarea id="aDesc" class="textarea" rows="3" maxlength="200">${esc(r.desc)}</textarea></div>
    <div class="field-row" id="aToolRow">
      <div class="field"><label for="aUrl">官網網址</label><input id="aUrl" class="input" type="url" placeholder="https://" value="${esc(r.url || "")}"><p class="field-error" id="aUrlErr" hidden></p></div>
      <div class="field"><label for="aPrice">價格</label><input id="aPrice" class="input" maxlength="20" placeholder="例如：免費、有免費方案" value="${esc(r.price || "")}"></div>
    </div>
    <div class="field" id="aTplField"><label for="aTpl">提示詞範本</label><textarea id="aTpl" class="textarea mono-text" rows="6" maxlength="4000">${esc(r.template || "")}</textarea></div>
    <div class="field"><label for="aSteps">使用步驟（一行一步）</label><textarea id="aSteps" class="textarea" rows="4" maxlength="1200">${esc((r.steps || []).join("\n"))}</textarea></div>
    <div class="field"><label for="aTags">標籤</label><div id="aTagBox"></div></div>
    <label class="checkbox"><input type="checkbox" id="aFeatured" ${r.featured ? "checked" : ""}><span>放在首頁「精選」</span></label>`;
  foot.innerHTML = `<button class="btn btn-secondary" data-cancel>取消</button><button class="btn btn-primary" data-save data-busy-label="儲存中…">儲存</button>`;
  $("#aType", body).value = r.type;
  $("#aCat", body).value = categoryById(r.category).id;
  const tags = tagEditor($("#aTagBox", body), { id: "aTags", initial: r.tags });
  const sync = () => { const skill = $("#aType", body).value === "skill"; $("#aToolRow", body).hidden = skill; $("#aTplField", body).hidden = !skill; };
  $("#aType", body).onchange = sync;
  sync();
  const err = (id, msg) => { const el = $(`#${id}`, body); el.textContent = msg; el.hidden = !msg; };
  foot.querySelector("[data-cancel]").onclick = close;
  foot.querySelector("[data-save]").onclick = (e) => withBusy(e.currentTarget, async () => {
    const type = $("#aType", body).value === "skill" ? "skill" : "tool";
    const name = $("#aName", body).value.trim();
    const urlRaw = type === "tool" ? $("#aUrl", body).value.trim() : "";
    err("aNameErr", name ? "" : "請輸入名稱");
    err("aUrlErr", urlRaw && !safeUrl(urlRaw) ? "網址要以 http:// 或 https:// 開頭" : "");
    if (!name || (urlRaw && !safeUrl(urlRaw))) return;
    const data = {
      ...r,
      type, name: name.slice(0, 40),
      category: categoryById($("#aCat", body).value).id,
      desc: $("#aDesc", body).value.trim().slice(0, 200),
      url: urlRaw ? safeUrl(urlRaw) : "",
      price: type === "tool" ? $("#aPrice", body).value.trim().slice(0, 20) : "",
      template: type === "skill" ? $("#aTpl", body).value.slice(0, 4000) : "",
      steps: $("#aSteps", body).value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 8).map((s) => s.slice(0, 150)),
      tags: normalizeTags(tags.get()),
      featured: $("#aFeatured", body).checked,
    };
    try {
      const saved = await api().resources.save(data);
      close();
      toast(existing ? "已儲存修改" : "已新增官方資源");
      const item = { ...data, ...saved, updatedAt: Date.now(), createdAt: existing?.createdAt ?? Date.now() };
      setResources([item, ...state.resources.filter((x) => x.id !== saved.id)]);
      view.section = "resources";
      view.selected = saved.id;
      draw();
    } catch (e2) {
      toast(errorMessage(e2), { error: true });
    }
  });
}
