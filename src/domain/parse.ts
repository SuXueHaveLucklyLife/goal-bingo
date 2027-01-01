import { t } from '../i18n';
import { fitsCategory, isUnsortedName } from './categories';
import { isInYear, makeDate, yearEnd } from './dates';
import { countIn, parseFrequency } from './frequency';
import { MAX_TARGET } from './goals';

export interface ParsedLine {
  /** 「學習｜讀 12 本書」前面的分類名稱，沒寫就沒有 */
  category?: string;
  name: string;
  /** null：寫的是「每週 3 次」這類頻率，總次數要由使用者決定 */
  target: number | null;
  due: string;
  /** 日期的原文，例如 5/6，用來告訴使用者讀成了哪一天 */
  dateText?: string;
  /** 月和日都不超過 12，有可能被看成另一天 */
  monthFirst?: boolean;
  /** 使用者貼上的原文 */
  source: string;
  /** 需要使用者補上或確認的地方 */
  problems: string[];
}

const toHalfWidth = (s: string) =>
  s.replace(/[０-９／]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

const LEAD = '(?:(?:期限|截止日?|到期日?|\\b(?:due(?:\\s+(?:by|on|date))?|deadline|by|before|until)\\b)\\s*[:：]?\\s*)?';
const TAIL = '\\s*(?:以前|之前|前|截止|到期)?';
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?\\b';
const YEAR = '(?:\\s*,?\\s*(\\d{4})\\b)?';
const monthNo = (s: string) => 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(s.slice(0, 3).toLowerCase()) / 3 + 1;

interface Found { index: number; length: number; text: string; year?: string; month: number; day: number; monthFirst?: boolean }

/** 數字日期一律先當成「月/日」；月份超過 12 時只可能是「日/月」，就對調。 */
function numeric(year: string | undefined, a: number, b: number): Pick<Found, 'year' | 'month' | 'day' | 'monthFirst'> {
  return a > 12 && b <= 12 ? { year, month: b, day: a } : { year, month: a, day: b, monthFirst: a <= 12 && b <= 12 && a !== b };
}

const PATTERNS: [RegExp, (m: RegExpMatchArray) => Pick<Found, 'year' | 'month' | 'day' | 'monthFirst'>][] = [
  // 12/31/2027
  [new RegExp(`${LEAD}(?<![\\d/.-])((\\d{1,2})/(\\d{1,2})/(\\d{4}))(?![\\d/])${TAIL}`, 'gi'), (m) => numeric(m[4], Number(m[2]), Number(m[3]))],
  // 12/31、2027/12/31、12月31日
  [new RegExp(`${LEAD}(?<![\\d/.-])((?:(\\d{4})\\s*[/.\\-年]\\s*)?(\\d{1,2})\\s*[/\\-月]\\s*(\\d{1,2})(?![\\d/])\\s*[日號]?)${TAIL}`, 'gi'), (m) =>
    m[2] || m[1]!.includes('月') ? { year: m[2], month: Number(m[3]), day: Number(m[4]) } : numeric(undefined, Number(m[3]), Number(m[4]))],
  // Dec 31, 2027
  [new RegExp(`${LEAD}\\b(${MONTH}\\s*${DAY}${YEAR})`, 'gi'), (m) => ({ year: m[4], month: monthNo(m[2]!), day: Number(m[3]) })],
  // 31 December 2027
  [new RegExp(`${LEAD}\\b(${DAY}\\s*(?:of\\s+)?${MONTH}${YEAR})`, 'gi'), (m) => ({ year: m[4], month: monthNo(m[3]!), day: Number(m[2]) })],
];
const YEAR_END = /(?:到|在)?年底(?:以前|之前|前)?|\b(?:(?:by|before|until)\s+)?(?:the\s+)?(?:end\s+of\s+(?:the\s+|this\s+)?year|year[\s-]?end|eoy)\b/i;
const EDGES = /^[\s,，、;；|｜。:：]+|[\s,，、;；|｜。:：]+$/g;

/** 名稱裡也可能有像日期的字（1/2 馬拉松），所以取最後一個 */
function lastDate(text: string): Found | null {
  let best: Found | null = null;
  for (const [re, read] of PATTERNS)
    for (const m of text.matchAll(re)) {
      const found = { index: m.index, length: m[0].length, text: m[1]!.trim(), ...read(m) };
      if (!best || found.index + found.length > best.index + best.length) best = found;
    }
  return best;
}

export function parseLine(source: string, year: number): ParsedLine {
  let text = toHalfWidth(source).replace(/^\s*(?:[-•*・]\s*|\d{1,2}[.、)）](?!\d)\s*)/, '');
  const problems: string[] = [];
  let due = '';
  let category: string | undefined;

  // 「｜」前面是分類。太長或其實是日期的、後面沒有名稱的，就當成名稱的一部分
  const head = /^\s*([^|｜]+?)\s*[|｜]\s*(?=\S)/.exec(text);
  const body = head && text.slice(head[0].length);
  const cut = (s: string, at: Found | null) => (at ? s.slice(0, at.index) + ' ' + s.slice(at.index + at.length) : s);
  if (head && (fitsCategory(head[1]!) || isUnsortedName(head[1]!)) && !lastDate(head[1]!) && cut(body!, lastDate(body!)).replace(EDGES, '')) {
    if (!isUnsortedName(head[1]!)) category = head[1];
    text = body!;
  }

  const date = lastDate(text);
  if (date) {
    const made = makeDate(Number(date.year ?? year), date.month, date.day);
    if (!made) problems.push(t.parse.noDate);
    else if (!isInYear(made, year)) problems.push(t.rule.badYear(year));
    else due = made;
    text = cut(text, date);
  } else if (YEAR_END.test(text)) {
    due = yearEnd(year);
    text = text.replace(YEAR_END, ' ');
  } else {
    problems.push(t.parse.needDue);
  }

  const name = text.replace(EDGES, '').replace(/\s+/g, ' ').replace(/\s+([,，])/g, '$1');
  if (!name) problems.push(t.rule.needName);
  const rest = { source, name, due, category, problems, dateText: date?.text, monthFirst: date?.monthFirst };

  if (parseFrequency(name)) {
    problems.push(t.parse.needTotal);
    return { ...rest, target: null };
  }
  const target = countIn(name);
  if (target < 1 || target > MAX_TARGET) problems.push(t.rule.badTarget(MAX_TARGET));
  return { ...rest, target };
}

/** 一行一個目標，空白行略過。 */
export const parseGoals = (text: string, year: number): ParsedLine[] =>
  text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => parseLine(line, year));
