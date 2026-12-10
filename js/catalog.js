/* 預設分類與類型（Gemini 自動整理也只能從這裡挑）；分類色在 tokens.css 的 --cat-<id>（Apple 系統色） */
export const CATEGORIES = [
  { id: "write", name: "寫作與報告", icon: "pen" },
  { id: "research", name: "查資料與文獻", icon: "search" },
  { id: "slides", name: "簡報與設計", icon: "slides" },
  { id: "code", name: "程式與作業", icon: "code" },
  { id: "study", name: "讀書與筆記", icon: "cap" },
  { id: "lang", name: "語言與翻譯", icon: "globe" },
  { id: "media", name: "影音與剪輯", icon: "film" },
];
export const UNCATEGORIZED = { id: "other", name: "未分類", icon: "grid" };
export const TYPES = { tool: "AI 工具", skill: "Skill 範本" };

export const categoryById = (id) => CATEGORIES.find((c) => c.id === id) || UNCATEGORIZED;
export const isCategory = (id) => CATEGORIES.some((c) => c.id === id);
