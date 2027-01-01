import type { Lang } from '../src/i18n/lang';

/** 通知上的文字。後端不知道目標名稱，所以只說有幾個。 */
const n = (c: number) => `${c} ${c === 1 ? 'goal' : 'goals'}`;

export const TEXT: Record<Lang, { late: (c: number) => string; over: (c: number) => string; day: (c: number) => string; week: (c: number) => string; test: string }> = {
  zh: {
    late: (c) => `有 ${c} 個目標逾期了，要延期還是換一個？`,
    over: (c) => `有 ${c} 個目標到期了，打開看看結果。`,
    day: (c) => `有 ${c} 個目標明天到期。`,
    week: (c) => `有 ${c} 個目標 7 天後到期。`,
    test: '這是測試通知。點一下，會打開最近到期的目標。',
  },
  en: {
    late: (c) => `${n(c)} overdue. Extend or replace ${c === 1 ? 'it' : 'them'}?`,
    over: (c) => `${n(c)} reached the due date. See how you did.`,
    day: (c) => `${n(c)} due tomorrow.`,
    week: (c) => `${n(c)} due in 7 days.`,
    test: 'This is a test reminder. Tap to open the goal that’s due next.',
  },
};
