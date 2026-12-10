/* 「開啟」按鈕：依裝置連到 App 或官方網站
 * - iPhone／iPad：有官方 App 就到 App Store 頁（已安裝時那頁會顯示「打開」），沒有就開官網
 * - Android：有官方 App 就用 intent 連結，已安裝直接開 App，沒裝自動轉到 Google Play
 * - 電腦：開官網（網頁版或官方下載頁）
 * App 資料以官方商店頁與官方說明為準；商店裡同名的冒牌 App 很多，新增時請從官網的下載連結取得
 */
import { esc, safeUrl } from "./util.js";

/* ios＝App Store 編號，android＝Google Play 套件名稱 */
const APPS = {
  chatgpt: { ios: "6448311069", android: "com.openai.chatgpt" },
  claude: { ios: "6473753684", android: "com.anthropic.claude" },
  gemini: { ios: "6477489729", android: "com.google.android.apps.bard" },
  notebooklm: { ios: "6737527615", android: "com.google.android.apps.labs.language.tailwind" },
  perplexity: { ios: "1668000334", android: "ai.perplexity.app.android" },
  canva: { ios: "897446215", android: "com.canva.editor" },
  notion: { ios: "1232780281", android: "notion.id" },
  quizlet: { ios: "546473125", android: "com.quizlet.quizletandroid" },
  deepl: { ios: "1552407475", android: "com.deepl.mobiletranslator" },
  grammarly: { ios: "1158877342", android: "com.grammarly.android.keyboard" },
  capcut: { ios: "1500855883", android: "com.lemon.lvoverseas" },
  "copilot-ms": { ios: "6472538445" },
  deepseek: { ios: "6737597349", android: "com.deepseek.chat" },
  grok: { ios: "6670324846", android: "ai.x.grok" },
  quillbot: { ios: "6463116243", android: "com.quillbot.mobile" },
  wordtune: { ios: "1628773284" },
  zotero: { ios: "1513554812", android: "org.zotero.android" },
  scispace: { ios: "6742434138" },
  figma: { ios: "1152747299", android: "com.figma.mirror" },
  "adobe-express": { ios: "1051937863", android: "com.adobe.spark.post" },
  ideogram: { ios: "6476790495" },
  miro: { ios: "1180074773", android: "com.realtimeboard" },
  replit: { ios: "1614022293", android: "com.replit.app" },
  v0: { ios: "6745097949" },
  lovable: { ios: "6757471107", android: "dev.lovable.build" },
  anki: { ios: "373493387", android: "com.ichi2.anki" },
  wolframalpha: { ios: "334989259", android: "com.wolfram.android.alpha" },
  photomath: { ios: "919087726", android: "com.microblink.photomath" },
  goodnotes: { ios: "1444383602", android: "com.goodnotes.android.app" },
  obsidian: { ios: "1557175442", android: "md.obsidian" },
  forest: { ios: "866450515", android: "cc.forestapp" },
  duolingo: { ios: "570060128", android: "com.duolingo" },
  "google-translate": { ios: "414706506", android: "com.google.android.apps.translate" },
  papago: { ios: "1147874819", android: "com.naver.labs.translator" },
  elsa: { ios: "1083804886", android: "us.nobarriers.elsa" },
  otter: { ios: "1276437113", android: "com.aisense.otter" },
  suno: { ios: "6480136315", android: "com.suno.android" },
  elevenlabs: { ios: "6743162587", android: "io.elevenlabs.coreapp" },
  runway: { ios: "1665024375", android: "com.runwayml.prod" },
};

const ua = navigator.userAgent;
const PLATFORM = /Android/i.test(ua) ? "android"
  : /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "ios"
  : "desktop";

/* 回傳 { href, external }；沒有任何可用連結時回傳 null */
export function openTarget(res) {
  if (!res || res.type !== "tool") return null;
  const web = safeUrl(res.url);
  const app = APPS[res.id];
  if (PLATFORM === "ios" && app?.ios) return { href: `https://apps.apple.com/tw/app/id${app.ios}`, external: true };
  if (PLATFORM === "android" && app?.android) {
    const play = `https://play.google.com/store/apps/details?id=${app.android}`;
    // 用官網網址當 App Link：已安裝就由 App 接手；沒裝或 App 不接這個網址時，轉到 Google Play
    if (web) {
      const u = new URL(web);
      return { href: `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=${app.android};S.browser_fallback_url=${encodeURIComponent(play)};end`, external: false };
    }
    return { href: play, external: true };
  }
  return web ? { href: web, external: true } : null;
}

/* 「開啟」連結的 HTML；cls 決定外觀 */
export function openLinkHTML(res, cls = "open-pill", label = "開啟") {
  const t = openTarget(res);
  if (!t) return "";
  return `<a class="${cls}" href="${esc(t.href)}"${t.external ? ' target="_blank" rel="noopener noreferrer"' : ""} aria-label="開啟 ${esc(res.name)}${t.external ? "（另開視窗）" : ""}">${label}</a>`;
}
