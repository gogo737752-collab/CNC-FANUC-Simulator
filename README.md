# CNC FANUC Simulator

[English](README.en.md) · [線上展示](https://gogo737752-collab.github.io/CNC-FANUC-Simulator/) · [繁體中文操作教學](docs/USER_GUIDE.zh-TW.md) · [測試方法](docs/TESTING.md) · [發布前報告](docs/PRE_RELEASE_AUDIT.zh-TW.md)

一個可直接離線開啟的 CNC 銑床刀路教學工具。輸入 FANUC 風格 G-code，逐段查看刀具路徑、座標、刀具與 H/D 補正，以及警示。以乙級銑床學習情境設計，但**不含官方技能檢定題目或解答**。本專案與 FANUC、Autodesk PowerMill 或技能檢定機構無關。

![模擬器實際畫面](docs/images/simulator-desktop.png)

## 快速開始

1. 使用現代 Chrome、Edge 或 Firefox 直接開啟 `index.html`，不需安裝套件、啟動伺服器或連線。
2. 按「載入示範」或貼上自己的 G-code，檢查毛胚尺寸、座標基準、刀具及補正表。
3. 按「解析程式」，再用播放、單步與進度列檢查路徑及「逐段檢查」訊息。
4. 匯入 `.tap`、`.nc`、`.txt` 或 `.cnc` 時，先確認來源及控制器參數。缺少實測刀長或 H 值，可用「程式座標預覽」查看軸路徑；此模式不能驗證實際刀尖或切削足跡。

程式與刀具資料保存在目前瀏覽器的 `localStorage`。可下載程式及匯入／匯出刀具 JSON。頁面不需要網路服務。操作細節見[繁體中文教學](docs/USER_GUIDE.zh-TW.md)。

## 現有功能

- G00/G01、G17/G18/G19 圓弧與螺旋、G90/G91、G20/G21、G28、G53、G54、G81/G83/G80、G98/G99，以及常見 T、S、F、M 指令的明確子集。
- G41/G42/G40 的 G17 刀徑半徑補正、G43/G49 刀長補正、獨立的刀具實際尺寸與 H/D 表。
- XY、XZ、YZ、等角路徑投影；播放、單步、來源行高亮、M01 選擇性停止、縮放與平移。
- 毛胚相交、進給、主軸、刀長與未知指令等診斷；2D 切削足跡為教學投影。
- PowerMill FANUC 風格 TAP 匯入：UTF-8/Big5/CP950、刀具註解、G05/G05.1 狀態記錄、G53、三平面圓弧。匯入時保留原始加工文字。

## 技術界線與安全

這是**教育用幾何模擬器，不是實體 CNC 控制器、完整 FANUC 模擬器或實機安全驗證工具**。控制器型號、參數及後處理器設定可能改變刀補、固定循環、G28/G53 與座標語義。G05/G05.1 只記錄狀態，不模擬高速平滑或機台加減速。2D 足跡不表示 3D 剩料；未模擬機械行程、刀柄、夾治具碰撞、伺服動態或完整巨集。圓弧與碰撞採取樣及浮點近似。上機前必須由合格人員核對實機手冊、工件座標、補正、夾治具並空跑。

PowerMill 匯入解析器保留一個既有的 **T6 專案預設**（Ø6 鑽頭、45°、2 刃、H6）。它不是通用 PowerMill 規則，匯入其他程式後務必核對並修改刀具庫。PowerMill 註解中的 `LENGTH` 只記錄來源值，不能當成實測刀長或 H 值。

## 測試與架構

安裝 Node.js 20 或更新版，執行 `node --test tests/*.test.js`。測試使用 Node 內建模組，沒有 npm 執行期依賴。`simulator.js` 處理解析和運動；`cutter-comp.js` 處理 G17 補正；`powermill.js` 處理檔案解碼與刀具註解；`tool-library.js` 管理刀具；`app.js` 管理離線 UI。詳見[測試說明](docs/TESTING.md)及[路線圖](ROADMAP.md)。

## 授權與貢獻

有權公開的本專案程式碼與文件採 [MIT License](LICENSE)。FANUC 與 PowerMill 名稱屬各自權利人；提及它們僅為描述相容格式。未納入授權不明的題圖、教材或原始 PowerMill 加工檔。貢獻前請看 [CONTRIBUTING.md](CONTRIBUTING.md)；安全問題請看 [SECURITY.md](SECURITY.md)。
