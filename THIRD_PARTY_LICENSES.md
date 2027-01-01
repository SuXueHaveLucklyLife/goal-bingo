# Third-party licenses 第三方授權

Goal Bingo itself is under the [MIT License](LICENSE). Goal Bingo 本身採用 [MIT 授權](LICENSE)。

## Included in the app 包含在 App 裡

These are delivered to everyone who opens the app. Their full license texts are in [public/licenses.txt](public/licenses.txt), which is also served with the app.
這些會隨著 App 一起提供。授權全文在 [public/licenses.txt](public/licenses.txt)，也會跟著網站一起發布。

| Name | Used for 用途 | License |
|---|---|---|
| [Preact](https://preactjs.com) 11.3.0 | User interface 畫面 | MIT |
| [Manrope](https://github.com/googlefonts/manrope) | Numerals 數字 | SIL Open Font License 1.1 |

`src/assets/numbers.woff2` is a modified Manrope: it keeps only the characters the app needs, and its vertical metrics are adjusted. It stays under the SIL Open Font License.
`src/assets/numbers.woff2` 是改過的 Manrope：只留下用得到的字，並調整上下邊界，仍然採用 SIL Open Font License。

All other text uses fonts already on the device. The icon, gift box and backgrounds were made for this project.
其他文字使用裝置內建的字型。圖示、禮物盒和背景都是為這個作品製作的。

## Development tools 開發工具

Used to build and test. They aren't part of the published app.
只用來建置和測試，不會出現在發布的 App 裡。

| Name | Version | License |
|---|---|---|
| [@playwright/test](https://playwright.dev) | 1.66.1 | Apache-2.0 |
| [@types/node](https://github.com/DefinitelyTyped/DefinitelyTyped) | 26.6.12 | MIT |
| [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB) | 6.2.9 | Apache-2.0 |
| [sharp](https://sharp.pixelplumbing.com) | 0.35.6 | Apache-2.0 |
| [typescript](https://www.typescriptlang.org) | 7.1.2 | Apache-2.0 |
| [vite](https://vite.dev) | 8.4.6 | MIT |
| [vitest](https://vitest.dev) | 5.1.2 | MIT |
| [wrangler](https://github.com/cloudflare/workers-sdk) | 4.177.0 | MIT OR Apache-2.0 |

These tools install packages of their own, mostly under MIT, Apache-2.0, BSD or ISC. Two are under other terms: Lightning CSS (MPL-2.0) and libvips, used by sharp (LGPL-3.0-or-later). None of them are copied into this repository. Exact versions are in `package-lock.json`.
這些工具會再安裝其他套件，多數是 MIT、Apache-2.0、BSD 或 ISC 授權。Lightning CSS 是 MPL-2.0，sharp 用到的 libvips 是 LGPL-3.0-or-later。它們都沒有放進這個 repo，確切版本記在 `package-lock.json`。
