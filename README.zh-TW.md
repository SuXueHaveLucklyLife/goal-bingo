# Goal Bingo 目標賓果板

[English](README.md) | **繁體中文**

把一年的 16 個目標放進 4 × 4 的賓果板，再寫下 10 個獎勵，讓 App 幫你藏起來。每連成一條線，就揭曉其中一個。

我想把一年的目標變成一場遊戲：每連成一條線，就獎勵自己一次。把獎勵藏起來，是因為不知道會抽到什麼，更讓人想完成下一格。

**[線上試玩](https://suxuehavelucklylife.github.io/goal-bingo/)**：可以先看範例，或直接建立自己的賓果板，不用註冊。

<p align="center">
  <img src="docs/screenshots/zh-board.jpg" width="300" alt="玫瑰色玻璃質感的 4 × 4 目標板，四條連成的線亮起來">
  &nbsp;&nbsp;
  <img src="docs/screenshots/zh-reveal.gif" width="300" alt="完成一個目標後連成一橫排，禮物盒打開，揭曉獎勵">
</p>

<p align="center"><sub>所有截圖都是範例資料。</sub></p>

## 可以做什麼

- **一次貼上所有目標。** 寫「運動 100 次，12/31」，就會自動填好名稱、次數和期限，並告訴你日期讀成哪一天，方便檢查。
- **記次數，或直接標記完成。** 寫「每週 3 次」時，會幫你算出一年的建議次數，由你決定。
- **藏起自己的獎勵。** 10 條線各藏一個，也可以加圖片。
- **知道什麼快到期。** 可以依月份或分類查看。逾期時會問你要延期、換一個，還是就到這裡。
- **開始新的一年。** 先匯出備份，再清空重來。
- **變成你的樣子。** 年份、最上方的一句話、分類和五種色系都能自己選。
- **繁體中文和英文。** 預設跟著手機語言，也可以在設定裡切換。
- **安裝後，沒有網路也能用。**

<p align="center">
  <img src="docs/screenshots/zh-reveal.jpg" width="230" alt="打開的禮物盒，揭曉獎勵「一日小旅行」">
  <img src="docs/screenshots/zh-pink.jpg" width="230" alt="同一個賓果板，換成淺色的粉紅奶油色系">
  <img src="docs/screenshots/zh-check.jpg" width="230" alt="檢查貼上的目標，「12/31」讀成 12月31日">
</p>
<p align="center"><sub>連線揭曉 · 粉紅奶油色系 · 貼上後確認日期</sub></p>

## 設計決策

- **完成後永久鎖定。** 完成前會再問一次，確定後就不能反悔。這樣「完成」才有份量，按下去的那一刻也更有感覺。
- **連線前，獎勵保密。** 任何畫面都不會透露哪條線藏了什麼，備份檔也經過編碼，不會不小心看到。驚喜就是重點。
- **延期會留下紀錄。** 計畫會變，延期沒關係；留下紀錄，才看得到這一年真正的過程。開始記錄進度前，則可以自由修改。
- **資料只存在你的裝置上。** 目標可能很私人，所以不用註冊帳號。代價是備份要自己做。

## 安裝到 iPhone

可以用[線上版](https://suxuehavelucklylife.github.io/goal-bingo/)，或是[自己架設](#自己架設)。線上版不含到期通知。

1. 用 Safari 打開網址。
2. 打開分享選單，點「加入主畫面」。
3. 打開「以網頁 App 打開」，再點「加入」。
4. 從主畫面打開 Goal Bingo，在那裡建立賓果板。

請**先安裝，再寫目標**。主畫面的 App 和 Safari 的資料是分開的。

## 隱私

- 目標、進度、獎勵和圖片都存在你裝置上的瀏覽器裡。沒有帳號、廣告，也沒有使用追蹤。
- 刪除 App、清除網站資料或手機遺失，資料就沒了。請偶爾到設定匯出備份。
- 備份檔只有編碼，**沒有加密**。拿到檔案的人有辦法解開，請放在只有你看得到的地方。
- 和任何網站一樣，提供網站的主機看得到一般的連線資訊，例如 IP 位址。
- **到期通知是選用功能，預設關閉。** 架設的人有設定通知後端時才會出現。開啟後，後端會存下目標的期限、隨機編號、通知設定、時區、語言，以及 Apple 給這支手機的推播位址。目標名稱、進度和獎勵都不會送出。

## 怎麼做出來的

我負責構想、需求、產品設計決策和 iPhone 實測；程式由 Anthropic 的 AI 程式工具 Claude Code 協助完成。

這個公開版是從我自己用的版本延伸出來的，另外加了雙語、自選年份、開始新的一年和線上試玩。我用 iPhone 11 Pro（iOS 27.2.1）實測過線上試玩版，包括 Safari、主畫面 App、離線使用和還原備份。每次更新也要先通過 Chrome 和 WebKit（Safari 使用的引擎）的自動測試，才會發布。試玩版不含到期通知，所以這次 iPhone 實測沒有測到通知。

## 給開發者

### 技術架構

| 部分 | 使用 |
|---|---|
| App | TypeScript、Preact、Vite |
| 儲存 | 裝置上的 IndexedDB |
| 離線使用 | Service worker，只管自己的資料夾 |
| 玻璃效果 | WebGL 2，不支援時改用一般 CSS |
| 到期通知（選用） | Cloudflare Workers、Durable Objects、標準 Web Push |
| 測試 | Vitest 測規則，Playwright 測 Chrome 和 WebKit |

```
src/domain/    目標、連線和獎勵的規則，不含畫面和儲存
src/data/      儲存、備份和圖片
src/i18n/      中英文的所有文字
src/ui/        畫面和樣式
src/example/   範例資料，只放進試玩版
worker/        選用的通知後端
tests/、e2e/   規則測試和瀏覽器測試
```

### 在電腦上執行

需要 [Node.js](https://nodejs.org) 24。下載這個 repo，在資料夾裡打開終端機，執行：

```sh
npm ci
npm run dev
```

打開 http://localhost:5283 ，會看到附範例的試玩版。

執行測試（瀏覽器測試還需要 Google Chrome）：

```sh
npm run typecheck
npm test
npx playwright install webkit
npm run test:e2e
```

### 自己架設

**不含通知**

1. 執行 `npm run build`。
2. 把 `dist` 裡的所有檔案上傳到任何支援 HTTPS 的靜態網站空間。

開始使用後請不要換網址。資料跟著網址走，換了就會從空白開始。這個版本只能從主畫面打開；想讓人在瀏覽器裡也能用，請改用 `npm run build:demo`，上傳 `dist-demo`。

**含通知，使用 Cloudflare**

需要 Cloudflare 帳號，請先看[目前的收費方式](https://developers.cloudflare.com/workers/platform/pricing/)。

1. 把 `wrangler.example.jsonc` 複製成 `wrangler.jsonc`。Git 會忽略這份檔案。
2. 執行 `npm run push:keys`，產生一組金鑰。
3. 在 `wrangler.jsonc` 填入 `name`、網站完整網址 `SITE`，以及公開金鑰 `VAPID_PUBLIC_KEY`。
4. 執行 `npx wrangler login`。
5. 執行 `npx wrangler secret put VAPID_PRIVATE_KEY`，貼上私密金鑰。如果詢問要不要建立 Worker，請同意。
6. 執行 `npm run build:push`，再執行 `npx wrangler deploy`。

私密金鑰不要放進任何檔案或 Git。之後如果換金鑰，每個人都要重新開啟通知。通知只支援 iPhone，而且要從主畫面的 App 開啟。

## 授權

[MIT](LICENSE)。第三方授權請看 [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)。
