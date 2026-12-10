/* 動態效果（Apple 展示型）
 * 1. 捲動淡入：新放進頁面、位於畫面下方的區塊，捲到時才淡入；已在畫面內的直接顯示，避免重畫時閃爍。
 * 2. 大標題逐字出現。
 * 3. 切換頁面時內容淡入。
 * 捲動視差與精選區放大寫在 CSS（animation-timeline），由瀏覽器處理，不佔用 JavaScript。
 * 系統開啟「減少動態效果」時全部不執行。 */

const REVEAL = [
  ".section-title", ".page-head", ".grid > .card", ".cats .cat", ".use", ".steps li",
  ".rec-how li", ".plan-item", ".mine-list", ".plan-card", ".side-card", ".how-sub",
  ".detail-visual", ".empty", ".logo-wall",
].join(",");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

let io;
function observer() {
  io ??= new IntersectionObserver((entries) => {
    let n = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      el.style.transitionDelay = `${Math.min(n++, 6) * 60}ms`;
      el.classList.add("is-in");
      io.unobserve(el);
      el.addEventListener("transitionend", () => { el.classList.remove("reveal", "is-in"); el.style.transitionDelay = ""; }, { once: true });
    }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  return io;
}

function prepare(nodes) {
  if (reduced.matches) return;
  const vh = innerHeight;
  for (const el of nodes) {
    if (el.classList.contains("reveal")) continue;
    if (el.getBoundingClientRect().top < vh * 0.92) continue; // 已在畫面內：直接顯示
    el.classList.add("reveal");
    observer().observe(el);
  }
}

export function watchReveals(root) {
  const mo = new MutationObserver((records) => {
    const found = new Set();
    for (const r of records) {
      for (const node of r.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(REVEAL)) found.add(node);
        node.querySelectorAll(REVEAL).forEach((el) => found.add(el));
      }
    }
    if (found.size) prepare(found);
  });
  mo.observe(root, { childList: true, subtree: true });
}

/* 換頁淡入 */
export function pageIn(main) {
  if (reduced.matches) return;
  main.classList.remove("page-in");
  void main.offsetWidth;
  main.classList.add("page-in");
}

/* 標題逐字出現：保留 <br>，螢幕報讀器讀整句 */
export function splitHeadline(el) {
  if (!el || reduced.matches || el.dataset.split) return;
  el.dataset.split = "1";
  el.setAttribute("aria-label", el.textContent.replace(/\s+/g, " ").trim());
  let i = 0;
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const ch of child.textContent) {
          const s = document.createElement("span");
          s.className = "ch";
          s.setAttribute("aria-hidden", "true");
          s.style.setProperty("--i", i++);
          s.textContent = ch;
          frag.append(s);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === 1 && child.tagName !== "BR") walk(child);
    }
  };
  walk(el);
  el.classList.add("split");
}
