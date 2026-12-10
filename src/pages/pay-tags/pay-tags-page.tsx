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
  installments: RELOCATION_SPLIT,
};

const MONEY = /^\d{1,15}(\.\d{1,4})?$/;

function toPayload(form: TagForm): PayTagInput | null {
  if (!form.name.trim()) return null;
  if (form.cadence !== 'INSTALLMENTS') {
    if (!MONEY.test(form.amount.trim())) return null;
    return {
      name: form.name.trim(),
      description: form.description.trim(),
      amount: form.amount.trim(),
      kind: form.kind,
      cadence: form.cadence,
      settlement: form.cadence === 'MONTHLY' ? form.settlement : 'STANDARD',
    };
  }
  const installments = form.installments.map((row) => ({
    monthsAfterAnchor: Number(row.monthsAfterAnchor),
    amount: row.amount.trim(),
  }));
  if (
    installments.length === 0 ||
    installments.some(
      (row) => !Number.isInteger(row.monthsAfterAnchor) || row.monthsAfterAnchor < 1 || !MONEY.test(row.amount),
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
                });
              }}
            >
              <option value="MONTHLY">{t('payTags.cadence_MONTHLY')}</option>
              <option value="EVERY_6_MONTHS">{t('payTags.cadence_EVERY_6_MONTHS')}</option>
              <option value="INSTALLMENTS">{t('payTags.cadence_INSTALLMENTS')}</option>
            </Select>
          </div>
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

function runOrStepUp(error: unknown, onStepUp: () => void) {
  const message = getApiErrorMessage(error);
  if (/xac thuc lai|xác thực lại/i.test(message)) {
    onStepUp();
    return;
  }
  toast.error(message);
}
