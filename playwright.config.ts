import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 6,
  timeout: 60_000, // 這台電腦的 WebKit 沒有顯示卡加速，畫玻璃較慢
  expect: { timeout: 5_000 },
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  // 操作測試用「減少動態效果」，較快也較穩定；動態效果在 looks.spec.ts 另外測
  use: { contextOptions: { reducedMotion: 'reduce' }, baseURL: 'http://localhost:5284', timezoneId: 'America/Los_Angeles', locale: 'zh-TW', screenshot: 'only-on-failure' },
  projects: [
    { name: 'iphone-webkit', use: { ...devices['iPhone 13'] } },
    { name: 'chrome', use: { channel: 'chrome', viewport: { width: 390, height: 760 } } },
  ],
  // 用試玩版的範例測操作。埠號和 npm run dev 不同，開發時也能測
  webServer: { command: (process.env.BUILT ? '' : 'node scripts/build.mjs tests && ') + 'npx vite preview --outDir node_modules/.builds/demo --port 5284 --strictPort', url: 'http://localhost:5284', reuseExistingServer: false },
});
