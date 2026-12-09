# 開源發布前檢查報告

檢查日期：2026-12-09（Asia/Taipei）

預定儲存庫：`gogo737752-collab/CNC-FANUC-Simulator`

狀態：**本機預備版；尚未建立或推送公開 GitHub 儲存庫**

## 1. 程式碼與結構

公開預備版從現有離線模擬器擷取原始碼，不使用網站發布副本的生成目錄。`cutter-comp.js`、`powermill.js`、`tool-library.js`、`cut-footprint.js`、`diagnostics.js`、`extensions.js`、`view-geometry.js`、`style.css` 與原始版 SHA-256 相同；`simulator.js` 只把預設毛胚改為一般教學尺寸；`app.js` 只移除示範程式中的題號；`index.html` 移除題圖連結與題號文字，並同步改用一般教學毛胚尺寸。核心模擬功能未重寫。`tests/` 保留原測試架構，並以原創 TAP 測資替換來源不明的實際加工檔。

專案是純 HTML/CSS/JavaScript；瀏覽器執行期、Node 測試均無 npm 第三方套件。CI 使用 GitHub 官方 `actions/checkout@v4` 及 `actions/setup-node@v4`，未把其程式碼複製進儲存庫。原有檔案未發現第三方原始碼的授權或著作權標頭；這是檔案內容檢查，不能單獨證明每一行的原始權利。官方 FANUC 手冊只曾作為語義參考，未放入公開檔案。

## 2. 授權與素材

- 維護者表示由其主導設計、透過 Codex 輔助開發，並同意將其有權授權的原始碼以 MIT 公開。`LICENSE` 以 GitHub 帳號作為署名；若有共同作者、受雇／委託成果或先前取得的第三方程式碼，公開前須由權利人再次核對並保留必要聲明。
- MIT 允許使用、修改及再散布，但須保留著作權與授權聲明。MIT 不會替第三方題目、素材或加工程式補足權利。參考：[Open Source Initiative MIT 授權全文](https://opensource.org/license/mit)。
- **排除**授權不明的技能檢定 PDF、舊截圖、原始 PowerMill `203.tap`、部署副本與私有設定。公開版沒有官方題目、題圖或實機加工檔。`teaching-powermill.tap` 是為此專案撰寫的原創教學測資；兩張畫面由公開預備版本機重新擷取。
- `.gitignore` 預設排除新的 `.tap`、`.nc`、`.cnc`、`.gcode`、PDF、環境檔及產生目錄，只明確納入原創教學 TAP。未來新增素材應逐一查驗再散布權。
- FANUC、PowerMill 名稱只描述相容格式，不表示廠商認可、完整相容或商標授權。

## 3. 機密與個資檢查

對預備發布樹的可讀文字檔掃描 API Key、常見 token／私鑰格式、密碼、電子郵件、私人絕對路徑、電腦帳號、原題圖編號與原始 TAP 檔名；未找到實際憑證、個資或私人路徑。掃描中 `SECURITY.md` 的「API keys」字樣與 `CONTRIBUTING.md` 的「license」字樣是一般說明，不是秘密。PNG 畫面顯示內建教學程式，不含使用者加工資料。這是靜態檢查，公開前仍應以最終 Git 暫存清單再核對一次。

## 4. 測試結果

| 檢查 | 實際結果 |
| --- | --- |
| 原始版 Node 測試基線 | Node v24.19.0，70 通過、0 失敗 |
| 公開預備版 Node 測試 | Node v24.19.0，70 通過、0 失敗、0 跳過；`node --test tests/*.test.js` |
| 離線 Chrome `file://` 內建範例 | 13 段刀路、0 則提示、無 JavaScript 例外 |
| 原創 PowerMill 風格 TAP 匯入 | 11 段刀路、7 則提示、2 把刀、程式座標預覽啟用 |
| 編輯後舊刀路失效與重新解析 | 舊播放按鈕停用；重新解析後 1 段刀路、0 則提示 |
| 390 px Chrome 視窗 | 無整頁橫向溢出、無 JavaScript 例外 |
| GitHub Actions | 工作流程已建立；公開前**尚無雲端執行結果** |

測試檔包括解析、幾何補正、座標、刀具庫、診斷、切削足跡、PowerMill 格式與 12,000 行效能案例。原始 `203.tap` 的 7,332 段回歸案例因再散布權未確認而排除；原創測資涵蓋匯入格式與語義，但**不等於重新驗證同一份實際 PowerMill 加工檔**。未在真實 FANUC 控制器驗證。CI 的 Node 20／22／24 結果須等公開後首次工作流程執行才能確認。

## 5. 技術風險與發布決定

本工具的數值與碰撞為教學近似；G05/G05.1 不模擬平滑／加減速；2D 足跡不是 3D 去料；機械行程、刀柄、夾具及完整參數未建模。既有 PowerMill T6 欄位含專案特定預設，匯入後須人工確認。README、介面及安全政策均明示**不能完全取代實體 CNC 控制器**。

本機整理與測試已完成。公開發布仍待維護者檢視本報告、確認權利歸屬與 MIT 署名，並明確同意建立及推送公開儲存庫。公開後還需核對 GitHub Actions 首次執行結果。此專案沒有已驗證的公開使用人數、Stars、外部貢獻者或既有公開維護紀錄，申請時不得填寫推測數字。[OpenAI 官方說明](https://developers.openai.com/community/codex-for-oss)指出計畫面向核心維護者及廣泛使用的公開專案，也允許說明其他重要價值；[計畫條款](https://learn.chatgpt.com/docs/codex-for-oss-terms)要求申請資料真實完整，申請不保證入選。
