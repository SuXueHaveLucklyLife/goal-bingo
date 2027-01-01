import { useState } from 'preact/hooks';
import { t } from '../i18n';
import { Phrase } from './phrase';
import { filledCount, rewardSlots, wonRewards } from '../domain/rewards';
import type { AppState, Reward } from '../domain/types';
import { StoredPicture, Title } from './common';

interface SlotProps {
  no: number;
  slot: Reward & { locked: boolean };
  onText: (text: string) => boolean;
  onPicture: (file: File | null) => void;
}

function Slot({ no, slot, onText, onPicture }: SlotProps) {
  const [text, setText] = useState(slot.text);
  // 存好的內容真的變了才更新輸入框；不能等畫面出現後再設定，會蓋掉剛打的字
  const [stored, setStored] = useState(slot.text);
  if (stored !== slot.text) {
    setStored(slot.text);
    setText(slot.text);
  }
  return (
    <div class="slot">
      <span class="num">{no}</span>
      <div class="grow stack">
        <input class="field" aria-label={t.rewards.no(no)} value={text} disabled={slot.locked} placeholder={t.rewards.placeholder}
          onInput={(e) => setText(e.currentTarget.value)}
          onChange={(e) => { const typed = e.currentTarget.value; if (typed !== slot.text && !onText(typed)) setText(slot.text); }} />
        <div class="row tools">
          {slot.imageId && <StoredPicture id={slot.imageId} alt={t.rewards.picture(no)} class="thumb" />}
          {slot.locked ? (
            <span class="small">{t.rewards.locked}</span>
          ) : (
            <>
              <label class="ghost file">
                {slot.imageId ? t.rewards.changePicture : t.rewards.addPicture}
                <input type="file" accept="image/*" aria-label={t.rewards.pictureFile(no)} onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  if (file) onPicture(file);
                }} />
              </label>
              {slot.imageId && <button type="button" class="ghost" onClick={() => onPicture(null)}>{t.rewards.remove}</button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface Props {
  state: AppState;
  onText: (i: number, text: string) => boolean;
  onPicture: (i: number, file: File | null) => void;
  onDeal: () => void;
  onUse: (line: number) => void;
}

export function RewardsPage({ state, onText, onPicture, onDeal, onUse }: Props) {
  const won = wonRewards(state);
  const missing = state.rewards.length - filledCount(state.rewards);
  const free = 10 - state.wins.length;
  return (
    <>
      <Title text={t.rewards.title} />
      <section class="lens card" aria-label={t.rewards.won}>
        <h2>{t.rewards.won}</h2>
        {won.length === 0 && <p class="small">{t.rewards.none}</p>}
        {won.map((w) => (
          <div class="row won" key={w.line}>
            {w.imageId && <StoredPicture id={w.imageId} alt="" class="thumb" />}
            <div class="grow">{w.text}<div class="small">{w.lineName}</div></div>
            <button type="button" class="ghost" disabled={w.status === 'used'} onClick={() => onUse(w.line)}>{w.status === 'used' ? t.rewards.used : t.rewards.use}</button>
          </div>
        ))}
      </section>
      <section class="lens card" aria-label={t.rewards.contents}>
        <h2>{t.rewards.write}</h2>
        <p class="small"><Phrase text={t.rewards.help} /></p>
        {rewardSlots(state).map((slot, i) => (
          <Slot key={i} no={i + 1} slot={slot} onText={(t) => onText(i, t)} onPicture={(f) => onPicture(i, f)} />
        ))}
        <button type="button" class="cta" disabled={missing > 0 || free === 0} onClick={onDeal}>
          {missing > 0 ? t.rewards.missing(missing) : free === 0 ? t.rewards.allOpen : state.assignment ? t.rewards.again : t.rewards.deal}
        </button>
        {state.assignment && free > 0 && <p class="small">{t.rewards.hidden}</p>}
      </section>
    </>
  );
}
