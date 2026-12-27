# Quantum Algorithm Desktop

## Web 版

Windows 直接雙擊 `Quantum-Algorithm-Web.exe`，程式會啟動本機服務並開啟預設瀏覽器。也可使用一般執行檔加上 `--web` 啟動。使用者免編譯，需要 WebView2 Runtime 支援登入視窗。結束時可按「結束網頁版」。

兩種入口載入同一份前端，使用同一組 Rust 指令、個人檔案、題庫與登入設定。瀏覽器透過僅限本機的連線使用語言伺服器、編譯與測資、官方題面、平台匯入和 ChatGPT。請從啟動檔開啟，讓瀏覽器取得這次連線的授權。線上功能需要網路，測試與補全使用設定內的本機工具。

### 個人檔案與手動同步

1. 到「設定 → 個人檔案與同步」選擇或新增個人檔案。原本的資料保留在主要檔案。切換後會載入對應的資料目錄。個人檔案適合區分不同練習進度，不提供帳號登入驗證或密碼鎖。
2. 第一次按「建立同步檔」，每份個人檔案選一個獨立的 JSON，可存到 OneDrive、iCloud Drive、Dropbox 等服務的本機同步資料夾。在另一台裝置先新增或選取對應的個人檔案，再按「載入同步檔」。載入前會顯示合併預覽。同名異內容的筆記保留衝突副本，偏好與自訂模板會套用進度檔內的內容。
3. 以後換電腦時先按「載入同步檔」，練習完按「更新同步檔」，等雲端資料夾完成同步後再換機。若連結的檔案已變動，更新會中止。
4. 練習筆記、程式碼、對話、手動測資、平台紀錄、模板、介面偏好及匯入字型會寫入明文進度檔。請選用自己的私人資料夾。同步由 App 讀寫你指定的檔案，雲端傳輸由你選用的服務處理。ChatGPT 登入與同步功能分開運作。

### 外觀與字型

「設定 → 外觀與編輯器」提供 12 款介面主題、10 款 CodeMirror 配色和 8 款內建等寬字型。LeetCode、Codeforces、HackerRank 和 CodeChef 主題使用 Simple Icons 的平台圖示。可匯入一款 2 MB 內的 TTF、OTF、WOFF 或 WOFF2，字型隨個人檔案保存，切換介面主題可維持原有編輯器配色。

### 重新建置 Web 版

開發者備妥下方桌面版的建置環境後，在專案根目錄執行 `npm ci`、`npm run typecheck` 和 `npm run build:web`。Windows 會在專案根目錄產生 `Quantum-Algorithm-Web.exe`。每個平台的啟動檔使用當地系統的工具與登入服務。

### 教練模式

兩種模式都會延續同一題的討論。思路模式會協助釐清推論並視需要提示下一步。解答模式可以直接講解解法，追問時只回答相關部分。本輪明確要求完整程式碼時，才會請教練提供整份程式。

## 桌面版

Windows x64 桌面版。從 GitHub Releases 取得執行檔後雙擊開啟。系統需要 Microsoft Edge WebView2 Runtime。Windows 版使用 Tauri、React、TypeScript 和 Rust。

- 下拉選單收錄 LeetCode 官方列出的語言及題庫標籤。每個標籤可開啟官方主題頁。內建 LeetCode 題目是精選子集。
- 難度為 1–9 星。LeetCode 的 Easy／Medium／Hard 分別對應 1–3／4–6／7–9 星，內建題目使用 App 評級。Codeforces 使用官方 rating 分段。
- 儲存平台帳號後，在「設定」或「練習筆記」點「匯入 Codeforces 題單」，匯入公開紀錄中的已完成題。Codeforces 題庫可在練習區下載，下載後可離線選題。
- 登入 LeetCode 後點選「匯入 LeetCode 題單」會同步所有已完成題目。檔案與文字匯入仍可從設定頁的其他匯入方式使用。
- 平台匯入每題只保存一筆題目識別碼，推薦會排除題單中的題目。App 的練習筆記用於判斷是否獨立完成及要驗證的卡點。
- 「練習筆記」上方可匯出個人歷史題庫或匯入 JSON 備份。備份包含練習筆記、平台已完成題單、推薦偏好及下載的 Codeforces 題庫。舊版備份中的 Accepted 紀錄會在還原時轉成去重題單。
- 到「設定 → ChatGPT 訂閱」點 Continue with ChatGPT，使用系統瀏覽器登入並同意訂閱用量。App 使用該帳號提供的模型。登入續期憑證由系統憑證庫保存，重開 App 時會自動恢復授權。
- 筆記預設放在 App 的本機資料目錄下。可在設定切換到 Obsidian vault 或專案既有的 notes/。
- 從「練習筆記」刪除的檔案會移到筆記資料夾內的 .quantum-trash。要復原時，把 Markdown 檔移回筆記資料夾即可。

## 練習工作區

- [搜尋題目](docs/screenshots/01-search.png) 可輸入題名、題號或支援的 LeetCode／Codeforces 網址。找不到的題目可以補上名稱與主題後直接寫筆記。
- [練習筆記](docs/screenshots/04-notes.png) 的「接續練習」會還原已儲存的程式碼、測資、對話與圖形。側欄的 [演算法模板](docs/screenshots/07-library.png) 可依名稱或分類搜尋，也可新增或匯入自己的檔案。
- [多語言編輯器](docs/screenshots/02-editor.png) 支援切換語言、側欄分割、手動測資和 [LeetCode 函式模式](docs/screenshots/12-leetcode.png)，亦可將測資載入[圖形視覺化](docs/screenshots/03-graph.png)。
- [選擇難度](docs/screenshots/14-difficulty.png) 或使用 [自動推薦](docs/screenshots/15-adaptive.png)。已儲存過練習內容的題目，會自動恢復上次的版本。
- [設定頁](docs/screenshots/05-settings.png) 可安裝編譯工具和同步完成清單。[舊版檔案匯入](docs/screenshots/06-import.png) 可在需要時開啟。

## 平台同步

先在設定儲存使用者名稱。Codeforces 使用公開提交紀錄；LeetCode 先在 App 內的 LeetCode 視窗登入並完成平台驗證，接著按「匯入 LeetCode 題單」。已登入且工作階段仍有效時，可直接同步完整完成紀錄。同步會先比對帳號、去重並核對題數。平台要求重新登入或阻擋連線時會提示原因，已儲存的紀錄仍可使用。已有 HTML、JSON 或題目網址的人也可選擇手動匯入。

匯入成功後，主畫面會開啟自動難度，顯示本次建議與候選題。若指定題目主題，也會嚴格套用該條件。推薦難度來自本機可對照分級的完成紀錄與練習筆記。Codeforces 使用題目分數，LeetCode 使用官方難度分組。

## 推薦與題庫

- 「推薦下一題」與搜尋會先更新所選平台的公開題庫。全部平台會一起更新 LeetCode 和 Codeforces。更新失敗會顯示平台與原因，確認後才能使用上次成功的快取來選題或搜尋。
- 勾選「自動調整難度」可根據同步完成的題目與近期筆記估算起點。手選難度會關閉自動模式。指定 Codeforces 2000 分時，所有候選題都要等於 2000 分。LeetCode 公開題庫把 Easy、Medium、Hard 對應到 2、5、8 星。九星制用於跨平台比較。
- 已同步完成的題和已完成的練習筆記會從候選清單排除。推薦時先比對難度，再抽主題，最後才交給可選的 AI 選題。按「顯示主題」可查看本題標籤。

## 編輯器、題面與測資

- Codeforces、LeetCode 都能在練習頁看題面和範例。題面旁的「翻譯成繁體中文」會透過設定中已連結的 ChatGPT 帳號翻譯文字，可隨時切回原文。程式碼、公式和測資保留在本機原始結構內。若有漏譯或公式順序改變，該段會保留原文。按「補譯缺漏段落」即可只重送這些段落。
- 工作區隨視窗寬度展開。選題、搜尋、推薦由上往下排在練習區上方。點「收合選題」可讓題面與編輯器移到上方，點「展開選題」即可重新選題。
- **整體介面**可用側欄的 − / + 或 Ctrl 加減鍵調到 80%～150%。點百分比或按 Ctrl+0 還原為 100%。
- **程式碼字級**可用編輯器工具列的 − / + 調到 10～32px。點中間的數字還原為 15px。全螢幕也能調整。App 會分別記住介面縮放與程式碼字級。
- 拖曳題面和編輯器間的分隔線調整寬度，拖曳編輯器底部調整高度。按兩下分隔線恢復自動適應視窗。Tab 縮排、Shift+Tab 反向縮排，Ctrl+Space 呼叫目前語言的補全引擎。每題的計時器預設 20 分鐘。
- Python 3、Java、C++ 可本機執行，每次最多 12 組測資，每組限時 2 秒。一般程式從標準輸入讀取。LeetCode 支援載入題目函式簽名及呼叫 Solution 方法，每個參數一行 JSON。樹、鏈結串列、原地修改、互動和特殊判題需自行處理輸入與比對。程式會以目前使用者權限執行，請只執行可信任的程式碼。
- 側欄「演算法模板」收錄 60 個模板，預設 C++，可切換 Python 和 Java。複製與編輯會使用選取的語言。

## 編輯器補全

工具列「補全」會顯示目前的引擎。輸入成員存取符號或按 Ctrl+Space 取得建議，按 ↑ / ↓ 選擇，再按 Enter 或 Tab 套用。未選取時 Tab 仍縮排，Enter 仍換行，Esc 關閉選單。候選由各語言套件提供；找不到伺服器時會顯示缺少的指令，安裝後按「重試」。

C++ 請先確認工具列顯示 **clangd**。例如已有 `#include <iostream>` 和 `using namespace std;`，在 `main` 裡輸入 `ios::sy` 就能看到 `sync_with_stdio` 的參數；沒有引入 std 名稱空間時請用 `std::ios::sy`。App 使用 C++20，並沿用本機編譯的 `bits/stdc++.h` 備援。

| 語言 | 補全來源 |
| --- | --- |
| C、C++ | LLVM `clangd`。優先尋找 App 安裝的 LLVM 工具鏈，再找本機執行檔；只有 GCC 時需另裝 clangd |
| Java | Eclipse JDT LS（`jdtls`）與相容的 JDK |
| Python、Python 3、Pandas | Pyright（`pyright-langserver`） |
| JS、Vanilla JS、React、TypeScript | `typescript-language-server` 與 TypeScript |
| Bash、PHP | `bash-language-server`、`intelephense` |
| C#、Ruby、Swift、Go | `csharp-ls`、`ruby-lsp`、`sourcekit-lsp`、`gopls` |
| Scala、Kotlin、Rust | `metals`、`kotlin-language-server`、`rust-analyzer` |
| Racket、Erlang、Elixir、Dart | `racket -l racket-langserver`、`erlang_ls`、`elixir-ls`、`dart language-server` |
| MySQL、MS SQL Server、Oracle、PostgreSQL | 內附 `@codemirror/lang-sql` 的 MySQL、MSSQL、PLSQL、PostgreSQL 方言補全，無須資料庫連線 |

桌面版與 Web 版透過 `@codemirror/lsp-client` 和本機語言伺服器交換目前編輯文件。每次練習使用獨立暫存目錄，切換題目、語言或離開編輯器時關閉伺服器。標準函式庫、第三方套件和專案層級的補全仍取決於本機 SDK 與語言伺服器支援。

- 可把對應伺服器的執行檔與相依檔放在 `.toolchains/lsp/bin`，或將官方啟動程式加入 PATH。各伺服器另行安裝，不會隨單一 EXE 複製。
- 使用 Node.js 22.22.2 以上版本時，可在專案根目錄或可攜版 EXE 旁執行下列指令，將常用 Node 套件裝在 App 目錄內：

```powershell
npm install --prefix .toolchains/lsp --save-exact --ignore-scripts pyright@1.1.414 typescript@5.9.3 typescript-language-server@6.1.0 bash-language-server@5.8.1 intelephense@1.18.5
```

- Java 也可將 Eclipse JDT LS 解壓到 `.toolchains/lsp/jdtls`（下方有 `plugins` 和各平台設定）。App 優先使用選定的 JDK，再找 `.toolchains/lsp/runtime/bin/java` 和 PATH 中的 Java。請依伺服器版本選擇相容的 JVM。

## 本機工具鏈

在「設定 → 本機工具鏈」選版本後按安裝。平台與 CPU 由 App 自動判斷，版本清單收錄 Windows、Linux、macOS 的 x86-64 和 ARM64 套件。版本可並存，安裝後可直接切換。本次實測平台為 Windows x64。

Windows x64 預設的 GCC 15 使用 libstdc++，原生提供 `bits/stdc++.h`。沒有此標頭的工具鏈可使用 App 提供的 C++20 常見標準標頭集合，GNU PBDS 等擴充仍需要對應的標準函式庫。

下載來源與 SHA-256 會顯示在設定頁。App 對照內建清單驗證長度與雜湊，Windows 另交給附件服務檢查，通過後才解壓到暫存目錄，檢查完成後啟用。若防毒軟體攔截，請保持隔離並查閱防毒紀錄。保留在清單的版本可供選擇，檔案仍須通過檢查。

開發版安裝於專案根目錄的 `.toolchains`。可攜版安裝於執行檔或 macOS App 旁的 `.toolchains`。App 優先使用選定的本機版本，PATH 和 JAVA_HOME 只套用至子程序。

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
