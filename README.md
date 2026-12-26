# 輕記帳 1.2.0
解壓縮後在包含 index.html 的目錄執行：
```sh
python3 -m http.server 8765 --bind 127.0.0.1
```
開啟 http://localhost:8765/ 。每次使用同一個網址及連接埠。第一次在線開啟後，待服務工作程序完成快取即可離線重開。初始帳本為空。可依序點數字、分類、✓ 試記，按「復原」撤回。
桌面 Chrome／Android 從瀏覽器選單安裝；iPhone Safari 從分享選單選「加入主畫面」。手機需要 HTTPS 或該手機自己的 localhost。
## 選用 Google Drive
1. 在自己的 Google Cloud 專案啟用 Google Drive API。
2. 在 Google Auth Platform 設定品牌與目標對象。測試階段將自己的帳號加入測試使用者，資料存取選 https://www.googleapis.com/auth/drive.file 。
3. 建立 OAuth 用戶端，類型選「網頁應用程式」。核准的 JavaScript 來源加入 http://localhost:8765 或部署來源（例如 https://YOUR-NAME.github.io，不含專案路徑）。保管好自己的 Cloud 設定。App 只需公開 Client ID。
4. 在設定展開 Google Drive 備份，按「連結／重新授權」，貼上 Client ID。先用示意帳本測試「立即備份」和預覽還原。
5. 之後不必再進設定：帳本有變動、距上次成功備份滿 24 小時時，首頁會出現「📤 該備份了」和「備份」按鈕。按一下，授權仍有效就直接上傳；授權已失效（App 重開或約 1 小時後）就先跳出 Google 授權，完成後自動接著上傳。超過 7 天沒備份時這一列變黃色。授權仍有效時，切回前景照樣在背景自動備份。
6. 還原（匯入 JSON 或從 Drive）前，App 會自動把目前的帳存成「還原前快照」（保留最近 3 份），可在 設定 → 匯出與還原 一鍵回復。
## GitHub Pages 子路徑
自行選擇要發布的儲存庫，只放應用檔案，排除帳本、備份及測試資料。從 Settings → Pages 指定包含 index.html 的分支與根目錄，從 https://YOUR-NAME.github.io/REPO/ 開啟。manifest、模組和 SW 均使用相對路徑。版本更新時同步調高 sw.js 的快取版本，發佈所有檔案後用 App 內的更新按鈕切換。
## 測試
ACCEPTANCE.md 列出實測環境與結果。test_app.py 使用 Python Playwright 與 Chromium，自行啟動暫存 localhost 伺服器；只使用示意帳本。
