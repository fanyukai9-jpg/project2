/* Gemini 的提示詞、回應格式與結果驗證（Firebase 與模擬模式共用） */
import { CATEGORIES, isCategory, categoryById } from "./catalog.js";
import { normalizeTags, safeUrl } from "./util.js";

/* ---------- F3 AI 任務推薦 ---------- */
export function recommendPrompt(need, catalog) {
  const list = catalog.map((r) => `- id: ${r.id} | ${r.type === "skill" ? "Skill範本" : "AI工具"} | ${r.name} | ${categoryById(r.category).name} | ${r.desc}`).join("\n");
  return `你是協助台灣大學生使用 AI 工具的學習顧問，請只從下面的資源庫挑選 3～5 個最適合的項目（可混合 AI 工具與 Skill 範本），依實際執行順序排成步驟
規則：
1. resourceId 必須是資源庫中存在的 id，不可自創工具
2. 全部使用繁體中文，語氣親切、具體，不要使用句號（。），句子之間用逗號
3. title 是 15 字以內的清單名稱；summary 用 2～3 句說明整體做法
4. reason 用一句話說明為什麼選它；action 用 1～2 句寫出學生在這一步實際要做什麼

【資源庫】
${list}

【學生的任務】
${need}`;
}

export function recommendSchema(Schema) {
  return Schema.object({
    properties: {
      title: Schema.string(),
      summary: Schema.string(),
      steps: Schema.array({
        items: Schema.object({
          properties: { resourceId: Schema.string(), reason: Schema.string(), action: Schema.string() },
        }),
      }),
    },
  });
}

/* 預設清單名稱：取任務描述的第一句 */
export function titleFromNeed(need) {
  const first = String(need || "").split(/[，,。.!！？?\n]/)[0].trim();
  return clip(first, 18) || "我的 AI 工作清單";
}

export function validateRecommend(data, catalog, need = "") {
  const ids = new Set(catalog.map((r) => r.id));
  const seen = new Set();
  const steps = (Array.isArray(data?.steps) ? data.steps : [])
    .filter((s) => s && ids.has(s.resourceId) && !seen.has(s.resourceId) && seen.add(s.resourceId))
    .slice(0, 6)
    .map((s) => ({ resourceId: s.resourceId, reason: clip(s.reason, 120), action: clip(s.action, 300) }));
  if (!steps.length) throw new Error("AI 沒有找到合適的工具，請換個方式描述你的任務");
  return { title: clip(data.title, 40) || titleFromNeed(need), summary: clip(data.summary, 400), steps };
}

/* ---------- F6 AI 自動整理 ---------- */
export function organizePrompt(input) {
  return `使用者想把一個 AI 工具或提示詞（Skill 範本）收進自己的資源庫，請根據下面的內容整理資料，全部使用繁體中文
規則：
1. type：如果內容是網址或工具名稱填 "tool"；如果是一段提示詞填 "skill"
2. name：工具的正式名稱；若是提示詞，取一個 12 字以內、說明用途的名稱
3. desc：40～60 字的簡介，說明它能幫大學生做什麼，不知道的功能不要編造，不要使用句號（。）
4. category：只能從這些 id 選一個：${CATEGORIES.map((c) => `${c.id}（${c.name}）`).join("、")}
5. tags：2～4 個簡短標籤

【內容】
${input}`;
}

export function organizeSchema(Schema) {
  return Schema.object({
    properties: {
      type: Schema.enumString({ enum: ["tool", "skill"] }),
      name: Schema.string(),
      desc: Schema.string(),
      category: Schema.enumString({ enum: CATEGORIES.map((c) => c.id) }),
      tags: Schema.array({ items: Schema.string() }),
    },
  });
}

export function validateOrganize(data, input) {
  const looksLikeUrl = Boolean(safeUrl(input));
  return {
    type: data?.type === "skill" ? "skill" : "tool",
    name: clip(data?.name, 40),
    desc: clip(data?.desc, 200),
    category: isCategory(data?.category) ? data.category : "other",
    tags: normalizeTags(data?.tags).slice(0, 4),
    url: looksLikeUrl ? safeUrl(input) : "",
    template: !looksLikeUrl && data?.type === "skill" ? String(input).slice(0, 4000) : "",
  };
}

/* AI 回覆統一整理：去掉頭尾空白、拿掉句號（全站不出現句號），再限制長度 */
function clip(text, max) {
  return String(text ?? "").trim().replace(/。(?=$|[」』）\s])/g, "").replace(/。/g, "，").slice(0, max);
}

/* ---------- 模擬模式：關鍵字比對（沒有 Firebase 時使用） ---------- */
const HINTS = {
  write: ["報告", "寫", "作文", "心得", "文章", "大綱", "word"],
  research: ["資料", "文獻", "論文", "研究", "引用", "查"],
  slides: ["簡報", "ppt", "上台", "海報", "設計", "圖"],
  code: ["程式", "code", "bug", "python", "java", "網頁", "除錯", "錯誤"],
  study: ["考", "複習", "讀書", "筆記", "分組", "小組", "期末"],
  lang: ["英文", "翻譯", "english", "日文", "文法", "潤"],
  media: ["影片", "剪", "字幕", "錄音", "podcast"],
};
const FLOW = ["research", "lang", "write", "code", "study", "slides", "media", "other"];

export function mockRecommend(need, catalog) {
  const text = need.toLowerCase();
  const score = (r) => {
    let s = 0;
    for (const w of HINTS[r.category] || []) if (text.includes(w)) s += 2;
    for (const t of r.tags || []) if (text.includes(String(t).toLowerCase())) s += 3;
    if (text.includes(String(r.name).toLowerCase())) s += 6;
    return s;
  };
  const ranked = catalog.map((r) => ({ r, s: score(r) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const picked = [];
  const perCat = {};
  for (const { r } of ranked) {
    if ((perCat[r.category] || 0) >= 2) continue;
    perCat[r.category] = (perCat[r.category] || 0) + 1;
    picked.push(r);
    if (picked.length >= 4) break;
  }
  if (!picked.length) picked.push(...catalog.filter((r) => ["chatgpt", "perplexity", "sk-outline"].includes(r.id)));
  picked.sort((a, b) => FLOW.indexOf(a.category) - FLOW.indexOf(b.category));
  return validateRecommend({
    title: titleFromNeed(need),
    summary: `依照你的描述挑出 ${Math.min(picked.length, 6)} 個工具，建議照順序使用；每一步都可以再修改`,
    steps: picked.map((r) => ({
      resourceId: r.id,
      reason: r.desc,
      action: r.type === "skill" ? "複製範本，把 { } 的地方換成你的內容，再貼到 AI 工具" : (r.steps?.[0] || "打開工具開始使用"),
    })),
  }, catalog, need);
}

export function mockOrganize(input) {
  const url = safeUrl(input);
  if (url) {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const base = host.split(".")[0];
    const name = base.charAt(0).toUpperCase() + base.slice(1);
    return validateOrganize({ type: "tool", name, desc: "", category: "other", tags: [] }, input);
  }
  const text = String(input);
  const cat = Object.entries(HINTS).find(([, words]) => words.some((w) => text.toLowerCase().includes(w)))?.[0] || "other";
  return validateOrganize({ type: "skill", name: text.replace(/\s+/g, " ").slice(0, 12), desc: "", category: cat, tags: ["提示詞"] }, input);
}
