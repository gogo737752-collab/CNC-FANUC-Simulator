# Contributing / 貢獻指南

This is a small, dependency-free educational simulator. Please open an issue with a reproducible G-code example, expected behavior, controller model and relevant parameter assumptions before proposing changes to motion semantics. Avoid sharing production programs, exam papers, personal data, or proprietary postprocessor files.

Run `node --test tests/*.test.js` before a pull request. For parser or geometry changes, add a numeric regression test and manually check `index.html` with a local browser. Keep the page usable through `file://`; do not introduce a server or build dependency without discussing the maintenance cost.

Supported behavior must be documented. Unknown commands that affect motion should fail clearly instead of silently producing a plausible path. New test fixtures must be original or have documented redistribution permission. By contributing, you agree to license your contribution under MIT and confirm you have the necessary rights.

本專案是零執行期依賴的教育用模擬器。回報運動語義問題時，請附可重現的原創 G-code、預期結果、控制器型號及參數假設。請勿附上未獲授權的加工程式、檢定題目或個資。提交前執行上述測試，並確認離線開啟頁面可用。新增測資須有公開再散布權；貢獻內容以 MIT 授權。
