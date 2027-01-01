import { useEffect, useState } from 'preact/hooks';
import { loadDoc } from '../data/db';
import { t } from '../i18n';
import { isInstalled } from '../pwa';
import { Backdrop } from './backdrop';
import { InstallSteps, onPhone } from './install';
import { LangToggle } from './lang';
import { Phrase } from './phrase';

/** 試玩版的開始頁。範例和自己的賓果板存在不同的資料庫。 */
export function Landing() {
  const [started, setStarted] = useState(false);
  useEffect(() => void loadDoc().then((d) => setStarted(Boolean(d?.state || d?.drafts))).catch(() => {}), []);
  const suggestInstall = onPhone() && !isInstalled();
  return (
    <div class="app">
      <Backdrop />
      <div class="shell">
        <main class="install landing">
          <LangToggle />
          <img src="./icons/192.png" alt="" width="88" height="88" />
          <h1>Goal Bingo</h1>
          <p><Phrase text={t.demo.tagline} /></p>
          <section class="lens card">
            <a class="cta" href="#example">{t.demo.example}</a>
            <p class="small">{t.demo.exampleHelp}</p>
            <a class="ghost" href="#mine">{started ? t.demo.mineAgain : t.demo.mine}</a>
            <p class="small">{t.demo.mineHelp}</p>
          </section>
          <section class="lens card">
            <h2>{t.demo.privacy}</h2>
            <p class="small">{t.demo.privacyHelp}</p>
          </section>
          {suggestInstall && (
            <>
              <section class="lens card">
                <h2>{t.demo.longTerm}</h2>
                <p class="small">{t.demo.longTermHelp}</p>
              </section>
              <InstallSteps />
            </>
          )}
        </main>
      </div>
    </div>
  );
}
