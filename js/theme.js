/* 深色模式：預設跟隨系統；按導覽列按鈕可手動切換（存在這台裝置的瀏覽器）。
   手動選的模式和系統相同時就清除紀錄，之後繼續跟隨系統。 */
import { icon } from "./icons.js";

const KEY = "theme";
const media = matchMedia("(prefers-color-scheme: dark)");

export const isDark = () => (document.documentElement.dataset.theme || (media.matches ? "dark" : "light")) === "dark";

function apply(theme) {
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isDark() ? "#000000" : "#fbfbfd");
}

export function themeButtonHTML() {
  const dark = isDark();
  return `<button class="icon-btn theme-btn" id="themeBtn" aria-label="${dark ? "切換成淺色模式" : "切換成深色模式"}" title="${dark ? "淺色模式" : "深色模式"}">${icon(dark ? "sun" : "moon", "icon-sm")}</button>`;
}

export function toggleTheme() {
  const next = isDark() ? "light" : "dark";
  const system = media.matches ? "dark" : "light";
  try { next === system ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, next); } catch {}
  apply(next === system ? null : next);
}

export function bindThemeButton(onChange) {
  const btn = document.getElementById("themeBtn");
  if (!btn) return;
  btn.onclick = () => {
    toggleTheme();
    onChange?.();
    document.getElementById("themeBtn")?.focus();
  };
}

export function initTheme(onChange) {
  apply(document.documentElement.dataset.theme || null);
  media.addEventListener("change", () => { apply(document.documentElement.dataset.theme || null); onChange?.(); });
}
