import { createContext } from 'preact';
import { useContext, useState } from 'preact/hooks';
import { type Category } from '../domain/categories';

import { t } from '../i18n';

/** 使用者的分類清單，各個畫面都用得到 */
export const Categories = createContext<Category[]>([]);

export const Dot = ({ category }: { category: Category | null }) => <i class={'dot ' + (category ? `d${category.color}` : 'none')} aria-hidden="true" />;

export function CategoryTag({ id }: { id: string | null }) {
  const category = useContext(Categories).find((c) => c.id === id) ?? null;
  return <span class="tag"><Dot category={category} />{category?.name ?? t.unsorted}</span>;
}

export function CategoryField({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const list = useContext(Categories);
  return (
    <label class="stack">
      {t.category.label}
      <div class="field pick">
        <Dot category={list.find((c) => c.id === value) ?? null} />
        <select aria-label={t.category.label} value={value ?? ''} onChange={(e) => onChange(e.currentTarget.value || null)}>
          <option value="">{t.unsorted}</option>
          {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5" /></svg>
      </div>
    </label>
  );
}

function Row({ category, first, last, onRename, onMove }: { category: Category; first: boolean; last: boolean; onRename: (name: string) => boolean; onMove: (by: 1 | -1) => void }) {
  const [text, setText] = useState(category.name);
  return (
    <div class="row">
      <Dot category={category} />
      <input class="field grow" aria-label={t.category.nameOf(category.name)} value={text} maxLength={12} onInput={(e) => setText(e.currentTarget.value)}
        onChange={(e) => { const name = e.currentTarget.value.trim(); setText(name !== category.name && !onRename(name) ? category.name : name); }} />
      <button type="button" class="ghost arrow" aria-label={t.category.up(category.name)} disabled={first} onClick={() => onMove(-1)}>↑</button>
      <button type="button" class="ghost arrow" aria-label={t.category.down(category.name)} disabled={last} onClick={() => onMove(1)}>↓</button>
    </div>
  );
}

export function CategoryEditor(p: { onAdd: (name: string) => boolean; onRename: (id: string, name: string) => boolean; onMove: (id: string, by: 1 | -1) => void }) {
  const list = useContext(Categories);
  const [name, setName] = useState('');
  return (
    <section class="lens card" aria-label={t.category.label}>
      <h2>{t.category.label}</h2>
      <p class="small">{t.category.help}</p>
      {list.map((c, i) => (
        <Row key={c.id + c.name} category={c} first={i === 0} last={i === list.length - 1} onRename={(n) => p.onRename(c.id, n)} onMove={(by) => p.onMove(c.id, by)} />
      ))}
      <form class="row" onSubmit={(e) => { e.preventDefault(); if (p.onAdd(name)) setName(''); }}>
        <input class="field grow" aria-label={t.category.newName} placeholder={t.category.placeholder} value={name} maxLength={12} onInput={(e) => setName(e.currentTarget.value)} />
        <button type="submit" class="ghost" disabled={!name.trim()}>{t.category.add}</button>
      </form>
    </section>
  );
}
