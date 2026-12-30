import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cardClass, textSubtle } from '@/constants/theme';
import { moneyText } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
import type { PayTag, PayTagPerson } from '@/types/api';
import { anchorType } from './assignment-model';
import { fold, groups, isYearEndType, tagType } from './tag-builder-model';
import { TagTypeIcon } from './tag-builder-type-icon';

type Bundle = { name: string; ids: string[] };

// Only save reusable catalog references on this device, never employee data.
function readBundles(key: string): Bundle[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]');
    return value.filter((b: Bundle) => typeof b?.name === 'string' && Array.isArray(b.ids) &&
      b.ids.every(id => typeof id === 'string'));
  } catch {
    return [];
  }
}

function Bundles({ candidates, ids, setIds }: { candidates: PayTag[]; ids: string[]; setIds: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const userId = useAuthStore(s => s.user?.id);
  const storageKey = `pay-tag-bundles:${userId}`;
  const [bundles, setBundles] = useState(() => readBundles(storageKey));
  const [name, setName] = useState('');
  const [failed, setFailed] = useState(false);
  if (!userId) return null;
  function save(next: Bundle[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setBundles(next);
      setFailed(false);
      setName('');
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="space-y-2">
      {bundles.length > 0 && <div className="flex flex-wrap gap-2">
        {bundles.map(bundle => {
          const matching = candidates.filter(tag => bundle.ids.includes(tag.id)).map(tag => tag.id);
          return (
            <Button key={bundle.name} variant="outline" size="sm" disabled={!matching.length}
              onClick={() => setIds(matching)}>{bundle.name} · {matching.length}/{bundle.ids.length}</Button>
          );
        })}
      </div>}
      <details className="text-sm">
        <summary className="cursor-pointer text-[#4ade80]">{t('assignment.templates')}</summary>
        <p className={`my-2 text-xs ${textSubtle}`}>{t('assignment.templateHelp')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input maxLength={80} className="sm:w-64" placeholder={t('assignment.templateName')}
            value={name} onChange={e => setName(e.target.value)} />
          <Button variant="outline" disabled={!ids.length || !name.trim() || bundles.some(b => fold(b.name) === fold(name))}
            onClick={() => save([...bundles, { name: name.trim(), ids }])}>{t('common.save')}</Button>
        </div>
        {bundles.map(bundle => <div key={bundle.name} className="mt-2 flex items-center justify-between">
          <span>{bundle.name}</span>
          <Button size="sm" variant="ghost" onClick={() => save(bundles.filter(b => b !== bundle))}>{t('common.delete')}</Button>
        </div>)}
        {failed && <p role="alert" className="text-[#fbbf24]">{t('assignment.templateError')}</p>}
      </details>
    </div>
  );
}

export function TagInfo({ tag }: { tag: PayTag }) {
  const { t } = useTranslation();
  const type = tagType(tag);
  return (
    <>
      <TagTypeIcon type={type} />
      <span className="min-w-0 flex-1 break-words text-sm">
        <strong className="font-semibold">{tag.name}</strong>
        <span className={`mt-1 block text-xs ${textSubtle}`}>
          {isYearEndType(type) ? t(`tagBuilder.hints.${type}`) : <>{t(`tagBuilder.types.${type}`)} · {tag.rates?.length
            ? t('tagBuilder.rates', { count: tag.rates.length })
            : `${moneyText(tag.amount)} ${tag.currency}`} · {t(`tagBuilder.anchors.${anchorType(tag)}`)}</>}
        </span>
      </span>
    </>
  );
}

export function TagPicker({ tags, person, ids, setIds }: {
  tags: PayTag[]; person?: PayTagPerson; ids: string[]; setIds: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const [term, setTerm] = useState('');
  const [group, setGroup] = useState('');
  const candidates = tags.filter(tag => !person?.payTagAssignments.some(row => row.tagId === tag.id));
  const shown = candidates.filter(tag => (!group || (tag.group || 'OTHER') === group) &&
    fold(`${tag.code} ${tag.name} ${t(`tagBuilder.types.${tagType(tag)}`)} ${t(`payTags.group_${tag.group || 'OTHER'}`)}`).includes(fold(term)));
  return (
    <section className="space-y-4">
      <Bundles candidates={candidates} ids={ids} setIds={setIds} />
      <div className="flex flex-wrap gap-2">
        <Input type="search" className="min-w-48 flex-1" value={term} placeholder={t('tagBuilder.search')}
          onChange={e => setTerm(e.target.value)} />
        <Select className="sm:w-52" value={group} onChange={e => setGroup(e.target.value)}>
          <option value="">{t('tagBuilder.allGroups')}</option>
          {groups.map(g => <option key={g} value={g}>{t(`payTags.group_${g}`)}</option>)}
        </Select>
      </div>
      {ids.length > 0 && <div className="flex flex-wrap gap-1.5">
        {ids.map(id => <Button variant="secondary" size="sm" key={id} onClick={() => setIds(ids.filter(v => v !== id))}>
          {tags.find(tag => tag.id === id)?.name} ×
        </Button>)}
      </div>}
      <div className="grid gap-2 lg:grid-cols-2">
        {shown.map(tag => {
          const selected = ids.includes(tag.id);
          return (
            <label key={tag.id} className={`${cardClass} flex cursor-pointer items-center gap-3 p-3 hover:bg-[#1c2030] ${selected ? '!border-[#16a34a]' : ''}`}>
              <TagInfo tag={tag} />
              <input type="checkbox" className="size-4 accent-[#16a34a]" checked={selected}
                onChange={() => setIds(selected ? ids.filter(id => id !== tag.id) : [...ids, tag.id])} />
            </label>
          );
        })}
      </div>
      {!shown.length && <p className={textSubtle}>{t(candidates.length ? 'tagBuilder.noResults' : 'assignment.noMore')}</p>}
    </section>
  );
}
