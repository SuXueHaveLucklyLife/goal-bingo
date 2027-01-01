import { t } from '../i18n';
import { daysBetween } from './dates';

type Unit = 'day' | 'week' | 'month';

/** 名稱裡的「每週 3 次」「3 times a week」這類說法。3 不是總次數，總次數要由使用者確認。 */
export interface Frequency {
  unit: Unit;
  /** 每幾天／幾週／幾個月 */
  every: number;
  /** 每個週期做幾次 */
  per: number;
  /** 原文已經寫明的總數，例如「每天早睡，共 200 天」 */
  total: number | null;
  /** 用來判斷使用者確認過的是不是同一個說法 */
  key: string;
}

/** 後面接這些字的數字會當成「要做幾次」。公里、萬元、km、hours 這類不算，避免猜錯。 */
const COUNTERS_ZH = '次本道場篇間件天張位部堂趟回集首幅杯';
const COUNTERS_EN = 'times?|x|days?|books?|sessions?|workouts?|classes|class|lessons?|courses?|articles?|essays?|recipes?|dishes|dish|meals?|movies?|films?|shows?|concerts?|talks?|trips?|hikes?|runs?|walks?|rides?|swims?|photos?|pictures?|songs?|letters?|posts?|drawings?|paintings?|visits?|calls?|places|place|people|entries|entry';
const COUNTER = `(?:[${COUNTERS_ZH}]|(?:${COUNTERS_EN})\\b)`;

const CN = '一二三四五六七八九十';
const EN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const NUM_ZH = `\\d+|[兩${CN}]`;
const NUM_EN = `\\d+|${EN.join('|')}`;
const toNumber = (s: string) => {
  const word = EN.indexOf(s.toLowerCase());
  return s === '兩' ? 2 : CN.includes(s) ? CN.indexOf(s) + 1 : word >= 0 ? word + 1 : Number(s);
};

/** 名稱裡寫的總次數，沒寫就是 1 */
export const countIn = (name: string) => {
  const m = new RegExp(`(\\d+)\\s*${COUNTER}`, 'i').exec(name);
  return m ? Number(m[1]) : 1;
};

const EVERY_ZH = new RegExp(`每\\s*(?:隔\\s*)?(${NUM_ZH})?\\s*個?\\s*(天|日|晚|早|週|周|星期|禮拜|月|季)|天天|週週|周周|月月`);
const PER_ZH = new RegExp(`(${NUM_ZH})\\s*([${COUNTERS_ZH}])`);
const TOTAL_ZH = new RegExp(`(?:總共|合計|共)\\s*(\\d+)\\s*[${COUNTERS_ZH}]`);

const UNIT_EN = '(days?|nights?|mornings?|evenings?|weeks?|months?|quarters?)';
const EVERY_EN = new RegExp(`\\b(?:every|each|per)\\s+(?:(other|${NUM_EN})\\s+)?${UNIT_EN}\\b|\\b(daily|weekly|monthly|quarterly)\\b`, 'i');
// 「a week」只有前面寫了次數才算，避免把「Take a week off」當成每週
const A_WEEK = new RegExp(`\\b(once|twice|(?:${NUM_EN})\\s*${COUNTER})\\s+an?\\s+${UNIT_EN}\\b`, 'i');
const PER_EN = new RegExp(`\\b(${NUM_EN})\\s*(${COUNTERS_EN})\\b`, 'i');
const TOTAL_EN = new RegExp(`\\b(?:total(?:\\s+of)?|altogether)\\s*:?\\s*(\\d+)(?:\\s*(?:${COUNTERS_EN})\\b)?|\\b(\\d+)\\s*(?:(?:${COUNTERS_EN})\\s+)?(?:in\\s+total|total|altogether)\\b`, 'i');

const make = (unit: Unit, every: number, per: number, total: number | null): Frequency | null =>
  every < 1 ? null : { unit, every, per, total, key: [unit, every, per, total].join() };
const without = (s: string, m: RegExpExecArray | null) => (m ? s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length) : s);

function chinese(name: string): Frequency | null {
  const m = EVERY_ZH.exec(name);
  if (!m) return null;
  const word = m[2] ?? m[0][0]!;
  const unit: Unit = '天日晚早'.includes(word) ? 'day' : '月季'.includes(word) ? 'month' : 'week';
  const rest = without(name, m);
  const totalMatch = TOTAL_ZH.exec(rest);
  const perMatch = PER_ZH.exec(without(rest, totalMatch));
  let per = perMatch ? toNumber(perMatch[1]!) : 1;
  let total = totalMatch ? Number(totalMatch[1]) : null;
  // 「每天早睡 200 天」的 200 天是總數，不是一天做 200 次
  if (unit === 'day' && perMatch?.[2] === '天') {
    total ??= per;
    per = 1;
  }
  return make(unit, (m[1] ? toNumber(m[1]) : 1) * (word === '季' ? 3 : 1), per, total);
}

function english(name: string): Frequency | null {
  const totalMatch = TOTAL_EN.exec(name);
  const text = without(name, totalMatch);
  let total = totalMatch ? Number(totalMatch[1] ?? totalMatch[2]) : null;
  const a = A_WEEK.exec(text);
  const m = a ?? EVERY_EN.exec(text);
  if (!m) return null;
  const word = (a ? a[2]! : m[2] ?? m[3]!).toLowerCase();
  const unit: Unit = /^(day|night|morning|evening|daily)/.test(word) ? 'day' : word.startsWith('week') ? 'week' : 'month';
  const step = a || !m[1] ? 1 : /other/i.test(m[1]) ? 2 : toNumber(m[1]);
  const rest = a ? a[1]! : without(text, m);
  const perMatch = PER_EN.exec(rest);
  let per = /\btwice\b/i.test(rest) ? 2 : perMatch ? toNumber(perMatch[1]!) : 1;
  if (unit === 'day' && /^days?$/i.test(perMatch?.[2] ?? '')) {
    total ??= per;
    per = 1;
  }
  return make(unit, step * (word.startsWith('quarter') ? 3 : 1), per, total);
}

export const parseFrequency = (name: string): Frequency | null => chinese(name) ?? english(name);

export const frequencyLabel = (f: Frequency): string => t.frequency.label(f.unit, f.every, f.per);

export interface Suggestion {
  total: number;
  explain: string;
}

/** 從開始那天算到期限（含頭尾）的建議總次數。只是建議，不會自動套用。 */
export function suggestTotal(f: Frequency, from: string, due: string): Suggestion | null {
  if (f.total) return { total: f.total, explain: t.frequency.given(f.total) };
  const days = daysBetween(from, due) + 1;
  if (!(days >= 1)) return null;
  const length = { day: 1, week: 7, month: 365.25 / 12 }[f.unit] * f.every;
  const periods = Math.max(1, Math.round(days / length));
  return { total: periods * f.per, explain: t.frequency.explain(due, periods, f.unit, f.every, f.per) };
}
