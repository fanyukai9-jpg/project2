/* F1 資源詳細頁 */
import { icon } from "../icons.js";
import { esc, $, monoHTML, safeUrl, toast, fmtDate } from "../util.js";
import { categoryById, TYPES } from "../catalog.js";
import { state, api, loadResources, findResource, subscribe } from "../store.js";
import { cardHTML, errorHTML } from "../ui.js";

export async function render(main, { params }) {
  const id = params[0];
  main.innerHTML = `<div class="container" style="padding:72px 20px"><div class="skeleton" style="height:420px"></div></div>`;
  let res;
  try {
    await loadResources();
    res = findResource(id) || (await api().resources.get(id));
  } catch (e) {
    main.innerHTML = `<div class="container page-head">${errorHTML(e, false)}</div>`;
    return;
  }
  if (!res) {
    main.innerHTML = `<div class="container page-head"><h1>找不到這個資源</h1><p>它可能已被移除。</p><p style="margin-top:20px"><a class="btn btn-primary" href="#/">回到探索</a></p></div>`;
    return;
  }
  const cat = categoryById(res.category);
  const url = safeUrl(res.url);
  const fav = state.favorites.has(res.id);
  const related = (res.worksWith || []).map(findResource).filter(Boolean);
  const skillTemplate = res.template ? res.template : "";

  main.innerHTML = `
    <div class="subnav"><div class="container subnav-inner"><span class="subnav-title">${esc(res.name)}</span>
      <div class="subnav-links"><button data-scroll="how">怎麼用</button>${related.length ? '<button data-scroll="related">搭配資源</button>' : ""}${url ? `<a class="btn btn-sm btn-primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">前往官網</a>` : ""}</div></div></div>

    <section class="container detail-hero">
      <div>
        <nav class="crumb" aria-label="路徑"><a href="#/">探索</a>${icon("right", "icon-xs")}<span>${esc(cat.name)}</span>${icon("right", "icon-xs")}<span aria-current="page">${esc(res.name)}</span></nav>
        ${monoHTML(res, "xl")}
        <h1>${esc(res.name)}</h1>
        <p class="detail-lead">${esc(res.desc)}</p>
        <dl class="facts">
          <div><dt>類型</dt><dd>${TYPES[res.type] || ""}</dd></div>
          <div><dt>分類</dt><dd>${esc(cat.name)}</dd></div>
          ${res.price ? `<div><dt>價格</dt><dd>${esc(res.price)}</dd></div>` : ""}
          ${res.updatedAt ? `<div><dt>更新於</dt><dd>${fmtDate(res.updatedAt)}</dd></div>` : ""}
        </dl>
        <div class="detail-ctas">
          ${url ? `<a class="btn btn-lg btn-primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">前往官網 ${icon("ext", "icon-sm")}</a>` : ""}
          ${skillTemplate ? `<button class="btn btn-lg btn-primary" data-copy>${icon("copy", "icon-sm")}複製範本</button>` : ""}
          <button class="btn btn-lg btn-outline fav-pill" data-fav="${esc(res.id)}" data-label aria-pressed="${fav}" aria-label="${fav ? "取消收藏" : "收藏"} ${esc(res.name)}">${icon("star", "icon-sm")}<span>${fav ? "已收藏" : "收藏"}</span></button>
        </div>
        ${(res.tags || []).length ? `<div class="tags" style="margin-top:20px">${res.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
      </div>
      <div class="detail-visual">
        ${skillTemplate
          ? `<div class="template-card"><div class="template-head">${icon("doc", "icon-sm")}Skill 範本 <small>把 { } 換成你的內容</small></div><pre>${highlight(skillTemplate)}</pre></div>`
          : `<div class="visual-window" aria-hidden="true"><div class="dots"><i></i><i></i><i></i></div>${monoHTML(res, "xl")}<b>${esc(res.name)}</b><span>${esc(res.tags?.join(" · ") || cat.name)}</span></div>`}
      </div>
    </section>

    ${(res.uses || []).length ? `
    <section class="band"><div class="container">
      <h2 class="section-title center">適合用在這些作業。</h2>
      <div class="uses">${res.uses.map((u) => `<div class="use"><div class="use-icon">${icon(u.icon || "doc")}</div><h3>${esc(u.title)}</h3><p>${esc(u.text)}</p></div>`).join("")}</div>
    </div></section>` : ""}

    ${(res.steps || []).length ? `
    <section class="container how" id="how">
      <div><h2 class="section-title">${res.steps.length} 個步驟，<br>開始使用。</h2><p class="how-sub">${res.type === "skill" ? "複製範本後貼到你常用的 AI 工具就能用。" : "照著做，第一次使用也不會卡住。"}</p></div>
      <ol class="steps">${res.steps.map((s, i) => `<li><span class="step-n">${i + 1}</span><p>${esc(s)}</p></li>`).join("")}</ol>
    </section>` : ""}

    ${related.length ? `
    <section class="container related" id="related">
      <h2 class="section-title small">${res.type === "skill" ? "適合搭配的工具" : "搭配這些 Skill 效果更好"}</h2>
      <div class="grid">${related.map((r) => cardHTML(r)).join("")}</div>
    </section>` : ""}`;

  $("[data-copy]", main)?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(skillTemplate); toast("已複製範本"); }
    catch { toast("無法複製，請手動選取範本文字", { error: true }); }
  });
  return subscribe(() => {});
}

function highlight(text) {
  return esc(text).replace(/\{([^{}]{1,20})\}/g, '<mark>$1</mark>');
}
