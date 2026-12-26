# Quantum Algorithm Desktop

Windows x64 桌面版。從 GitHub Releases 取得執行檔後雙擊開啟。系統需要 Microsoft Edge WebView2 Runtime。Windows 版使用 Tauri、React、TypeScript 和 Rust。

- 下拉選單收錄 LeetCode 官方列出的語言及題庫標籤。每個標籤可開啟官方主題頁。內建 LeetCode 題目是精選子集。
- 難度為 1–9 星。LeetCode 的 Easy／Medium／Hard 分別對應 1–3／4–6／7–9 星，內建題目使用 App 評級。Codeforces 使用官方 rating 分段。
- 儲存平台帳號後，在「設定」或「練習筆記」點「匯入 Codeforces 題單」，匯入公開紀錄中的已完成題。Codeforces 題庫可在練習區下載，下載後可離線選題。
- LeetCode 的公開帳號同步只讀取最近 20 筆公開通過紀錄。要匯入完整題單，先在系統瀏覽器登入 LeetCode，再從「設定」或「練習筆記」點「匯入 LeetCode 題單」，在視窗中開啟題目資料。可用 Ctrl+S 儲存，再選「選取題單檔案」，支援 JSON 和包含題單的 HTML。也可複製資料頁上的完整 JSON，使用「貼上題單 JSON」。App 會核對登入帳號與完成題數。如果你曾把進度分到不同的 LeetCode Session，可以分別儲存和匯入，題單會合併。
- 平台匯入每題只保存一筆題目識別碼，推薦會排除題單中的題目。App 的練習筆記用於判斷是否獨立完成及要驗證的卡點。
- 「練習筆記」上方可匯出個人歷史題庫或匯入 JSON 備份。備份包含練習筆記、平台已完成題單、推薦偏好及下載的 Codeforces 題庫。舊版備份中的 Accepted 紀錄會在還原時轉成去重題單。
- 到「設定 → ChatGPT 訂閱」點 Continue with ChatGPT，使用系統瀏覽器登入並同意訂閱用量。App 使用該帳號提供的模型。登入續期憑證由系統憑證庫保存，重開 App 時會自動恢復授權。
- 筆記預設放在 App 的本機資料目錄下。可在設定切換到 Obsidian vault 或專案既有的 notes/。
- 從「練習筆記」刪除的檔案會移到筆記資料夾內的 .quantum-trash。要復原時，把 Markdown 檔移回筆記資料夾即可。

## 練習工作區

- [搜尋題目](docs/screenshots/01-search.png) 可輸入題名、題號或支援的 LeetCode／Codeforces 網址。找不到的題目可以補上名稱與主題後直接寫筆記。
- [C++ 編輯器](docs/screenshots/02-editor.png) 使用本機 PATH 中的 clang++ 或 g++。執行測資會在本機以目前使用者的權限執行程式，請只執行可信任的程式碼。可自行輸入測資，或[載入測資並畫圖](docs/screenshots/03-graph.png)。
- [練習筆記](docs/screenshots/04-notes.png) 的「接續練習」會還原已儲存的程式碼、測資、對話與圖形。側欄的 [C++ 模板](docs/screenshots/07-library.png) 可依名稱或分類搜尋，也可新增或匯入自己的檔案。
- 在[設定](docs/screenshots/05-settings.png)先儲存平台帳號，再開啟 [LeetCode 匯入視窗](docs/screenshots/06-import.png) 或同步 Codeforces。截圖使用示範資料。
## 本機工具鏈（Windows x64）

在「設定 → 本機工具鏈」可分別安裝 C++（LLVM-MinGW）、Python 3（CPython 嵌入版）與 Java（Temurin JDK 17）。下載後會先驗證 SHA-256。安裝完成即可回練習工作區執行測資，Python 和 Python3 共用同一套直譯器。

在專案內執行時，下載、解壓縮與安裝都在專案根目錄的 `.toolchains` 下。獨立版放在執行檔旁的 `.toolchains`。實際路徑會顯示在設定頁。App 優先使用這些本機版本，各語言的環境設定只套用在執行的子程序。尚未安裝時會沿用原本可用的工具。

## 從原始碼建置

安裝 Node.js、Rust，以及對應平台的 Tauri [建置工具](https://v2.tauri.app/start/prerequisites/)。

```powershell
npm ci
.\scripts\package-release.ps1
```

GitHub Actions 的 Windows 建置會將 EXE 上傳到該次執行的 Artifacts。發布時，把執行檔附在 GitHub Release。

每次更新 Windows 發布檔時，執行上面的腳本。它會檢查型別、建置前端及 Windows x64 EXE，接著依 Tauri 版本更新 `release/<版本>/` 裡的 EXE、ZIP 和 `SHA256SUMS.txt`。Cargo 的原始 EXE 會保留在 `src-tauri/target/release/quantum-algorithm.exe`，兩個位置都由 Git 忽略。若已有驗證過的建置，可加上 `-PackageOnly` 重新打包。

## 專案結構

- src/ 包含 React／TypeScript 介面。
- src-tauri/ 包含 Rust 應用邏輯、題庫和 Tauri 設定。
- release/ 用於存放本機發佈檔。
