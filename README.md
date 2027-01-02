# Goal Bingo

**English** | [繁體中文](README.zh-TW.md)

Goal Bingo puts your 16 goals for the year on a 4 × 4 bingo board. You also write 10 rewards, and the app hides them. Complete a line and one of them is revealed.

I wanted to turn a year of goals into a game: every completed line earns me a reward. The rewards are hidden because not knowing what's next makes me want to finish one more square.

**[Try it online](https://suxuehavelucklylife.github.io/goal-bingo/)**. Look around the sample board or make your own. No sign-up.

<p align="center">
  <img src="docs/screenshots/en-board.jpg" width="300" alt="A 4 by 4 board of goals in dark rose glass, with four completed lines lit up">
  &nbsp;&nbsp;
  <img src="docs/screenshots/en-reveal.gif" width="300" alt="Marking a goal as done completes a row, and a gift box opens to reveal a reward">
</p>

<p align="center"><sub>All screenshots use sample data.</sub></p>

## What it does

- **Paste all your goals at once.** Write `Run 100 times, 12/31` and it fills in the name, the count and the due date. It shows how it read each date, so you can check.
- **Count progress or just mark it done.** If you write `3 times a week`, it suggests a total for the year and lets you decide.
- **Hide your own rewards.** Each of the 10 lines has one, with a picture if you like.
- **See what's due.** Filter by month or category. Overdue goals ask whether you want to extend, replace or close them.
- **Start a new year.** Export a backup first, then clear the board and begin again.
- **Make it yours.** Pick the year, a quote for the top of the board, your categories and one of five color themes.
- **English and Traditional Chinese.** It follows your phone's language, and you can switch in Settings.
- **Works offline** once it's installed.

<p align="center">
  <img src="docs/screenshots/en-reveal.jpg" width="230" alt="An open gift box with the reward “A day of doing nothing”">
  <img src="docs/screenshots/en-pink.jpg" width="230" alt="The same board in the light Pink cream theme">
  <img src="docs/screenshots/en-check.jpg" width="230" alt="Checking pasted goals: “12/31” was read as Dec 31">
</p>
<p align="center"><sub>A line reveals its reward · The Pink cream theme · Checking the dates after pasting</sub></p>

## Design decisions

- **Completed goals are locked for good.** The app asks once before you finish a goal, and then it can't be undone. That keeps “done” meaningful and makes the moment feel like one.
- **Rewards stay secret until you complete a line.** No screen shows which line holds which reward, and the backup file is encoded so you won't spot them by accident. The surprise is the point.
- **Extensions leave a record.** Plans change, so extending is fine. The record stays so you can see how the year really went. Before you log any progress, you can edit everything freely.
- **Your data lives only on your device.** Goals can be personal, so there's no account and nothing to sign up for. The trade-off is that backups are up to you.

## Install it on an iPhone

Use the [online version](https://suxuehavelucklylife.github.io/goal-bingo/) or [host your own](#host-your-own). The online version doesn't include push reminders.

1. Open the address in Safari.
2. Open the share menu and tap **Add to Home Screen**.
3. Turn on **Open as Web App**, then tap **Add**.
4. Open Goal Bingo from your Home Screen and create your board there.

Install it **before** you write your goals. The Home Screen app and Safari keep separate data.

## Privacy

- Goals, progress, rewards and pictures are stored in your browser on your device. The app has no accounts, ads or analytics.
- If you delete the app, clear the site's data or lose the phone, the data is gone. Export a backup now and then from Settings.
- The backup file is encoded, **not encrypted**. Anyone who has the file could decode it, so keep it somewhere private.
- Whoever hosts the site can see ordinary web traffic, such as IP addresses, as with any website.
- **Push reminders are optional and off by default.** They only exist if the person hosting the app sets up the reminder server. If you turn them on, that server stores your goals' due dates, random IDs, your reminder settings, time zone and language, and the push address Apple gives your phone. Goal names, progress and rewards are never sent.

## How it was made

I came up with the idea, set the requirements, made the product design decisions and tested it on an iPhone. The code was written with Claude Code, Anthropic's AI coding tool.

This public version grew out of one I made for myself. It adds two languages, a choice of year, new-year reset and the online demo. I tested the online demo on an iPhone 11 Pro with iOS 27.2.1, both in Safari and from the Home Screen, including offline use and restoring a backup. Every update also has to pass automated tests in Chrome and in WebKit, the engine Safari uses, before it's published. The demo doesn't include push reminders, so that iPhone test didn't cover them.

## For developers

### How it's built

| Part | Made with |
|---|---|
| App | TypeScript, Preact, Vite |
| Storage | IndexedDB on the device |
| Offline use | A service worker, limited to the app's own folder |
| Glass effect | WebGL 2, with a plain CSS fallback |
| Reminders (optional) | Cloudflare Workers and Durable Objects, standard Web Push |
| Tests | Vitest for the rules, Playwright for Chrome and WebKit |

```
src/domain/    Rules for goals, lines and rewards. No screen or storage code
src/data/      Saving, backups and pictures
src/i18n/      All text in English and Chinese
src/ui/        Screens and styles
src/example/   Sample data, only in the demo
worker/        Optional reminder server
tests/, e2e/   Rule tests and browser tests
```

### Run it locally

You need [Node.js](https://nodejs.org) 24. Download this repository, open a terminal in its folder, then:

```sh
npm ci
npm run dev
```

Open http://localhost:5283. This is the demo version, with the sample board.

To run the tests (the browser tests also need Google Chrome):

```sh
npm run typecheck
npm test
npx playwright install webkit
npm run test:e2e
```

### Host your own

**Without reminders**

1. Run `npm run build`.
2. Upload everything in `dist` to any static host that uses HTTPS.

Keep the address once people use it. Saved data belongs to the address, so a new one starts empty. This version only opens from the Home Screen. To allow use in a browser too, run `npm run build:demo` and upload `dist-demo`.

**With reminders, on Cloudflare**

You need a Cloudflare account. Check [Cloudflare's current pricing](https://developers.cloudflare.com/workers/platform/pricing/) first.

1. Copy `wrangler.example.jsonc` to `wrangler.jsonc`. Git ignores the copy.
2. Run `npm run push:keys` to make a pair of keys.
3. In `wrangler.jsonc`, set `name`, your site's full address as `SITE`, and the public key as `VAPID_PUBLIC_KEY`.
4. Run `npx wrangler login`.
5. Run `npx wrangler secret put VAPID_PRIVATE_KEY` and paste the private key. If it offers to create the Worker, accept.
6. Run `npm run build:push`, then `npx wrangler deploy`.

Never put the private key in a file or in Git. If you change the keys later, everyone has to turn reminders on again. Reminders only work on iPhone, from the Home Screen app.

## License

[MIT](LICENSE). Third-party work is listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
