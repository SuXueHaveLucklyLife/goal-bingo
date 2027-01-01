import { chooseLang, lang, savedChoice, t, type LangChoice } from '../i18n';

/** 一鍵切換，按鈕上寫的是另一種語言 */
export const LangToggle = () => (
  <button type="button" class="ghost lang-toggle" lang={lang === 'zh' ? 'en' : 'zh-Hant'} onClick={() => chooseLang(lang === 'zh' ? 'en' : 'zh')}>{lang === 'zh' ? 'English' : '繁體中文'}</button>
);

export const LangPicker = () => (
  <section class="lens card" aria-label={t.settings.language}>
    <h2>{t.settings.language}</h2>
    <div class="field pick plain">
      <select aria-label={t.settings.language} value={savedChoice()} onChange={(e) => chooseLang(e.currentTarget.value as LangChoice)}>
        <option value="auto">{t.settings.auto}</option>
        <option value="zh">繁體中文</option>
        <option value="en">English</option>
      </select>
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5" /></svg>
    </div>
  </section>
);
