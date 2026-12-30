import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PERMISSION } from '@/constants/api-endpoints';
import { textSubtle } from '@/constants/theme';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import { currentPeriod, formatDay } from '@/lib/period';
import { computePayTagPayroll, isMealPayTag, nextPayTagPeriod } from '@/lib/pay-tag-schedule';
import { isYearEnd, YEAR_END_PERIOD } from '@/lib/year-end-pay';
import { anchorType, assignmentDayLabel } from '@/pages/pay-tags/assignment-model';
import {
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

  function invalidateAssignments() {
    void queryClient.invalidateQueries({ queryKey: ['employee', employee.id] });
    void queryClient.invalidateQueries({ queryKey: ['employee-changes', employee.id] });
    void queryClient.invalidateQueries({ queryKey: ['pay-tag-roster'] });
  }

  const endMeal = useMutation({
    mutationFn: (input: { tagId: string; endedOn: string }) =>
      endEmployeePayTag(employee.id, input.tagId, input.endedOn),
    onSuccess: () => {
      toast.success(t('payTags.mealEnded'));
      invalidateAssignments();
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
      invalidateAssignments();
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
            const annual = tag && isYearEnd(tag.settlement);
            const shownAmount = annual ? row.yearEndAmount : rate?.amount ?? tag?.amount;
            const anchorLabel = tag ? t(annual ? assignmentDayLabel(tag) : `tagBuilder.anchors.${anchorType(tag)}`) : t('payTags.anchorOn');
            return (
              <li key={row.tagId} className="space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {tag?.name ?? row.tagId}
                    {tag?.description ? ` — ${tag.description}` : ''}
                    {tag && tag.cadence !== 'INSTALLMENTS'
                      ? ` · ${rate ? `${rate.label} · ` : ''}${moneyText(shownAmount)} · ${t(`payTags.kind_${tag.kind}`)} · ${t(`payTags.cadence_${tag.cadence}`)}`
                      : null}
                    {` · ${anchorLabel} ${row.anchorOn}`}
                    {tag?.cadence === 'INSTALLMENTS' ? (
                      <span className="mt-1 block text-xs text-[#9aa3b5]">
                        {(tag.installments ?? []).map((step) => {
                          const payOn = installmentPayDate(row.anchorOn, step.monthsAfterAnchor, tag.applyCutoff === true);
                          return `${payOn ? formatDay(payOn) : step.monthsAfterAnchor} · ${moneyText(step.amount)}`;
                        }).join(' · ')}
                      </span>
                    ) : null}
                    {annual ? (
                      <span className="mt-1 block text-xs text-[#9aa3b5]">
                        {t('tagRows.period', { period: YEAR_END_PERIOD.split('-').reverse().join('/') })} · {t('tagRows.paidOn')}: 15/01/2027
                      </span>
                    ) : tag ? (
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
        <Button asChild size="sm">
          <Link to={`/department-tags?employeeId=${encodeURIComponent(employee.id)}`}>
            {t('nav.departmentTags')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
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

function runOrStepUp(error: unknown, onStepUp: () => void) {
  const message = getApiErrorMessage(error);
  if (/xac thuc lai|xác thực lại/i.test(message)) {
    onStepUp();
    return;
  }
  toast.error(message);
}
