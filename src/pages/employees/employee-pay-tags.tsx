import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { PERMISSION } from '@/constants/api-endpoints';
import { textSubtle } from '@/constants/theme';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import { currentPeriod, formatDay } from '@/lib/period';
import { computePayTagPayroll, isMealPayTag, nextPayTagPeriod } from '@/lib/pay-tag-schedule';
import {
  assignEmployeePayTag,
  endEmployeePayTag,
  fetchPayTags,
  installmentPayDate,
  unassignEmployeePayTag,
} from '@/services/pay-tag.service';
import { useAuthStore } from '@/stores/auth-store';
import type { Employee } from '@/types/api';

export function EmployeePayTags({ employee }: { employee: Employee }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const canUpdate = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_UPDATE));
  const tags = useQuery({ queryKey: ['pay-tags'], queryFn: fetchPayTags });
  const [tagId, setTagId] = useState('');
  const [rateKey, setRateKey] = useState('');
  const [anchorOn, setAnchorOn] = useState('');
  const [stepUp, setStepUp] = useState<null | { action: string; retry: () => void }>(null);
  const catalog = tags.data?.items ?? [];
  const assigned = employee.payTagAssignments ?? [];
  const capReached = computePayTagPayroll({
    period: currentPeriod(),
    assignments: assigned,
    tags: catalog,
    terminatedAt: employee.terminatedAt,
    baseSalary: employee.baseSalary ? Number(employee.baseSalary) : null,
    raiseMax: employee.raiseMax ? Number(employee.raiseMax) : null,
  }).capReached;
  const selected = catalog.find((item) => item.id === tagId);
  const rates = selected?.rates ?? [];
  const needsRate = rates.length > 0;
  const selectedInstallments =
    selected?.cadence === 'INSTALLMENTS' && /^\d{4}-\d{2}-\d{2}$/.test(anchorOn)
      ? (selected.installments ?? [])
      : null;

  const assign = useMutation({
    mutationFn: () => assignEmployeePayTag(employee.id, tagId, anchorOn, needsRate ? rateKey : undefined),
    onSuccess: () => {
      setTagId('');
      setRateKey('');
      setAnchorOn('');
      toast.success(t('payTags.assigned'));
      void queryClient.invalidateQueries({ queryKey: ['employee', employee.id] });
    },
    onError: (error) =>
      runOrStepUp(error, () =>
        setStepUp({ action: `employee:pay-tag:${employee.id}`, retry: () => assign.mutate() }),
      ),
  });

  const endMeal = useMutation({
    mutationFn: (input: { tagId: string; endedOn: string }) =>
      endEmployeePayTag(employee.id, input.tagId, input.endedOn),
    onSuccess: () => {
      toast.success(t('payTags.mealEnded'));
      void queryClient.invalidateQueries({ queryKey: ['employee', employee.id] });
    },
    onError: (error, input) =>
      runOrStepUp(error, () =>
        setStepUp({
          action: `employee:pay-tag:${employee.id}`,
          retry: () => endMeal.mutate(input),
        }),
      ),
  });

  const unassign = useMutation({
    mutationFn: (id: string) => unassignEmployeePayTag(employee.id, id),
    onSuccess: () => {
      toast.success(t('payTags.unassigned'));
      void queryClient.invalidateQueries({ queryKey: ['employee', employee.id] });
    },
    onError: (error, id) =>
      runOrStepUp(error, () =>
        setStepUp({
          action: `employee:pay-tag:${employee.id}`,
          retry: () => unassign.mutate(id),
        }),
      ),
  });

  return (
    <div className="mb-4 space-y-3 rounded-lg border border-[#2a3040] p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#eef0f6]">{t('payTags.assignedTitle')}</h3>
        <Link to="/pay-tags" className="text-xs text-[#4ade80] hover:underline">
          {t('payTags.manage')}
        </Link>
      </div>
      <p className={`text-xs ${textSubtle}`}>{t('payTags.assignedHint')}</p>
      {assigned.length === 0 ? (
        <p className={`text-sm ${textSubtle}`}>{t('payTags.none')}</p>
      ) : (
        <ul className="space-y-2">
          {assigned.map((row) => {
            const tag = catalog.find((item) => item.id === row.tagId);
            const rate = tag?.rates?.find((item) => item.key === row.rateKey);
            const shownAmount = rate?.amount ?? tag?.amount;
            return (
              <li key={row.tagId} className="space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {tag?.name ?? row.tagId}
                  {tag?.description ? ` — ${tag.description}` : ''}
                  {tag?.cadence === 'INSTALLMENTS' ? (
                    <span className="mt-1 block text-xs text-[#9aa3b5]">
                      {(tag.installments ?? []).map((step) => {
                        const payOn = installmentPayDate(row.anchorOn, step.monthsAfterAnchor, tag?.applyCutoff === true);
                        return `${payOn ? formatDay(payOn) : step.monthsAfterAnchor} · ${moneyText(step.amount)}`;
                      }).join(' · ')}
                    </span>
                  ) : tag ? (
                    ` · ${rate ? `${rate.label} · ` : ''}${moneyText(shownAmount)} · ${t(`payTags.kind_${tag.kind}`)} · ${t(`payTags.cadence_${tag.cadence}`)} · ${t('payTags.anchorOn')} ${row.anchorOn}`
                  ) : (
                    ` · ${t('payTags.anchorOn')} ${row.anchorOn}`
                  )}
                  {tag ? (
                    <span className="mt-1 block text-xs text-[#9aa3b5]">
                      {t('payTags.nextDue')}:{' '}
                      {tag.kind === 'PERMANENT' && capReached
                        ? t('payTags.capReached')
                        : (nextPayTagPeriod(tag, row.anchorOn, currentPeriod()) ?? t('payTags.nextDueNone'))}
                    </span>
                  ) : null}
                </span>
                {canUpdate ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={unassign.isPending}
                    onClick={() => unassign.mutate(row.tagId)}
                  >
                    {t('payTags.unassign')}
                  </Button>
                ) : null}
                </div>
                {tag && isMealPayTag(tag) ? (
                  <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const endedOn = String(new FormData(event.currentTarget).get('endedOn') ?? '');
                      if (endedOn && !/^\d{4}-\d{2}-\d{2}$/.test(endedOn)) return;
                      endMeal.mutate({ tagId: row.tagId, endedOn });
                    }}
                  >
                    <div className="space-y-1">
                      <Label>{t('payTags.mealEnd')}</Label>
                      <Input
                        name="endedOn"
                        type="date"
                        defaultValue={row.endedOn ?? ''}
                        key={row.endedOn ?? 'open'}
                        disabled={!canUpdate}
                      />
                    </div>
                    {canUpdate ? (
                      <Button type="submit" size="sm" variant="outline" disabled={endMeal.isPending}>
                        {t('payTags.mealEndSave')}
                      </Button>
                    ) : null}
                    {canUpdate && row.endedOn ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={endMeal.isPending}
                        onClick={() => endMeal.mutate({ tagId: row.tagId, endedOn: '' })}
                      >
                        {t('payTags.mealEndClear')}
                      </Button>
                    ) : null}
                    <p className={`basis-full text-xs ${textSubtle}`}>{t('payTags.mealHint')}</p>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canUpdate ? (
        <form
          className="grid gap-2 sm:grid-cols-[1fr_10rem_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            if (!tagId || !/^\d{4}-\d{2}-\d{2}$/.test(anchorOn)) return;
            if (needsRate && !rateKey) return;
            assign.mutate();
          }}
        >
          <div className="space-y-1 sm:col-span-full">
            <Label>{t('payTags.name')}</Label>
            <Select
              value={tagId}
              onChange={(event) => {
                setTagId(event.target.value);
                setRateKey('');
              }}
              placeholder={t('payTags.pick')}
            >
              {tagGroups(catalog.filter((tag) => tag.enabled && !assigned.some((row) => row.tagId === tag.id))).map(
                (group) => (
                  <optgroup key={group.id} label={t(`payTags.group_${group.id}`)}>
                    {group.tags.map((tag) => (
                      <option key={tag.id} value={tag.id}>
                        {tag.name}
                      </option>
                    ))}
                  </optgroup>
                ),
              )}
            </Select>
            {selected?.description ? <p className={`text-xs ${textSubtle}`}>{selected.description}</p> : null}
          </div>
          {needsRate ? (
            <div className="space-y-1 sm:col-span-full">
              <Label>{t('payTags.rate')}</Label>
              <Select value={rateKey} onChange={(event) => setRateKey(event.target.value)} placeholder={t('payTags.ratePick')}>
                {rates.map((rate) => (
                  <option key={rate.key} value={rate.key}>
                    {rate.label} · {moneyText(rate.amount)}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          <div className="space-y-1">
            <Label>{t('payTags.anchorOn')}</Label>
            <Input type="date" value={anchorOn} onChange={(event) => setAnchorOn(event.target.value)} required />
          </div>
          <Button type="submit" size="sm" disabled={assign.isPending || !tagId || !anchorOn || (needsRate && !rateKey)}>
            {t('payTags.assign')}
          </Button>
        </form>
      ) : null}
      {canUpdate && selectedInstallments ? (
        <p className={`text-xs ${textSubtle}`}>
          {selectedInstallments
            .map((step) => {
              const payOn = installmentPayDate(anchorOn, step.monthsAfterAnchor, selected?.applyCutoff === true);
              return `${payOn ? formatDay(payOn) : ''} · ${moneyText(step.amount)}`;
            })
            .join(' · ')}
        </p>
      ) : null}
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
    </div>
  );
}

const TAG_GROUPS = ['MEAL', 'SALARY', 'LEAVE', 'RELOCATION', 'BONUS', 'LIVING', 'OTHER'] as const;

function tagGroups<T extends { group?: string }>(tags: T[]) {
  return TAG_GROUPS.map((id) => ({
    id,
    tags: tags.filter((tag) => (tag.group && TAG_GROUPS.includes(tag.group as (typeof TAG_GROUPS)[number]) ? tag.group : 'OTHER') === id),
  })).filter((group) => group.tags.length > 0);
}

function runOrStepUp(error: unknown, onStepUp: () => void) {
  const message = getApiErrorMessage(error);
  if (/xac thuc lai|xác thực lại/i.test(message)) {
    onStepUp();
    return;
  }
  toast.error(message);
}
