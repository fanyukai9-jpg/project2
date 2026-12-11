# AI 工具與 Skill 資源庫

程式設計期末專案：給大學生的 AI 工具與 Skill（提示詞範本）資源庫網站。
純 HTML／CSS／JavaScript，不需要建置，直接用 GitHub Pages 發布。

## 功能

| 編號 | 功能 | 需要登入 |
| --- | --- | --- |
| F1 | 瀏覽、搜尋、分類篩選官方資源，查看詳細頁 | 否 |
| F2 | Google 登入（Firebase Authentication） | — |
| F3 | AI 任務推薦：描述作業，Gemini 從資源庫挑工具排步驟；可修改、調整順序、加入工具，採用後存到「我的清單」 | 是 |
| F4 | 收藏工具，用自訂標籤分類與篩選 | 是 |
| F5 | 我的資源：新增只有自己看得到的工具或提示詞 | 是 |
| F6 | AI 自動整理：貼網址或提示詞，Gemini 填好名稱、簡介、分類、標籤，確認後才儲存，可還原 | 是 |
| F7 | 把私人資源推薦到官方資源庫，顯示審核狀態與退回原因 | 是 |
| F8 | 管理後台：核准／退回送審、新增／編輯／刪除官方資源、匯入初始資源 | 管理者 |

另有「我的清單」頁，可以逐步勾選完成。

## 四項必備技術對應

- **GitHub Pages**：整個網站是靜態檔案，放在這個 repo 的根目錄。
- **Google 登入**：`js/backend-firebase.js` 的 `signInWithPopup` + `GoogleAuthProvider`。
- **Cloud Firestore＋存取規則**：資料結構見下方，規則在 `firestore.rules`。
- **Gemini AI**：透過 Firebase AI Logic 呼叫，回應使用 JSON Schema 固定格式（`js/ai-core.js`），結果一定先讓使用者檢查、修改後才儲存。

## 本機執行

```bash
python3 -m http.server 8000
# 開 http://localhost:8000
```

`js/config.js` 留空時，網站會以 **本機模擬模式** 執行：資料存在瀏覽器 localStorage，登入是「示範同學」（管理者），AI 改用關鍵字比對。方便在還沒設定 Firebase 時展示所有畫面。

## 接上 Firebase

1. 到 [Firebase 主控台](https://console.firebase.google.com/) 建立專案，新增一個「網頁應用程式」，把 `firebaseConfig` 的值貼到 `js/config.js`。
2. **Authentication** → 登入方式 → 啟用 **Google**。
   在「設定 → 已授權網域」加入 `你的帳號.github.io`。
3. **Firestore Database** → 建立資料庫（正式版模式），再到「規則」分頁貼上 `firestore.rules` 的內容並發布。
4. **AI Logic** → 開始使用 → 選 **Gemini Developer API**（免費方案即可）。
   模型名稱在 `js/config.js` 的 `GEMINI_MODEL`，模型下架時改這裡。
5. 設定第一位管理者：
   1. 先用 Google 登入網站一次。
   2. 到 Authentication → 使用者，複製自己的「使用者 UID」。
   3. 到 Firestore 新增集合 `admins`，新增文件，**文件 ID 填 UID**（欄位放 `name` 即可）。
   4. 重新整理網站，導覽列會出現「管理後台」。
6. 進「管理後台 → 所有資源」按 **匯入初始資源**，把 `data/seed.js` 的 26 個資源寫進 Firestore。

建議再做：到 Firebase 主控台為網頁應用程式啟用 [App Check（reCAPTCHA Enterprise）](https://firebase.google.com/docs/ai-logic/app-check)，防止別人盜用你的 Gemini 額度。

## 發布到 GitHub Pages

repo → Settings → Pages → Source 選 `Deploy from a branch`，Branch 選 `main`、資料夾 `/ (root)`，儲存後約一分鐘就能在 `https://你的帳號.github.io/project2/` 看到。

## Firestore 資料結構

```
resources/{id}                      官方資源（所有人可讀，管理者可寫）
users/{uid}/favorites/{resourceId}  收藏與自訂標籤
users/{uid}/myResources/{id}        私人資源
users/{uid}/plans/{id}              採用的 AI 推薦清單
submissions/{id}                    送審紀錄（pending / approved / rejected）
admins/{uid}                        管理者名單（只能從主控台修改）
```

## 檔案結構

```
index.html
css/tokens.css      設計變數（顏色、字級、間距、圓角、陰影）
css/base.css        共用元件
css/pages.css       各頁樣式
css/mobile.css      手機版專用樣式（視窗 900px 以下），手機版與電腦版分開維護
js/app.js           進入點、導覽列、路由
js/store.js         共用狀態
js/backend-firebase.js / backend-mock.js   兩種後端，介面相同
js/ai-core.js       Gemini 提示詞、回應格式與結果驗證
js/ui.js            卡片、對話框、側邊面板、標籤輸入
js/views/*.js       各頁面
data/seed.js        初始資源
firestore.rules     Firestore 存取規則
```

工具資訊僅供參考，價格與功能以各工具官網為準。
