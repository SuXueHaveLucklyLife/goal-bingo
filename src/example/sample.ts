import { emptyDoc, type Doc } from '../data/doc';
import { ALL, lang, type Lang } from '../i18n';
import { addOne, createState, extendGoal, markDone } from '../domain/goals';
import { dealRewards } from '../domain/rewards';

/** 範例假裝今天是 5/20，才有逾期和快到期的目標可以看 */
export const sampleToday = (year: number) => `${year}-05-20`;

// 中文名稱、英文名稱、次數、期限、已完成次數、分類
const GOALS: [string, string, number, string, number, string | null][] = [
  ['讀 3 本書', 'Read 3 books', 3, '12-31', 3, 'learn'], ['健康檢查', 'Get a checkup', 1, '04-30', 1, 'health'], ['學 2 道菜', 'Learn 2 recipes', 2, '06-30', 2, 'home'], ['路跑一次', 'Run a 10K', 1, '11-30', 0, 'health'],
  ['整理相簿', 'Sort old photos', 1, '05-31', 0, 'home'], ['寫 5 篇日記', 'Write 5 essays', 5, '03-31', 5, 'fun'], ['聽 3 場講座', 'Attend 3 talks', 3, '05-10', 1, 'learn'], ['種一盆花', 'Grow a plant', 1, '05-31', 1, 'home'],
  ['早睡 200 天', 'Sleep early 200 days', 200, '08-31', 80, 'health'], ['寫信給自己', 'Write to future me', 1, '05-15', 0, null], ['看 4 部電影', 'Watch 4 movies', 4, '09-30', 4, 'fun'], ['約老朋友', 'Meet an old friend', 1, '07-31', 1, 'people'],
  ['拍 24 張照片', 'Take 24 photos', 24, '02-28', 24, 'fun'], ['捐一次物資', 'Donate old clothes', 1, '06-30', 1, 'people'], ['更新作品集', 'Update portfolio', 1, '10-31', 1, 'work'], ['運動 100 次', 'Exercise 100 times', 100, '12-31', 99, 'health'],
];
const REWARDS: Record<Lang, string[]> = {
  zh: ['喝一杯手沖咖啡', '看一場電影', '吃一頓好的', '買一本書', '睡到自然醒', '一日小旅行', '買一束花', '按摩一次', '換一組新床單', '什麼都不做的一天'],
  en: ['A fancy coffee', 'A night at the movies', 'A really good dinner', 'A new book', 'Sleep in', 'A day trip', 'Fresh flowers', 'A massage', 'New bed sheets', 'A day of doing nothing'],
};
const MOTTO: Record<Lang, string> = { zh: '慢慢來，\n也會走到。', en: 'Slow is fine.\nKeep going.' };
const names = (l: Lang) => GOALS.map((g) => g[l === 'zh' ? 0 : 1]);

export function sampleDoc(year: number): Doc {
  const on = (day: string) => `${year}-${day}`;
  let state = createState(GOALS.map(([, , target, due, , category], i) => ({ name: names(lang)[i]!, target, due: on(due), category })), on('01-01'));
  GOALS.forEach(([, , target, , count], cell) => {
    if (count === target) state = markDone(state, cell, on('02-01'), true);
    else for (let i = 0; i < count; i++) state = addOne(state, cell, on('02-01'));
  });
  state = extendGoal(state, 8, on('10-31'), on('05-01'));
  state = { ...state, rewards: REWARDS[lang].map((text) => ({ text, imageId: null })) };
  return {
    ...emptyDoc(),
    year,
    motto: MOTTO[lang],
    state: dealRewards(state, sampleToday(year)),
    createdOn: on('01-01'),
    lastBackupOn: sampleToday(year),
    simToday: sampleToday(year),
  };
}

/** 切換語言時，沒有改過的範例文字跟著換。使用者改過的不動。 */
export function translateSample(doc: Doc): Doc {
  const swap = (list: (l: Lang) => string[]) => (text: string) => {
    for (const l of Object.keys(ALL) as Lang[]) {
      const i = list(l).indexOf(text);
      if (i >= 0) return list(lang)[i]!;
    }
    return text;
  };
  const goal = swap(names), reward = swap((l) => REWARDS[l]), motto = swap((l) => [MOTTO[l]]);
  return {
    ...doc,
    motto: motto(doc.motto),
    state: doc.state && { ...doc.state, goals: doc.state.goals.map((g) => ({ ...g, name: goal(g.name) })), rewards: doc.state.rewards.map((r) => ({ ...r, text: reward(r.text) })) },
  };
}
