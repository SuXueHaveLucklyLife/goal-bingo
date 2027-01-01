import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { pickDatabase } from './data/db';
import { onLang, startLang } from './i18n';
import { isInstalled } from './pwa';
import { App } from './ui/app';
import { InstallGuide } from './ui/install';
import { Landing } from './ui/landing';
import { applyPalette, savedPalette } from './ui/theme';
import './ui/styles.css';

type Mode = 'start' | 'example' | 'mine';
const USED = 'goal-bingo:used';

/** 試玩版用網址的 # 決定看哪一邊。從主畫面打開、而且已經有自己的賓果板，就直接進去。 */
function pickMode(): Mode {
  if (!__DEMO__) return 'mine';
  if (location.hash === '#example') return 'example';
  let used = false;
  try {
    if (location.hash === '#mine') localStorage.setItem(USED, '1');
    used = localStorage.getItem(USED) === '1';
  } catch { /* 存不了就每次從開始頁進去 */ }
  return location.hash === '#mine' || (!location.hash && used && isInstalled()) ? 'mine' : 'start';
}

const mode = pickMode();
pickDatabase(mode === 'example' ? 'example' : 'mine');
// 換一邊就整頁重新載入，兩份資料不會在途中混在一起
if (__DEMO__) addEventListener('hashchange', () => location.reload());

function Root() {
  const [, redraw] = useState(0);
  useEffect(() => onLang(() => redraw((n) => n + 1)), []);
  if (!__DEMO__ && !isInstalled()) return <InstallGuide />;
  return mode === 'start' ? <Landing /> : <App example={mode === 'example'} />;
}

startLang();
applyPalette(savedPalette());
render(<Root />, document.getElementById('app')!);
