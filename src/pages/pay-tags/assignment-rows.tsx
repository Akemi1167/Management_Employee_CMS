import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TablePagination } from '@/components/shared/table-pagination';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cardClass, textBody, textSubtle, textTitle } from '@/constants/theme';
import { moneyText } from '@/lib/api-client';
import { isRealIsoDay } from '@/lib/pay-tag-bulk';
import { isYearEnd, YEAR_END_CUTOFF } from '@/lib/year-end-pay';
import { anchorType, assignmentDayLabel, firstPayment, fresh, type Draft, type Plan, type Row } from './assignment-model';
import { fold, tagType } from './tag-builder-model';

type Editor = { plan: Plan; draft: Draft; update: (patch: Partial<Draft>) => void };
type Props = Editor & { personal: boolean; review: boolean };
type Tag = Plan['tag'];
const pageSize = 8;

function dateText(day: string) {
  return day.slice(0, 10).split('-').reverse().join('/') || '—';
}

function assignmentText(tag: Tag, day: string, key?: string | null) {
  const level = tag.rates?.find((rate) => rate.key === key)?.label || key;
  return [dateText(day), level].filter(Boolean).join(' · ');
}

function Previous({ tag, row }: { tag: Tag; row: Row }) {
  const { t } = useTranslation();
  if (!row.previous || row.old) return null;
  return (
    <p className={`basis-full text-xs ${textBody}`}>
      {t('tagRows.previous')} {assignmentText(tag, row.previous.anchorOn, row.previous.rateKey)}
      {row.previous.yearEndAmount && ` · ${moneyText(row.previous.yearEndBasis)} → ${moneyText(row.previous.yearEndAmount)} VND`}
    </p>
  );
}

function FirstPayment({ tag, row }: { tag: Tag; row: Row }) {
  const { t } = useTranslation();
  const first = firstPayment(tag, row);
  const award = row.yearEnd;
  const notes = first ? [
    first.waitMonths > 0 && t('tagRows.wait', { months: first.waitMonths }),
    first.shiftedAfter && t('tagRows.shift', { day: first.shiftedAfter }),
  ].filter(Boolean).join(' · ') : '';
  return (
    <div className="min-w-48 flex-[0_1_18rem] rounded-md bg-[#16a34a]/10 px-3 py-2 tabular-nums" aria-live="polite">
      {award && <p className={`text-xs ${textBody}`}>
        {tag.settlement === 'RED_ENVELOPE_2026' && <>
          {t('tagRows.hire')} {dateText(row.old ? row.previous?.yearEndHireOn ?? row.hired : row.hired)}
          {award.tenure > 0 && ` · ${t('tagRows.tenure', { tenure: award.tenure })}`}
          <br />
        </>}
        {award.days > 0 && `${/^[1-9]\d{0,14}$/.test(award.basis) ? moneyText(award.basis) : '—'} × ${award.days}/365`}
      </p>}
      {first && <p className={`text-xs ${textBody}`}>{t('tagRows.period', { period: dateText(first.period) })}</p>}
      <p className="font-semibold text-[#4ade80]">
        {t('tagRows.paidOn')}: {first ? dateText(first.date) : award ? '—' : t('tagRows.auto')}
        {first?.amount != null && ` · ${moneyText(first.amount)} ${tag.currency}`}
      </p>
      {notes && <p className={`text-xs ${textSubtle}`}>{notes}</p>}
    </div>
  );
}

function DayHint({ plan }: { plan: Plan }) {
  const { t } = useTranslation();
  const { tag } = plan;
  const anchor = anchorType(tag);
  if (isYearEnd(tag.settlement)) return (
    <div className={`text-xs leading-relaxed ${textBody}`}>
      <p>{t(tag.settlement === 'THIRTEENTH_2026' ? 'tagRows.salaryHint' : 'tagRows.redHint')}</p>
      <p className={textSubtle}>{t('tagRows.yearEndNote')}</p>
    </div>
  );
  return (
    <p className={`text-xs leading-relaxed ${textBody}`}>
      {anchor !== 'START' && (
        <strong className={textTitle}>{t(`tagBuilder.anchors.${anchor}`)} · </strong>
      )}
      {anchor === 'HIRE' && `${t('tagBuilder.hireHint')} `}
      {t('tagRows.dayHint')}
      {plan.rows.some(row => !row.cutoffDay) && ` ${t('tagRows.fallback')}`}
      {tag.settlement === 'MEAL' && ` ${t('tagRows.meal')}`}
      {tag.kind === 'PERMANENT' && ` ${t('tagBuilder.cumulative')}`}
    </p>
  );
}

function RateSelect({ tag, value, change, row }: {
  tag: Tag; value: string; change: (key: string) => void; row?: Row;
}) {
  const { t } = useTranslation();
  if (!tag.rates?.length || isYearEnd(tag.settlement)) return null;
  const prompt = row ? t('payTags.ratePick') : t('tagRows.defaultRate');
  return (
    <Select className="w-auto min-w-0 max-w-full sm:max-w-64" value={value}
      aria-label={`${prompt} · ${tag.name}${row ? ` · ${row.code}` : ''}`}
      aria-invalid={row?.error === 'rate'} onChange={(e) => change(e.target.value)}>
      <option value="">{prompt}</option>
      {tag.rates.map((rate) => (
        <option key={rate.key} value={rate.key}>
          {rate.label} · {moneyText(rate.amount)} {tag.currency}
        </option>
      ))}
    </Select>
  );
}

function Fields({ plan: { tag }, draft, update, row }: Editor & { row: Row }) {
  const { t } = useTranslation();
  const { code, hired, day, level, error } = row;
  const end = row.yearEnd ? YEAR_END_CUTOFF : row.previous?.endedOn?.slice(0, 10);
  const label = t(assignmentDayLabel(tag));
  const changeDay = (next: string) => update({ days: { ...draft.days, [code]: next } });
  return (
    <>
      <RateSelect tag={tag} row={row} value={level}
        change={(key) => update({ levels: { ...draft.levels, [code]: key } })} />
      <label className={`space-y-1 text-xs ${textBody}`}>
        <span>{label}</span>
        <Input className="w-40 [color-scheme:dark]" type="date" min={hired} max={end}
          aria-label={`${label} · ${tag.name} · ${code}`}
          aria-invalid={!!error && !['rate', 'yearEndBasis', 'yearEndTier'].includes(error)} value={isRealIsoDay(day) ? day : ''}
          onChange={(e) => changeDay(e.target.value)} />
      </label>
      {tag.settlement === 'THIRTEENTH_2026' && (
        <label className={`space-y-1 text-xs ${textBody}`}>
          <span>{t('tagRows.salary')}</span>
          <Input className="w-44 tabular-nums" inputMode="numeric" value={row.yearEnd?.basis ?? ''}
            aria-label={`${t('tagRows.salary')} · ${code}`} aria-invalid={error === 'yearEndBasis'}
            onChange={e => update({ bases: { ...draft.bases, [code]: e.target.value } })} />
        </label>
      )}
      {anchorType(tag) === 'HIRE' && hired && day !== hired && (
        <Button variant="outline" size="sm" onClick={() => changeDay(hired)}>{t('tagRows.useHire')}</Button>
      )}
      {error && (
        <p className="text-xs text-[#fbbf24]" role="alert">
          {t(`tagRows.errors.${error}`, { date: dateText(error === 'after' ? end ?? '' : hired), tenure: row.yearEnd?.tenure })}
        </p>
      )}
      <FirstPayment tag={tag} row={row} />
    </>
  );
}

function PersonalDates(props: Editor) {
  const { t } = useTranslation();
  const { tag, rows: [row] } = props.plan;
  if (!row) return null;
  return (
    <section className={`${cardClass} space-y-2 p-4 text-sm`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={`break-words font-semibold ${textTitle}`}>{tag.name}</h3>
        <span className={row.old ? textSubtle : 'text-[#4ade80]'}>
          {t(row.old ? 'tagRows.keep' : row.previous ? 'tagRows.correct' : 'tagRows.assign')}
        </span>
      </div>
      <DayHint plan={props.plan} />
      <Previous row={row} tag={tag} />
      <div className="flex flex-wrap items-center gap-2">
        <Fields {...props} row={row} />
      </div>
    </section>
  );
}

function PasteBox({ plan: { issues, tag }, draft, change }: Pick<Editor, 'plan' | 'draft'> & {
  change: (paste: string) => void;
}) {
  const { t } = useTranslation();
  const salary = tag.settlement === 'THIRTEENTH_2026';
  const columns = [t('tagRows.code'), t(assignmentDayLabel(tag))];
  if (salary) columns.push(t('tagRows.salary'));
  return (
    <div className="space-y-2">
      <label className="block space-y-2 font-medium">
        <span>{columns.join(' + ')}</span>
        <span className="ml-2 text-xs font-normal text-[#4ade80]">→ {t('tagRows.first')} ({t('tagRows.auto')})</span>
        <textarea rows={4} value={draft.paste} onChange={(e) => change(e.target.value)}
          placeholder={`${columns.join('\t')}\nNV001\t15/06/2026${salary ? '\t30000000' : ''}\nNV002\t16/06/2026${salary ? '\t25000000' : ''}`}
          spellCheck={false} aria-invalid={issues.length > 0}
          className="block w-full rounded-md border border-[#2a3040] bg-[#1a1e28] p-3 font-mono text-sm text-[#eef0f6] outline-none focus-visible:border-[#16a34a] focus-visible:ring-2 focus-visible:ring-[#16a34a]/50" />
      </label>
      <p className={`text-xs leading-relaxed ${textSubtle}`}>{t(salary ? 'tagRows.salaryPaste' : 'tagRows.pasteHint')}</p>
      {issues.length > 0 && (
        <div role="alert" className="rounded-md border border-[#fbbf24]/30 bg-[#fbbf24]/5 p-3 text-xs text-[#fbbf24]">
          <strong>{t('tagRows.issueCount', { count: issues.length })}</strong>
          <ul className="mt-1 max-h-28 overflow-y-auto break-words leading-relaxed">
            {issues.map(({ line, code, reason }) => (
              <li key={`${line}-${reason}`}>
                {t('tagRows.line', { line })}{code && ` · ${code}`}: {t(`tagRows.issues.${reason}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function FillDates({ rows, draft, update }: Editor & { rows: Row[] }) {
  const { t } = useTranslation();
  const [day, setDay] = useState('');
  const blanks = rows.filter((row) => row.selected && !row.old && !row.day && row.error === 'missing');
  if (blanks.length < 2) return null;
  const early = blanks.some((row) => day < row.hired);
  const valid = isRealIsoDay(day) && !early;
  function fill() {
    if (!valid) return;
    const days = { ...draft.days };
    for (const row of blanks) days[row.code] = day;
    update({ days });
    setDay('');
  }
  return (
    <details className="rounded-md border border-[#2a3040] px-3 py-2">
      <summary className="cursor-pointer">{t('tagRows.sharedDate')}</summary>
      <p className={`my-2 text-xs ${textSubtle}`}>{t('tagRows.fillHint')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" className="w-40 [color-scheme:dark]" value={day}
          aria-label={t('tagRows.start')} onChange={(e) => setDay(e.target.value)} />
        <Button size="sm" disabled={!valid} onClick={fill}>{t('tagRows.fill', { count: blanks.length })}</Button>
        {day && early && <p className="text-xs text-[#fbbf24]">{t('tagRows.early')}</p>}
      </div>
    </details>
  );
}

function PeopleEditor(props: Editor) {
  const { t } = useTranslation();
  const { plan: { tag, rows, chosen, ready, missing, keep }, draft, update } = props;
  const pasting = draft.scope === 'paste';
  const matched = pasting && isYearEnd(tag.settlement) ? rows.filter(row => row.pasted) : chosen;
  const available = rows.filter((row) => !row.old).length;
  const startFilter = available && available < rows.length ? 'available' : 'all';
  const options = [
    ['all', pasting ? matched.length : rows.length],
    ['available', pasting || available === rows.length ? 0 : available],
    ['error', missing], ['ready', ready.length], ['old', pasting ? keep : rows.length - available],
  ] as const;
  type Filter = (typeof options)[number][0];
  const [filter, setFilter] = useState<Filter>(pasting ? 'all' : startFilter);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const search = fold(query);
  const shown = (pasting ? matched : rows).filter((row) => {
    if (search && !fold(`${row.code} ${row.name}`).includes(search)) return false;
    switch (filter) {
      case 'available': return !row.old;
      case 'old': return row.old;
      case 'ready': return row.selected && !row.old && !row.error;
      case 'error': return row.selected && !!row.error;
      case 'all': return true;
    }
  });
  const current = Math.min(page, Math.max(1, Math.ceil(shown.length / pageSize)));
  function reset(next: Filter = 'all') {
    setFilter(next);
    setQuery('');
    setPage(1);
  }
  function toggle(code: string) {
    const toggled = new Set(draft.toggled);
    if (toggled.has(code)) toggled.delete(code);
    else toggled.add(code);
    update({ toggled: [...toggled] });
  }
  return (
    <section className={`min-w-0 space-y-3 text-sm ${textTitle}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="break-words font-semibold">{tag.name}</h3>
        <span className={`text-xs ${textSubtle}`}>{t(`tagBuilder.types.${tagType(tag)}`)}</span>
      </div>
      <div role="group" aria-label={t('tagRows.scopeLabel')} className="flex flex-wrap gap-1 rounded-lg bg-[#0e1016] p-1">
        {(['pick', 'all', 'paste'] as const).map((scope) => (
          <Button key={scope} size="sm" className="flex-1" variant={draft.scope === scope ? 'secondary' : 'ghost'}
            aria-pressed={draft.scope === scope} onClick={() => {
              if (draft.scope === scope) return;
              update({ ...fresh(), scope });
              reset(scope === 'paste' ? 'all' : startFilter);
            }}>
            {t(`tagRows.scope.${scope}`)}
          </Button>
        ))}
      </div>
      {(chosen.length > 0 || draft.paste) && <p className={`text-xs ${textSubtle}`}>{t('tagRows.resetHint')}</p>}
      {pasting ? (
        <PasteBox plan={props.plan} draft={draft} change={(paste) => {
          update({ paste, days: {}, levels: {}, bases: {}, toggled: [] });
          reset();
        }} />
      ) : (
        <p className={`text-xs ${textBody}`}>
          {t(draft.scope === 'all' ? 'tagRows.allHint' : 'tagRows.pickHint', { count: chosen.length, keep })}
        </p>
      )}
      <DayHint plan={props.plan} />
      {pasting && isYearEnd(tag.settlement) && !!matched.length && (
        <p className={`text-xs ${textBody}`}>{t('tagRows.allHint', { count: chosen.length, keep })}</p>
      )}
      <RateSelect tag={tag} value={draft.level} change={(level) => update({ level })} />
      {(!pasting || matched.length > 0) && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {options.map(([id, count]) => (count || filter === id || id === 'all') ? (
              <Button key={id} size="sm" variant={filter === id ? 'secondary' : 'outline'}
                className="rounded-full aria-pressed:text-[#4ade80]" aria-pressed={filter === id}
                onClick={() => reset(id)}>
                {t(`tagRows.filters.${pasting && id === 'all' ? 'matched' : id}`)} · {count}
              </Button>
            ) : null)}
            <Input type="search" className="h-8 sm:ml-auto sm:w-48" value={query}
              placeholder={t('tagRows.search')} aria-label={t('tagRows.search')}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
          </div>
          {!isYearEnd(tag.settlement) && <FillDates key={draft.scope} {...props} rows={shown} />}
          <div className="divide-y divide-[#2a3040] border-t border-[#2a3040]">
            {shown.slice((current - 1) * pageSize, current * pageSize).map((row) => (
              <div key={row.code} className="flex flex-wrap items-center gap-2 py-3">
                <div className="min-w-0 flex-[1_1_10rem] break-words">
                  {(!pasting || row.pasted) && !row.old ? (
                    <label className="flex cursor-pointer items-center gap-2 font-medium">
                      <input type="checkbox" className="size-4 shrink-0 accent-[#16a34a]"
                        checked={row.selected} onChange={() => toggle(row.code)} />
                      <span>{row.name} <span className={`text-xs ${textSubtle}`}>{row.code}</span></span>
                    </label>
                  ) : (
                    <span className="font-medium">{row.name} <span className={`text-xs ${textSubtle}`}>{row.code}</span></span>
                  )}
                </div>
                {row.old ? <>
                  <span className={`text-xs ${textSubtle}`}>
                    {t('tagRows.keep')} · {t(assignmentDayLabel(tag))}: {assignmentText(tag, row.day, row.level)}
                  </span>
                  <FirstPayment tag={tag} row={row} />
                </> : row.selected && <Fields {...props} row={row} />}
              </div>
            ))}
            {!shown.length && (
              <Button variant="link" className="whitespace-normal" onClick={() => reset()}>{t('tagRows.clear')}</Button>
            )}
          </div>
          {shown.length > pageSize && <TablePagination page={current} pageSize={pageSize} total={shown.length} onPageChange={setPage} />}
        </>
      )}
    </section>
  );
}

function Review({ plan }: { plan: Plan }) {
  const { t } = useTranslation();
  const { tag, ready, keep } = plan;
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(ready.length === 1);
  const current = Math.min(page, Math.max(1, Math.ceil(ready.length / pageSize)));
  const corrections = ready.filter((row) => row.previous).length;
  return (
    <details open={open} className={`${cardClass} text-sm`} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer break-words p-3">
        <strong className={textTitle}>{tag.name}</strong>
        {' · '}{t('tagRows.newCount', { count: ready.length - corrections })}
        {corrections > 0 && ` · ${t('tagRows.correctCount', { count: corrections })}`}
        {' · '}{t('tagRows.keepCount', { count: keep })}
      </summary>
      {open && (
        <div className="space-y-2 px-3 pb-3">
          <DayHint plan={plan} />
          {ready.slice((current - 1) * pageSize, current * pageSize).map((row) => (
            <div key={row.code} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2a3040] py-2">
              <span className="break-words">{row.name} · {row.code}</span>
              <span>{t(assignmentDayLabel(tag))}: <strong>{assignmentText(tag, row.day, row.level)}</strong></span>
              <FirstPayment tag={tag} row={row} />
              <Previous tag={tag} row={row} />
            </div>
          ))}
          {ready.length > pageSize && <TablePagination page={current} pageSize={pageSize} total={ready.length} onPageChange={setPage} />}
        </div>
      )}
    </details>
  );
}

export function AssignmentRows({ plan, draft, update, personal, review }: Props) {
  if (review) return <Review plan={plan} />;
  if (personal) return <PersonalDates plan={plan} draft={draft} update={update} />;
  return <PeopleEditor plan={plan} draft={draft} update={update} />;
}
