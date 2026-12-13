import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { PERMISSION } from '@/constants/api-endpoints';
import { cardClass, textSubtle } from '@/constants/theme';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import {
  computePayTagPayroll,
  indexToPeriod,
  payTagEvents,
  periodToIndex,
  type ScheduleTag,
} from '@/lib/pay-tag-schedule';
import { createPayTag, deletePayTag, fetchPayTags, updatePayTag, type PayTagInput } from '@/services/pay-tag.service';
import { PayTagBulkDialog } from '@/pages/pay-tags/pay-tag-bulk-dialog';
import { useAuthStore } from '@/stores/auth-store';
import type { PayTag, PayTagCadence, PayTagKind, PayTagSettlement } from '@/types/api';

interface InstallmentDraft {
  monthsAfterAnchor: string;
  amount: string;
}

interface TagForm {
  name: string;
  description: string;
  amount: string;
  kind: PayTagKind;
  cadence: PayTagCadence;
  settlement: PayTagSettlement;
  applyCutoff: boolean;
  startAfterMonths: string;
  halfIfAfterCutoff: boolean;
  installments: InstallmentDraft[];
}

const RELOCATION_SPLIT: InstallmentDraft[] = [
  { monthsAfterAnchor: '1', amount: '' },
  { monthsAfterAnchor: '4', amount: '' },
];

const EMPTY: TagForm = {
  name: '',
  description: '',
  amount: '',
  kind: 'TEMPORARY',
  cadence: 'MONTHLY',
  settlement: 'STANDARD',
  applyCutoff: true,
  startAfterMonths: '0',
  halfIfAfterCutoff: false,
  installments: RELOCATION_SPLIT,
};

const MONEY = /^\d{1,15}(\.\d{1,4})?$/;

function toPayload(form: TagForm): PayTagInput | null {
  if (!form.name.trim()) return null;
  const startAfterMonths = Number(form.startAfterMonths);
  if (form.cadence !== 'INSTALLMENTS') {
    if (!MONEY.test(form.amount.trim())) return null;
    if (form.cadence === 'MONTHLY' && form.settlement !== 'MEAL') {
      if (!Number.isInteger(startAfterMonths) || startAfterMonths < 0 || startAfterMonths > 120) return null;
    }
    return {
      name: form.name.trim(),
      description: form.description.trim(),
      amount: form.amount.trim(),
      kind: form.kind,
      cadence: form.cadence,
      settlement: form.cadence === 'MONTHLY' ? form.settlement : 'STANDARD',
      applyCutoff: form.applyCutoff,
      startAfterMonths: form.cadence === 'MONTHLY' && form.settlement !== 'MEAL' ? startAfterMonths : 0,
      halfIfAfterCutoff: form.cadence === 'ONCE' && form.halfIfAfterCutoff,
    };
  }
  const installments = form.installments.map((row) => ({
    monthsAfterAnchor: Number(row.monthsAfterAnchor),
    amount: row.amount.trim(),
  }));
  if (
    installments.length === 0 ||
    installments.some(
      (row) => !Number.isInteger(row.monthsAfterAnchor) || row.monthsAfterAnchor < 0 || !MONEY.test(row.amount),
    )
  ) {
    return null;
  }
  return {
    name: form.name.trim(),
    description: form.description.trim(),
    kind: 'TEMPORARY',
    cadence: 'INSTALLMENTS',
    settlement: 'STANDARD',
    applyCutoff: form.applyCutoff,
    startAfterMonths: 0,
    halfIfAfterCutoff: false,
    installments,
  };
}

export function PayTagsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const canUpdate = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_UPDATE));
  const tags = useQuery({ queryKey: ['pay-tags'], queryFn: fetchPayTags });
  const [form, setForm] = useState<TagForm>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [bulkTag, setBulkTag] = useState<PayTag | null>(null);
  const [stepUp, setStepUp] = useState<null | { action: string; retry: () => void }>(null);

  const save = useMutation({
    mutationFn: () => {
      const body = toPayload(form);
      if (!body) throw new Error(t('payTags.installmentHint'));
      return editingId ? updatePayTag(editingId, body) : createPayTag(body);
    },
    onSuccess: () => {
      setForm(EMPTY);
      setEditingId(null);
      toast.success(t('payTags.saved'));
      void queryClient.invalidateQueries({ queryKey: ['pay-tags'] });
    },
    onError: (error) =>
      runOrStepUp(error, () =>
        setStepUp({ action: 'pay-tag:write', retry: () => save.mutate() }),
      ),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deletePayTag(id),
    onSuccess: () => {
      toast.success(t('payTags.deleted'));
      void queryClient.invalidateQueries({ queryKey: ['pay-tags'] });
    },
    onError: (error, id) =>
      runOrStepUp(error, () => setStepUp({ action: 'pay-tag:write', retry: () => remove.mutate(id) })),
  });

  const columns: Column<PayTag>[] = [
    { key: 'name', header: t('payTags.name'), render: (row) => row.name },
    { key: 'description', header: t('payTags.description'), render: (row) => row.description || '—' },
    { key: 'amount', header: t('payTags.amount'), render: (row) => moneyText(row.amount) },
    { key: 'kind', header: t('payTags.kind'), render: (row) => t(`payTags.kind_${row.kind}`) },
    {
      key: 'settlement',
      header: t('payTags.settlement'),
      render: (row) => t(`payTags.settlement_${row.settlement === 'MEAL' ? 'MEAL' : 'STANDARD'}`),
    },
    {
      key: 'cadence',
      header: t('payTags.cadence'),
      render: (row) =>
        row.cadence === 'INSTALLMENTS'
          ? (row.installments ?? [])
              .map((step) => `${step.monthsAfterAnchor}: ${moneyText(step.amount)}`)
              .join(' · ')
          : t(`payTags.cadence_${row.cadence}`),
    },
    {
      key: 'actions',
      header: t('common.actions'),
      sortable: false,
      render: (row) =>
        canUpdate ? (
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!row.enabled}
              onClick={() => setBulkTag(row)}
            >
              {t('payTags.bulk.open')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setEditingId(row.id);
                setForm({
                  name: row.name,
                  description: row.description ?? '',
                  amount: row.cadence === 'INSTALLMENTS' ? '' : (row.amount ?? ''),
                  kind: row.kind,
                  cadence: row.cadence,
                  settlement: row.settlement === 'MEAL' ? 'MEAL' : 'STANDARD',
                  applyCutoff: row.applyCutoff ?? row.cadence !== 'INSTALLMENTS',
                  startAfterMonths: String(row.startAfterMonths ?? 0),
                  halfIfAfterCutoff: row.halfIfAfterCutoff === true,
                  installments:
                    row.cadence === 'INSTALLMENTS'
                      ? (row.installments ?? []).map((step) => ({
                          monthsAfterAnchor: String(step.monthsAfterAnchor),
                          amount: step.amount,
                        }))
                      : RELOCATION_SPLIT,
                });
              }}
            >
              {t('common.edit')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={remove.isPending}
              onClick={() => remove.mutate(row.id)}
            >
              {t('common.delete')}
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <PageContainer>
      <PageHeader title={t('payTags.title')} description={t('payTags.hint')} />
      {canUpdate ? (
        <form
          className={`${cardClass} mb-4 grid gap-3 p-4 sm:grid-cols-2`}
          onSubmit={(event) => {
            event.preventDefault();
            if (!toPayload(form)) return;
            save.mutate();
          }}
        >
          <div className="space-y-1">
            <Label>{t('payTags.name')}</Label>
            <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label>{t('payTags.description')}</Label>
            <textarea
              value={form.description}
              maxLength={500}
              rows={2}
              className="flex w-full rounded-md border border-[#2a3040] bg-[#1a1e28] px-3 py-2 text-sm text-[#eef0f6] shadow-xs outline-none focus-visible:border-[#16a34a] focus-visible:ring-[3px] focus-visible:ring-[#16a34a]/50"
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </div>
          {form.cadence === 'INSTALLMENTS' ? (
            <div className="space-y-2 sm:col-span-2">
              <Label>{t('payTags.installmentMonths')}</Label>
              {form.installments.map((row, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[8rem_1fr_auto]">
                  <Input
                    inputMode="numeric"
                    value={row.monthsAfterAnchor}
                    aria-label={t('payTags.installmentMonths')}
                    onChange={(event) => {
                      const installments = form.installments.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, monthsAfterAnchor: event.target.value } : item,
                      );
                      setForm({ ...form, installments });
                    }}
                  />
                  <Input
                    inputMode="decimal"
                    value={row.amount}
                    aria-label={t('payTags.amount')}
                    onChange={(event) => {
                      const installments = form.installments.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, amount: event.target.value } : item,
                      );
                      setForm({ ...form, installments });
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={form.installments.length === 1}
                    onClick={() =>
                      setForm({
                        ...form,
                        installments: form.installments.filter((_, itemIndex) => itemIndex !== index),
                      })
                    }
                  >
                    {t('common.delete')}
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setForm({
                    ...form,
                    installments: [...form.installments, { monthsAfterAnchor: '', amount: '' }],
                  })
                }
              >
                {t('payTags.installmentAdd')}
              </Button>
              <p className={`text-xs ${textSubtle}`}>{t('payTags.installmentHint')}</p>
            </div>
          ) : (
            <div className="space-y-1">
              <Label>{t('payTags.amount')}</Label>
              <Input
                inputMode="decimal"
                value={form.amount}
                onChange={(event) => setForm({ ...form, amount: event.target.value })}
              />
            </div>
          )}
          <div className="space-y-1">
            <Label>{t('payTags.kind')}</Label>
            <Select
              value={form.cadence === 'INSTALLMENTS' ? 'TEMPORARY' : form.kind}
              disabled={form.cadence === 'INSTALLMENTS'}
              onChange={(event) => setForm({ ...form, kind: event.target.value as PayTagKind })}
            >
              <option value="TEMPORARY">{t('payTags.kind_TEMPORARY')}</option>
              <option value="PERMANENT">{t('payTags.kind_PERMANENT')}</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>{t('payTags.cadence')}</Label>
            <Select
              value={form.cadence}
              onChange={(event) => {
                const cadence = event.target.value as PayTagCadence;
                setForm({
                  ...form,
                  cadence,
                  kind: cadence === 'INSTALLMENTS' ? 'TEMPORARY' : form.kind,
                  settlement: cadence === 'MONTHLY' ? form.settlement : 'STANDARD',
                  applyCutoff: cadence !== 'INSTALLMENTS',
                  halfIfAfterCutoff: cadence === 'ONCE' ? form.halfIfAfterCutoff : false,
                });
              }}
            >
              <option value="MONTHLY">{t('payTags.cadence_MONTHLY')}</option>
              <option value="EVERY_6_MONTHS">{t('payTags.cadence_EVERY_6_MONTHS')}</option>
              <option value="INSTALLMENTS">{t('payTags.cadence_INSTALLMENTS')}</option>
              <option value="ONCE">{t('payTags.cadence_ONCE')}</option>
            </Select>
            <p className={`text-xs ${textSubtle}`}>{t(`payTags.cadenceHint_${form.cadence}`)}</p>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={form.settlement === 'MEAL' ? true : form.applyCutoff}
              disabled={form.settlement === 'MEAL'}
              onChange={(event) => setForm({ ...form, applyCutoff: event.target.checked })}
            />
            {t('payTags.applyCutoff')}
          </label>
          {form.cadence === 'MONTHLY' && form.settlement !== 'MEAL' ? (
            <div className="space-y-1">
              <Label>{t('payTags.startAfterMonths')}</Label>
              <Input
                inputMode="numeric"
                value={form.startAfterMonths}
                onChange={(event) => setForm({ ...form, startAfterMonths: event.target.value })}
              />
              <p className={`text-xs ${textSubtle}`}>{t('payTags.startAfterMonthsHint')}</p>
            </div>
          ) : null}
          {form.cadence === 'ONCE' ? (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={form.halfIfAfterCutoff}
                onChange={(event) => setForm({ ...form, halfIfAfterCutoff: event.target.checked })}
              />
              {t('payTags.halfIfAfterCutoff')}
            </label>
          ) : null}
          {form.cadence === 'MONTHLY' ? (
            <div className="space-y-1 sm:col-span-2">
              <Label>{t('payTags.settlement')}</Label>
              <Select
                value={form.settlement}
                onChange={(event) => setForm({ ...form, settlement: event.target.value as PayTagSettlement })}
              >
                <option value="STANDARD">{t('payTags.settlement_STANDARD')}</option>
                <option value="MEAL">{t('payTags.settlement_MEAL')}</option>
              </Select>
              <p className={`text-xs ${textSubtle}`}>{t('payTags.settlementHint')}</p>
            </div>
          ) : null}
          <TagExample form={form} />
          <div className="flex items-end gap-2 sm:col-span-2">
            <Button type="submit" disabled={save.isPending}>
              {editingId ? t('common.save') : t('payTags.create')}
            </Button>
            {editingId ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY);
                }}
              >
                {t('common.cancel')}
              </Button>
            ) : null}
            <p className={`text-xs ${textSubtle}`}>{t('payTags.anchorHint')}</p>
          </div>
        </form>
      ) : null}
      <DataTable columns={columns} data={tags.data?.items ?? []} loading={tags.isLoading} />
      <PayTagBulkDialog tag={bulkTag} onClose={() => setBulkTag(null)} />
      <StepUpDialog
        open={Boolean(stepUp)}
        action={stepUp?.action ?? ''}
        onClose={() => setStepUp(null)}
        onVerified={() => {
          const retry = stepUp?.retry;
          setStepUp(null);
          retry?.();
        }}
      />
    </PageContainer>
  );
}

function draftTag(form: TagForm): ScheduleTag | null {
  const meal = form.cadence === 'MONTHLY' && form.settlement === 'MEAL';
  const startAfterMonths = Number(form.startAfterMonths);
  if (form.cadence === 'INSTALLMENTS') {
    const installments = form.installments.map((row) => ({
      monthsAfterAnchor: Number(row.monthsAfterAnchor),
      amount: row.amount.trim(),
    }));
    if (
      installments.length === 0 ||
      installments.some(
        (row) => !Number.isInteger(row.monthsAfterAnchor) || row.monthsAfterAnchor < 0 || !MONEY.test(row.amount),
      )
    ) {
      return null;
    }
    const amount = installments.reduce((sum, row) => sum + Number(row.amount), 0);
    return {
      id: 'preview',
      name: 'preview',
      amount: String(amount),
      kind: 'TEMPORARY',
      cadence: 'INSTALLMENTS',
      applyCutoff: form.applyCutoff,
      enabled: true,
      installments,
    };
  }
  if (!MONEY.test(form.amount.trim())) return null;
  if (
    form.cadence === 'MONTHLY' &&
    !meal &&
    (!Number.isInteger(startAfterMonths) || startAfterMonths < 0 || startAfterMonths > 120)
  ) {
    return null;
  }
  return {
    id: 'preview',
    name: 'preview',
    amount: form.amount.trim(),
    kind: form.kind,
    cadence: form.cadence,
    settlement: meal ? 'MEAL' : 'STANDARD',
    applyCutoff: meal ? true : form.applyCutoff,
    startAfterMonths: meal ? 0 : startAfterMonths,
    halfIfAfterCutoff: form.cadence === 'ONCE' && form.halfIfAfterCutoff,
    enabled: true,
  };
}

function dayLabel(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${Number(match[3])}/${Number(match[2])}/${match[1]}`;
}

function periodLabel(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return period;
  return `${match[2]}/${match[1]}`;
}

function TagExample({ form }: { form: TagForm }) {
  const { t } = useTranslation();
  const tag = draftTag(form);
  const meal = form.cadence === 'MONTHLY' && form.settlement === 'MEAL';

  let rows: Array<{ when: string; pay: string }> = [];
  if (tag && meal) {
    rows = ['2026-12-01', '2026-12-10', '2026-12-20'].map((anchorOn) => {
      const bits = ['2026-12', '2027-01'].map((period) => {
        const line = computePayTagPayroll({
          period,
          assignments: [{ tagId: tag.id, anchorOn }],
          tags: [tag],
        }).allowanceLines[0];
        return line
          ? `${periodLabel(period)} · ${moneyText(line.amount)}${line.note ? ` · ${line.note}` : ''}`
          : `${periodLabel(period)} · ${t('payTags.exampleNone')}`;
      });
      return { when: dayLabel(anchorOn), pay: bits.join('  →  ') };
    });
  } else if (tag) {
    const until = periodToIndex('2028-12') ?? 0;
    const limit = tag.cadence === 'MONTHLY' ? 1 : tag.cadence === 'EVERY_6_MONTHS' ? 2 : 6;
    rows = ['2026-06-10', '2026-06-16'].map((anchorOn) => {
      const events = payTagEvents(tag, anchorOn, until).slice(0, limit);
      const parts = events.map((event) => `${periodLabel(indexToPeriod(event.index))} · ${moneyText(event.amount)}`);
      let tail = '';
      if (tag.cadence === 'MONTHLY') tail = ` · ${t('payTags.exampleThenMonthly')}`;
      if (tag.cadence === 'EVERY_6_MONTHS') tail = ` · ${t('payTags.exampleThenSix')}`;
      if (tag.kind === 'PERMANENT' && events.length > 0) tail = `${tail} · ${t('payTags.exampleStays')}`;
      return {
        when: dayLabel(anchorOn),
        pay: parts.length > 0 ? `${parts.join(', ')}${tail}` : t('payTags.exampleNone'),
      };
    });
  }

  return (
    <div className="space-y-2 rounded-md border border-[#2a3040] p-3 sm:col-span-2">
      <p className="text-xs font-medium text-[#eef0f6]">{t('payTags.exampleTitle')}</p>
      <p className={`text-xs ${textSubtle}`}>
        {meal ? t('payTags.exampleMealCaption') : t('payTags.exampleScheduleCaption')}
      </p>
      {rows.length === 0 ? (
        <p className={`text-xs ${textSubtle}`}>
          {t(form.cadence === 'INSTALLMENTS' ? 'payTags.exampleNeedSteps' : 'payTags.exampleNeedAmount')}
        </p>
      ) : (
        <div className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1 text-xs">
          <span className="text-[#9aa3b5]">{t('payTags.exampleWhen')}</span>
          <span className="text-[#9aa3b5]">{t('payTags.examplePay')}</span>
          {rows.map((row) => (
            <span key={row.when} className="contents">
              <span className="text-[#eef0f6]">{row.when}</span>
              <span className="text-[#eef0f6]">{row.pay}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function runOrStepUp(error: unknown, onStepUp: () => void) {
  const message = getApiErrorMessage(error);
  if (/xac thuc lai|xác thực lại/i.test(message)) {
    onStepUp();
    return;
  }
  toast.error(message);
}
