/* F4 我的收藏：依自訂標籤篩選、編輯標籤 */
import { icon } from "../icons.js";
import { esc, $, toast, withBusy, errorMessage, normalizeTags } from "../util.js";
import { state, api, loadResources, loadFavorites, findResource, subscribe } from "../store.js";
import { cardHTML, skeletonGrid, emptyHTML, errorHTML, openSheet } from "../ui.js";

const MAX_TAGS = 8;
const view = { tag: "all" };

export async function render(main) {
  main.innerHTML = `
    <div class="container fav-page">
      <header class="page-head">
        <h1>我的收藏</h1>
        <p>用自己的標籤分類，換電腦、換手機都找得到。</p>
      </header>
      <div class="tag-filter" id="tagFilter" role="group" aria-label="依標籤篩選"></div>
      <div id="favList">${skeletonGrid(4)}</div>
    </div>`;

  const load = async () => {
    try {
      await Promise.all([loadResources(), loadFavorites()]);
      draw();
    } catch (e) {
      $("#favList").innerHTML = errorHTML(e);
      $("#favList [data-retry]")?.addEventListener("click", load);
    }
  };
  await load();
  return subscribe((what) => { if (what === "favorites" || what === "auth") draw(); });
}

function items() {
  return [...state.favorites.values()]
    .map((f) => ({ fav: f, res: findResource(f.resourceId) }))
    .filter((x) => x.res)
    .sort((a, b) => (b.fav.createdAt || 0) - (a.fav.createdAt || 0));
}

function allTags(list) {
  const count = new Map();
  list.forEach(({ fav }) => (fav.tags || []).forEach((t) => count.set(t, (count.get(t) || 0) + 1)));
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant")).map(([t]) => t);
}

function draw() {
  const box = $("#favList");
  if (!box) return;
  const list = items();
  const tags = allTags(list);
  if (view.tag !== "all" && !tags.includes(view.tag)) view.tag = "all";

  const filter = $("#tagFilter");
  filter.hidden = !list.length;
  filter.innerHTML = [["all", `全部 ${list.length}`], ...tags.map((t) => [t, `# ${t}`])]
    .map(([v, l]) => `<button class="chip" data-tag="${esc(v)}" aria-pressed="${view.tag === v}">${esc(l)}</button>`).join("");
  filter.querySelectorAll("[data-tag]").forEach((b) => (b.onclick = () => { view.tag = b.dataset.tag; draw(); }));

  if (!list.length) {
    box.innerHTML = emptyHTML({ iconName: "star", title: "還沒有收藏", text: "在探索頁按下工具卡片右上角的星號，就會出現在這裡。", action: `<a class="btn btn-primary" href="#/">去探索工具</a>` });
    return;
  }
  const shown = view.tag === "all" ? list : list.filter(({ fav }) => (fav.tags || []).includes(view.tag));
  box.innerHTML = `<p class="result-meta">${view.tag === "all" ? `共 ${list.length} 個收藏` : `# ${esc(view.tag)} · ${shown.length} 個`}${tags.length ? "" : " · 按「標籤」幫收藏分類"}</p>
    <div class="grid">${shown.map(({ fav, res }) => cardHTML(res, {
      extraTags: fav.tags || [],
      actions: `<button class="btn btn-sm btn-secondary" data-edit="${esc(res.id)}" aria-label="編輯 ${esc(res.name)} 的標籤">${icon("tag", "icon-sm")}標籤${fav.tags?.length ? ` ${fav.tags.length}` : ""}</button>`,
    })).join("")}</div>`;
  box.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => editTags(b.dataset.edit, tags)));
}

/* 編輯單一收藏的標籤 */
function editTags(id, suggestions) {
  const res = findResource(id);
  const fav = state.favorites.get(id);
  if (!res || !fav) return;
  let tags = [...(fav.tags || [])];
  const { body, foot, close } = openSheet({ title: `${res.name} 的標籤` });
  body.innerHTML = `
    <div class="field">
      <label for="tagInput">標籤</label>
      <div class="tag-input" id="tagBox">
        <span id="tagChips"></span>
        <input id="tagInput" maxlength="20" placeholder="輸入後按 Enter" autocomplete="off" autofocus>
      </div>
      <p class="field-hint">最多 ${MAX_TAGS} 個，每個 20 字以內。例如：期末報告、程式、英文。</p>
    </div>
    <div class="field" id="sugBox"></div>`;
  foot.innerHTML = `<button class="btn btn-secondary" data-cancel>取消</button><button class="btn btn-primary" data-save data-busy-label="儲存中…">儲存</button>`;

  const input = $("#tagInput", body);
  const paint = () => {
    $("#tagChips", body).innerHTML = tags.map((t, i) => `<span class="tag tag-accent">${esc(t)}<button type="button" data-del="${i}" aria-label="移除標籤 ${esc(t)}">${icon("x", "icon-xs")}</button></span>`).join("");
    const sug = suggestions.filter((t) => !tags.includes(t));
    $("#sugBox", body).innerHTML = sug.length ? `<span class="field-label">常用標籤</span><div class="chip-row">${sug.map((t) => `<button type="button" class="chip" data-sug="${esc(t)}">${icon("plus", "icon-sm")}${esc(t)}</button>`).join("")}</div>` : "";
    input.disabled = tags.length >= MAX_TAGS;
    input.placeholder = input.disabled ? `已達 ${MAX_TAGS} 個上限` : "輸入後按 Enter";
  };
  const add = (raw) => {
    const next = normalizeTags([...tags, ...normalizeTags(raw)]).slice(0, MAX_TAGS);
    if (next.length === tags.length && raw.trim()) toast(tags.length >= MAX_TAGS ? `最多 ${MAX_TAGS} 個標籤` : "這個標籤已經有了", { error: true });
    tags = next;
    input.value = "";
    paint();
    input.focus();
  };
  input.onkeydown = (e) => {
    if ((e.key === "Enter" || e.key === ",") && !e.isComposing) { e.preventDefault(); if (input.value.trim()) add(input.value); }
    if (e.key === "Backspace" && !input.value && tags.length) { tags.pop(); paint(); }
  };
  body.onclick = (e) => {
    const del = e.target.closest("[data-del]");
    if (del) { tags.splice(Number(del.dataset.del), 1); paint(); input.focus(); return; }
    const sug = e.target.closest("[data-sug]");
    if (sug) add(sug.dataset.sug);
  };
  foot.querySelector("[data-cancel]").onclick = close;
  foot.querySelector("[data-save]").onclick = (e) => withBusy(e.currentTarget, async () => {
    if (input.value.trim()) add(input.value);
    try {
      await api().favorites.setTags(id, tags);
      state.favorites.set(id, { ...fav, tags });
      close();
      toast("標籤已更新");
      draw();
    } catch (err) {
      toast(errorMessage(err), { error: true });
    }
  });
  paint();
}
