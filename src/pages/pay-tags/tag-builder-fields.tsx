import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';
import { IconActionButton } from '@/components/shared/icon-action';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { textSubtle } from '@/constants/theme';
import { addRate, anchors, groups, isYearEndType, maxSteps, maxTenure, tenureRate, type Draft } from './tag-builder-model';

interface FieldsProps {
  form: Draft;
  update: (patch: Partial<Draft>) => void;
}

function Amount({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return (
    <Label className="block min-w-0 space-y-2 leading-snug">
      <span>{label}</span>
      <Input inputMode="decimal" placeholder="0" className="tabular-nums" value={value} onChange={(e) => change(e.target.value)} />
    </Label>
  );
}

function Installments({ form, update }: FieldsProps) {
  const { t } = useTranslation();
  const rows = form.installments;
  return (
    <div className="space-y-3">
      <p className={`text-sm ${textSubtle}`}>{t('tagBuilder.stepsHint')}</p>
      {rows.map((row, i) => {
        function edit(patch: Partial<typeof row>) {
          update({ installments: rows.map((item, j) => i === j ? { ...item, ...patch } : item) });
        }
        return (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(8rem,0.8fr)_1fr_auto]">
            <Label className="col-span-2 block space-y-2 leading-snug sm:col-span-1">
              <span>{t('tagBuilder.after', { n: i + 1 })}</span>
              <Input inputMode="numeric" value={row.monthsAfterAnchor} onChange={(e) => edit({ monthsAfterAnchor: e.target.value })} />
            </Label>
            <Amount label={`${t('payTags.amount')} (${form.currency})`} value={row.amount} change={(amount) => edit({ amount })} />
            <IconActionButton label={`${t('common.delete')} · ${t('tagBuilder.payment', { n: i + 1 })}`}
              disabled={rows.length === 1} onClick={() => update({ installments: rows.filter((_, j) => i !== j) })}>
              <X className="size-4" />
            </IconActionButton>
          </div>
        );
      })}
      <Button size="sm" variant="outline" disabled={rows.length >= maxSteps}
        onClick={() => update({ installments: [...rows, { monthsAfterAnchor: '', amount: '' }] })}>
        <Plus />{t('payTags.installmentAdd')} · {rows.length}/{maxSteps}
      </Button>
    </div>
  );
}

function Rates({ form, update, savedKeys }: FieldsProps & { savedKeys: string[] }) {
  const { t } = useTranslation();
  const { rates, multiple } = form;
  const label = form.type === 'raise' ? t('tagBuilder.raiseAmount')
    : form.cadence === 'MONTHLY' ? t('tagBuilder.monthAmount') : t('payTags.amount');
  return (
    <div className="space-y-3">
      {form.type !== 'meal' && (
        <div className="inline-flex rounded-lg bg-[#0e1016] p-1" role="group" aria-label={t('payTags.amount')}>
          <Button size="sm" variant={!multiple ? 'secondary' : 'ghost'} aria-pressed={!multiple}
            disabled={savedKeys.length > 0} onClick={() => update({ multiple: false })}>
            {t('tagBuilder.single')}
          </Button>
          <Button size="sm" variant={multiple ? 'secondary' : 'ghost'} aria-pressed={multiple}
            onClick={() => update({ multiple: true, rates: rates.length ? rates : addRate(addRate([], form.amount)) })}>
            {t('tagBuilder.multiple')}
          </Button>
        </div>
      )}
      {!multiple ? (
        <Amount label={`${label} (${form.currency})`} value={form.amount} change={(amount) => update({ amount })} />
      ) : (
        <>
          <p className={`text-xs leading-relaxed ${textSubtle}`}>
            {t('tagBuilder.ratesHint')} {savedKeys.length > 0 && t('tagBuilder.savedKeys')}
          </p>
          {rates.map((row, i) => {
            function edit(patch: Partial<typeof row>) {
              update({ rates: rates.map((item, j) => i === j ? { ...item, ...patch } : item) });
            }
            const rateLabel = t('tagBuilder.rateName', { n: i + 1 });
            return (
              <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Label className="col-span-2 block min-w-0 space-y-2 leading-snug sm:col-span-1">
                  <span>{rateLabel}</span>
                  <Input maxLength={80} value={row.label} onChange={(e) => edit({ label: e.target.value })} />
                </Label>
                <Amount label={`${t('payTags.amount')} (${form.currency})`} value={row.amount} change={(amount) => edit({ amount })} />
                <IconActionButton label={`${t('common.delete')} · ${rateLabel}`}
                  disabled={savedKeys.includes(row.key) || rates.length <= (savedKeys.length || 2)}
                  onClick={() => update({ rates: rates.filter((item) => item.key !== row.key) })}>
                  <X className="size-4" />
                </IconActionButton>
              </div>
            );
          })}
          <Button size="sm" variant="outline" disabled={rates.length >= 20} onClick={() => update({ rates: addRate(rates) })}>
            <Plus />{t('tagBuilder.addRate')} · {rates.length}/20
          </Button>
        </>
      )}
    </div>
  );
}

function TenureRates({ form, update, savedKeys }: FieldsProps & { savedKeys: string[] }) {
  const { t, i18n } = useTranslation();
  const { rates } = form;
  return (
    <div className="space-y-3">
      {savedKeys.length > 0 && <p className={`text-xs ${textSubtle}`}>{t('tagBuilder.yearEnd.saved')}</p>}
      {rates.map((row, i) => {
        const label = t('tagBuilder.yearEnd.year', { n: i + 1 });
        return (
          <div key={row.key} className="flex items-end gap-2">
            <Label className="min-w-0 flex-1 space-y-2 leading-snug">
              <span>{label} · {t('tagBuilder.yearEnd.hiredIn', { year: 2026 - i })} (VND)</span>
              <Input inputMode="numeric" required className="tabular-nums" value={row.amount}
                onChange={(e) => {
                  const next = rates.map((rate, j) => i === j ? { ...rate, amount: e.target.value } : rate);
                  update({ rates: next, amount: next[0].amount });
                }} />
            </Label>
            {i > 0 && i === rates.length - 1 && !savedKeys.includes(row.key) && (
              <IconActionButton label={`${t('common.delete')} · ${label}`} onClick={() => update({ rates: rates.slice(0, -1) })}>
                <X className="size-4" />
              </IconActionButton>
            )}
          </div>
        );
      })}
      <Button size="sm" variant="outline" disabled={rates.length >= maxTenure}
        onClick={() => update({ rates: [...rates, tenureRate(rates.length + 1, i18n.resolvedLanguage)] })}>
        <Plus />{t('tagBuilder.yearEnd.add')} · {rates.length}/{maxTenure}
      </Button>
    </div>
  );
}

export function TagFields({ form, update, savedKeys }: FieldsProps & { savedKeys: string[] }) {
  const { t } = useTranslation();
  const meal = form.type === 'meal';
  const yearEnd = isYearEndType(form.type);
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-[1.6fr_1fr]">
        <Label className="block space-y-2">
          <span>{t('payTags.name')}</span>
          <Input required value={form.name} maxLength={80} placeholder={t(`tagBuilder.types.${form.type}`)}
            onChange={(e) => update({ name: e.target.value })} />
        </Label>
        <Label className="block space-y-2">
          <span>{t('tagBuilder.group')}</span>
          <Select value={form.group} disabled={yearEnd} onChange={(e) => update({ group: e.target.value })}>
            {!groups.includes(form.group) && <option value={form.group}>{form.group}</option>}
            {groups.filter(group => group !== 'MEAL' || meal || form.group === 'MEAL').map((group) =>
              <option key={group} value={group}>{t(`payTags.group_${group}`)}</option>)}
          </Select>
        </Label>
      </div>
      {!yearEnd && <RegularRules form={form} update={update} savedKeys={savedKeys} />}
      {form.type === 'redEnvelope' && <TenureRates form={form} update={update} savedKeys={savedKeys} />}
      <Label className="block space-y-2">
        <span>{t('payTags.description')} · {t('common.optional')}</span>
        <textarea rows={2} maxLength={500} value={form.description}
          className="w-full rounded-md border border-[#2a3040] bg-[#1a1e28] px-3 py-2 text-sm font-normal outline-none focus-visible:border-[#16a34a]"
          onChange={(e) => update({ description: e.target.value })} />
      </Label>
    </div>
  );
}

function RegularRules({ form, update, savedKeys }: FieldsProps & { savedKeys: string[] }) {
  const { t } = useTranslation();
  const meal = form.type === 'meal';
  const once = form.cadence === 'ONCE';
  const late = once && form.halfIfAfterCutoff ? 'half' : form.applyCutoff ? 'next' : 'same';
  return (
    <>
      <div className="space-y-2">
        <Label className="block space-y-2 leading-snug">
          <span>{t('tagBuilder.anchor')}</span>
          <Select value={form.anchorType ?? ''} disabled={meal}
            onChange={(e) => update({ anchorType: e.target.value as Draft['anchorType'] })}>
            {!form.anchorType && <option value="" disabled>{t('tagBuilder.anchors.legacy')}</option>}
            {anchors.map((anchor) => <option key={anchor} value={anchor}>{t(`tagBuilder.anchors.${anchor}`)}</option>)}
          </Select>
        </Label>
        <p className={`text-xs ${textSubtle}`}>{t(form.anchorType === 'HIRE' ? 'tagBuilder.hireHint' : 'payTags.anchorHint')}</p>
      </div>
      <hr className="border-[#2a3040]" />
      {form.type === 'raise' && (
        <Label className="block space-y-2">
          <span>{t('tagBuilder.repeat')}</span>
          <Select value={form.cadence} onChange={(e) => update({
            cadence: e.target.value as Draft['cadence'], startAfterMonths: '0', halfIfAfterCutoff: false,
          })}>
            {['ONCE', 'EVERY_6_MONTHS', 'MONTHLY'].map((value) => (
              <option key={value} value={value}>{t(`tagBuilder.repeatOptions.${value}`)}</option>
            ))}
          </Select>
        </Label>
      )}
      {form.type === 'steps' ? <Installments form={form} update={update} /> : <Rates form={form} update={update} savedKeys={savedKeys} />}
      {!meal && (
        <div className="flex flex-wrap items-end gap-4">
          <Label className="min-w-0 flex-[2_1_15rem] space-y-2 leading-snug">
            <span>{t('tagBuilder.cutoff')}</span>
            <Select value={late} onChange={(e) => update({
              applyCutoff: e.target.value !== 'same', halfIfAfterCutoff: e.target.value === 'half',
            })}>
              <option value="same">{t('tagBuilder.late.same')}</option>
              <option value="next">{t('tagBuilder.late.next')}</option>
              {once && <option value="half">{t(form.type === 'raise' ? 'tagBuilder.late.halfRaise' : 'tagBuilder.late.half')}</option>}
            </Select>
          </Label>
          {form.cadence === 'MONTHLY' && (
            <Label className="min-w-0 flex-[1_1_9rem] space-y-2 leading-snug">
              <span>{t('payTags.startAfterMonths')}</span>
              <Input inputMode="numeric" value={form.startAfterMonths} onChange={(e) => update({ startAfterMonths: e.target.value })} />
            </Label>
          )}
        </div>
      )}
    </>
  );
}
