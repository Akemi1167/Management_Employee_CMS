import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { cardClass, sectionHeading, textBody, textSubtle } from '@/constants/theme';
import { moneyText } from '@/lib/api-client';
import { DEFAULT_CUTOFF_DAY, payTagReceiptDate } from '@/lib/pay-tag-schedule';
import { calculateYearEnd } from '@/lib/year-end-pay';
import { isYearEndType, previewRows, ruleIssue, yearEndSettlements, type Draft, type YearEndType } from './tag-builder-model';

function today() {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function TagPreview({ form }: { form: Draft }) {
  if (isYearEndType(form.type)) return <YearEndPreview key={form.type} type={form.type} rates={form.rates} />;
  return <SchedulePreview form={form} />;
}

function YearEndPreview({ type, rates }: { type: YearEndType; rates: Draft['rates'] }) {
  const { t } = useTranslation();
  const salary = type === 'thirteenth';
  const [hiredOn, setHiredOn] = useState(salary ? '2026-06-01' : '2026-07-01');
  const [anchor, setAnchor] = useState<string | undefined>(salary ? undefined : '2026-09-01');
  const [basis, setBasis] = useState('30000000');
  const anchorOn = anchor ?? hiredOn;
  const result = calculateYearEnd({
    settlement: yearEndSettlements[type], hiredOn, anchorOn, ...(salary ? { basis } : { rates }),
  });
  return (
    <aside className={`${cardClass} min-w-0 space-y-4 p-4 sm:p-5 xl:sticky xl:top-6`}>
      <div>
        <h2 className={`${sectionHeading} mb-1`}>
          <CalendarDays className="size-4 text-[#4ade80]" />
          {t('tagBuilder.yearEnd.example')}
        </h2>
        <p className={`text-xs ${textSubtle}`}>{t('tagBuilder.yearEnd.unsaved')}</p>
      </div>
      <Label className="block space-y-2 leading-snug">
        <span>{t('tagBuilder.anchors.HIRE')}</span>
        <Input type="date" className="[color-scheme:dark]" value={hiredOn} onChange={(e) => setHiredOn(e.target.value)} />
      </Label>
      <Label className="block space-y-2 leading-snug">
        <span>{t(salary ? 'tagBuilder.yearEnd.official' : 'tagBuilder.yearEnd.confirmed')}</span>
        <Input type="date" className="[color-scheme:dark]" value={anchorOn} onChange={(e) => setAnchor(e.target.value)} />
      </Label>
      {salary && (
        <>
          {anchor !== undefined && <Button size="sm" variant="outline" onClick={() => setAnchor(undefined)}>
            {t('tagRows.useHire')}
          </Button>}
          <Label className="block space-y-2 leading-snug">
            <span>{t('tagBuilder.yearEnd.basis')}</span>
            <Input inputMode="numeric" className="tabular-nums" value={basis} onChange={(e) => setBasis(e.target.value)} />
          </Label>
        </>
      )}
      <div aria-live="polite" className="space-y-2 border-t border-[#2a3040] pt-4 text-sm tabular-nums">
        {result.error ? (
          <p className="text-[#fbbf24]">{t(`tagRows.errors.${result.error}`, {
            date: hiredOn.split('-').reverse().join('/'), tenure: result.tenure,
          })}</p>
        ) : (
          <>
            <p className={textBody}>
              {!salary && `${t('tagBuilder.yearEnd.year', { n: result.tenure })} · `}
              {moneyText(result.basis)} × {t('tagBuilder.yearEnd.days', { n: result.days })} / 365
            </p>
            <p className="break-words text-xl font-semibold text-[#4ade80]">{moneyText(result.amount)} VND</p>
          </>
        )}
      </div>
    </aside>
  );
}

function SchedulePreview({ form }: { form: Draft }) {
  const { t } = useTranslation();
  const [day, setDay] = useState(today);
  const [selectedRate, setSelectedRate] = useState('');
  const rates = form.multiple && form.type !== 'steps' ? form.rates : [];
  const rate = rates.find((row) => row.key === selectedRate) ?? rates[0];
  const rows = previewRows(form, day, rate?.key ?? '');
  const first = rows.find(row => row.amount > 0);
  const issue = ruleIssue(form);
  const late = form.cadence === 'ONCE' && form.halfIfAfterCutoff
    ? form.type === 'raise' ? 'halfRaise' : 'half'
    : form.applyCutoff ? 'next' : 'same';
  const month = (day || today()).slice(0, 7);
  return (
    <aside className={`${cardClass} min-w-0 space-y-4 p-4 sm:p-5 xl:sticky xl:top-6`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={`${sectionHeading} mb-0`}>
          <CalendarDays className="size-4 text-[#4ade80]" />
          {t('tagBuilder.preview')}
        </h2>
        <span className={`text-xs ${textSubtle}`}>{t('tagBuilder.unsaved')}</span>
      </div>
      <p className={`text-sm leading-relaxed ${textBody}`}>
        {form.type === 'meal' ? t('tagBuilder.mealRule') : (
          <>
            {t(`tagBuilder.schedule.${form.cadence}`, { months: form.startAfterMonths || '0', count: form.installments.length })}
            {' '}{t('tagBuilder.cutoff')} {t(`tagBuilder.late.${late}`)}
          </>
        )}
        {form.type === 'raise' && ` ${t('tagBuilder.cumulative')}`}
      </p>
      <Label className="block space-y-2">
        <span>
          {t('tagRows.start')}
          {form.anchorType && form.anchorType !== 'START' && ` · ${t(`tagBuilder.anchors.${form.anchorType}`)}`}
        </span>
        <Input type="date" className="[color-scheme:dark]" value={day} onChange={(e) => setDay(e.target.value)} />
      </Label>
      <div className="flex flex-wrap gap-2">
        {[DEFAULT_CUTOFF_DAY - 5, DEFAULT_CUTOFF_DAY, DEFAULT_CUTOFF_DAY + 5].map((d) => {
          const date = `${month}-${d}`;
          return (
            <Button key={d} size="sm" variant={day === date ? 'default' : 'outline'}
              aria-pressed={day === date} onClick={() => setDay(date)}>
              {d}/{month.slice(-2)}
            </Button>
          );
        })}
      </div>
      {rate && (
        <Select aria-label={t('payTags.ratePick')} value={rate.key} onChange={(e) => setSelectedRate(e.target.value)}>
          {rates.map((item, i) => (
            <option key={item.key} value={item.key}>
              {item.label || t('tagBuilder.rateName', { n: i + 1 })} · {moneyText(item.amount)} {form.currency}
            </option>
          ))}
        </Select>
      )}
      <div aria-live="polite" className="divide-y divide-[#2a3040] border-y border-[#2a3040] text-sm tabular-nums">
        {!rows.length && (
          <p className={`py-4 ${textSubtle}`}>{issue ? t(`tagBuilder.errors.${issue}`) : t('tagBuilder.pickDay')}</p>
        )}
        {rows.map(({ period, amount }, i) => (
          <div key={period} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <p>{t('tagRows.period', { period: period.split('-').reverse().join('/') })}</p>
              {amount > 0 && <p className="text-xs text-[#4ade80]">
                {t(first?.period === period ? 'tagRows.first' : 'tagRows.paidOn')}: <strong>{payTagReceiptDate(period)?.split('-').reverse().join('/')}</strong>
              </p>}
              <p className={`text-xs ${textSubtle}`}>
                {form.type === 'steps' ? t('tagBuilder.payment', { n: i + 1 })
                  : form.type === 'raise' ? t('tagBuilder.totalRaise')
                  : form.type === 'meal' && i === 0 && !amount ? t('tagBuilder.deferred')
                  : t(i ? 'tagBuilder.following' : 'tagBuilder.first')}
              </p>
            </div>
            <strong className="break-all text-[#4ade80]">{moneyText(amount)} {form.currency}</strong>
          </div>
        ))}
        {form.type === 'steps' && rows.length > 0 && (
          <div className="flex flex-wrap justify-between gap-2 py-3 font-semibold">
            {t('tagBuilder.total')}
            <span>{moneyText(rows.reduce((sum, row) => sum + row.amount, 0).toFixed(4))} {form.currency}</span>
          </div>
        )}
      </div>
      <p className={`text-xs leading-relaxed ${textSubtle}`}>{t('tagBuilder.previewHint')}</p>
    </aside>
  );
}
