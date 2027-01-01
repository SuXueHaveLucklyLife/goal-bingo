import { t } from '../i18n';

interface Props { label: string; value: string; min: string; max: string; onChange: (date: string) => void }

/**
 * 日期框。看得到的框是一般元素，真正的日期欄位透明地鋪滿在上面：
 * iPhone 的日期欄位有自己的最小寬度和高度，空白時也不顯示提示，直接用會超出卡片。
 */
export const DateField = ({ label, value, min, max, onChange }: Props) => (
  <label class="stack">
    {label}
    <div class="field date">
      <span class={value ? 'num' : 'empty'} aria-hidden="true">{value ? t.clearYear(value) : t.form.pick}</span>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 5.5h13v11h-13zM3.5 9h13M7 3.2v3.6M13 3.2v3.6" /></svg>
      <input type="date" aria-label={label} min={min} max={max} value={value} onInput={(e) => onChange(e.currentTarget.value)} />
    </div>
  </label>
);
