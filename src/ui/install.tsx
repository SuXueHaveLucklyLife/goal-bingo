import { t } from '../i18n';
import { Backdrop } from './backdrop';
import { LangToggle } from './lang';

const ShareIcon = () => (
  <svg class="share-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 15V3m0 0L8 7m4-4l4 4M7 10.5H5.5v10h13v-10H17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

export const onPhone = () => /iPhone|iPad/.test(navigator.userAgent);

/** 加到主畫面的步驟。步驟依 iOS 27 的 Safari 寫成 */
export const InstallSteps = () => (
  <ol class="lens card">
    <li><span>{t.install.share1}<ShareIcon />{t.install.share2}</span></li>
    <li><span>{t.install.add}</span></li>
    <li><span>{t.install.webApp}</span></li>
    <li><span>{t.install.open}</span></li>
    {__PUSH__ && <li><span>{t.install.push}</span></li>}
  </ol>
);

/** 還沒從主畫面打開時只顯示這一頁。Safari 和主畫面版的資料是分開的，所以不讓人在這裡輸入。 */
export function InstallGuide() {
  return (
    <div class="app">
      <Backdrop />
      <div class="shell">
        <main class="install">
          <LangToggle />
          <img src="./icons/192.png" alt="" width="88" height="88" />
          <h1>{t.install.title}</h1>
          <p>{t.install.help}</p>
          {onPhone() ? <InstallSteps /> : <p class="lens card">{t.install.notPhone}</p>}
          {onPhone() && <p class="small">{t.install.inApp}</p>}
        </main>
      </div>
    </div>
  );
}
