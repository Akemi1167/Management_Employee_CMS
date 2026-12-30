import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Check, ChevronRight } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { cardClass, textBody, textSubtle } from '@/constants/theme';
import { moneyText } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { PayTagInput } from '@/services/pay-tag.service';
import type { PayTag } from '@/types/api';
import { TagFields } from './tag-builder-fields';
import {
  draftIssue, isYearEndType, newDraft, payload, tagDraft, tagType, types, type Draft, type TagType, type YearEndType,
} from './tag-builder-model';
import { TagPreview } from './tag-builder-preview';
import { TagTypeIcon } from './tag-builder-type-icon';

export type Editor = { mode: 'create'; template?: YearEndType } | { mode: 'edit' | 'duplicate'; tag: PayTag };

interface WizardProps {
  editor: Editor;
  catalog: PayTag[];
  catalogReady?: boolean;
  saving: boolean;
  verifying: boolean;
  cancel: () => void;
  save: (body: PayTagInput) => void;
}

const steps = ['choose', 'configure', 'confirm'] as const;

export function TagWizard({ editor, catalog, catalogReady = true, saving, verifying, cancel, save }: WizardProps) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState<(typeof steps)[number]>(editor.mode === 'create' && !editor.template ? 'choose' : 'configure');
  const [form, setForm] = useState<Draft>(() => {
    if (editor.mode === 'create') return newDraft(editor.template ?? 'monthly', i18n.resolvedLanguage);
    const copyName = editor.mode === 'duplicate' ? t('tagBuilder.copyName', { name: editor.tag.name }) : undefined;
    return tagDraft(editor.tag, copyName);
  });
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' });
    top.current?.focus({ preventScroll: true });
  }, [step]);
  const original = editor.mode === 'edit' ? editor.tag : undefined;
  const yearEnd = isYearEndType(form.type);
  const issue = yearEnd && !original && !catalogReady ? 'catalog' : draftIssue(form, catalog, original?.id);
  const confirming = step === 'confirm';
  const title = confirming ? t('tagBuilder.confirm') : step === 'choose' ? t('payTags.create')
    : original ? t('tagBuilder.edit') : t(`tagBuilder.types.${form.type}`);

  function choose(type: TagType) {
    if (form.type !== type && (yearEnd || isYearEndType(type))) {
      // Template rates and amounts are never interchangeable with ordinary tags.
      setForm(newDraft(type, i18n.resolvedLanguage));
    } else if (form.type !== type) {
      const { name, description, currency, amount, rates, multiple, installments } = form;
      setForm({
        ...newDraft(type), name, description, currency, amount, rates, installments,
        multiple: type !== 'steps' && type !== 'meal' && multiple,
      });
    }
    setStep('configure');
  }

  return (
    <div ref={top} tabIndex={-1} className="mx-auto max-w-6xl scroll-mt-6 space-y-5 outline-none">
      <PageHeader compact title={title} description={original && yearEnd
        ? t('tagBuilder.yearEnd.edit') : t(`tagBuilder.instructions.${original ? 'edit' : step}`)}
        actions={<Button variant="outline" disabled={saving} onClick={cancel}>{t('common.cancel')}</Button>} />
      <ol className="grid grid-cols-3 gap-2 text-xs sm:gap-4 sm:text-sm">
        {steps.map((id, index) => {
          const done = index < steps.indexOf(step);
          return (
            <li key={id} aria-current={step === id ? 'step' : undefined}
              className={cn('flex items-center gap-2 border-b-2 pb-3', done || step === id
                ? 'border-[#16a34a] text-[#4ade80]' : 'border-[#2a3040] text-[#9aa3b5]')}>
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-current">
                {done ? <Check className="size-3.5" /> : index + 1}
              </span>
              {t(`tagBuilder.${id}`)}
            </li>
          );
        })}
      </ol>
      {step === 'choose' ? (
        <div className="grid gap-3 md:grid-cols-2">
          {types.map((type) => {
            const blocked = isYearEndType(type) && (!catalogReady || catalog.some((tag) => tagType(tag) === type));
            return (
              <button key={type} type="button" disabled={blocked} onClick={() => choose(type)}
                className={`${cardClass} group flex items-center gap-4 p-4 text-left transition-colors enabled:hover:border-[#16a34a] enabled:hover:bg-[#1c2030] focus-visible:outline-[#4ade80] disabled:cursor-not-allowed sm:p-6`}>
                <TagTypeIcon type={type} />
                <span className="flex-1">
                  <span className="block font-semibold">{t(`tagBuilder.types.${type}`)}</span>
                  <span className={`mt-1 block text-sm ${textSubtle}`}>{t(`tagBuilder.hints.${type}`)}</span>
                  {blocked && <span className="mt-1 block text-xs text-[#fbbf24]">
                    {t(catalogReady ? 'tagBuilder.errors.existing' : 'tagBuilder.errors.catalog')}
                  </span>}
                </span>
                {!blocked && <ChevronRight className="size-4 shrink-0 text-[#9aa3b5] group-hover:text-[#4ade80]" />}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <section className={`${cardClass} min-w-0 space-y-5 p-4 sm:p-6`}>
              <div className="flex items-center gap-3">
                <TagTypeIcon type={form.type} />
                <div className="min-w-0 break-words">
                  <h2 className="font-semibold">{confirming ? form.name.trim() : t(`tagBuilder.types.${form.type}`)}</h2>
                  <p className={`text-sm ${textSubtle}`}>{t(`tagBuilder.hints.${form.type}`)}</p>
                </div>
              </div>
              {yearEnd && (
                <div className={`space-y-2 rounded-lg bg-[#0e1016] p-4 text-sm leading-relaxed ${textBody}`}>
                  <p>{t(`tagBuilder.yearEnd.${form.type}`)}</p>
                  <p>{t('tagBuilder.yearEnd.range')}</p>
                  <p className="font-medium text-[#4ade80]">
                    {t('tagRows.period', { period: '12/2026' })} · {t('tagRows.paidOn')}: 15/01/2027
                  </p>
                  <p className={`text-xs ${textSubtle}`}>{t('tagBuilder.yearEnd.compensation')}</p>
                </div>
              )}
              {confirming ? <Review form={form} /> : (
                <TagFields form={form} savedKeys={original?.rates?.map((item) => item.key) ?? []}
                  update={(patch) => setForm((prev) => ({ ...prev, ...patch }))} />
              )}
            </section>
            <TagPreview form={form} />
          </div>
          <footer className={`${cardClass} sticky bottom-0 flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4`}>
            {confirming || !original ? (
              <Button variant="ghost" disabled={saving || verifying} onClick={() => setStep(confirming ? 'configure' : 'choose')}>
                <ArrowLeft />{t(confirming ? 'common.edit' : 'tagBuilder.changeType')}
              </Button>
            ) : null}
            {issue && <p role="status" className="flex-[1_1_12rem] text-sm text-[#fbbf24]">{t(`tagBuilder.errors.${issue}`)}</p>}
            <Button key={step} className="ml-auto" disabled={!!issue || saving || verifying} onClick={() => {
              if (issue || saving || verifying) return;
              if (confirming) save(payload(form));
              else setStep('confirm');
            }}>
              {saving || verifying ? t('common.processing') : confirming ? t('tagBuilder.save') : t('tagBuilder.confirm')}
              {confirming ? <Check /> : <ArrowRight />}
            </Button>
          </footer>
        </>
      )}
    </div>
  );
}

function Review({ form }: { form: Draft }) {
  const { t } = useTranslation();
  const body = payload(form);
  const yearEnd = isYearEndType(form.type);
  const detailRows = [
    [t('tagBuilder.group'), t(`payTags.group_${form.group}`, { defaultValue: form.group })],
    [t('payTags.settlement'), t(`tagBuilder.types.${form.type}`)],
    [t('payTags.anchorOn'), yearEnd ? t(form.type === 'thirteenth' ? 'tagBuilder.yearEnd.official' : 'tagBuilder.yearEnd.confirmed')
      : t(`tagBuilder.anchors.${form.anchorType ?? 'legacy'}`)],
  ];
  if (body.installments) {
    body.installments.forEach((row, i) => {
      detailRows.push([`${t('tagBuilder.payment', { n: i + 1 })} · ${t('tagBuilder.offset', { n: row.monthsAfterAnchor })}`,
        `${moneyText(row.amount)} ${form.currency}`]);
    });
  } else if (form.multiple) {
    form.rates.forEach((rate, i) => detailRows.push([
      yearEnd ? t('tagBuilder.yearEnd.year', { n: i + 1 }) : rate.label.trim(), `${moneyText(rate.amount)} ${form.currency}`,
    ]));
  } else if (!yearEnd) {
    detailRows.push([t('payTags.amount'), `${moneyText(body.amount)} ${form.currency}`]);
  }
  return (
    <>
      {body.description && <p className={`whitespace-pre-wrap break-words text-sm ${textBody}`}>{body.description}</p>}
      <dl className="divide-y divide-[#2a3040] text-sm">
        {detailRows.map(([label, value], i) => (
          <div key={i} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
            <dt className={`min-w-0 break-words ${textSubtle}`}>{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {!yearEnd && <p className={`text-xs ${textBody}`}>{t(form.anchorType === 'HIRE' ? 'tagBuilder.hireHint' : 'payTags.anchorHint')}</p>}
    </>
  );
}
