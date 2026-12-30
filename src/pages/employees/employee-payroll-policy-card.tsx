import { useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PERMISSION } from '@/constants/api-endpoints';
import { cardClass, textSubtle } from '@/constants/theme';
import { useAuthStore } from '@/stores/auth-store';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import { fetchPayItemTypes } from '@/services/pay-item.service';
import { resolvePayrollPolicy } from '@/services/payroll-policy.service';
import type { PayrollPolicyItem, PayrollPolicyItemGroup } from '@/types/api';

const GROUP_ORDER: PayrollPolicyItemGroup[] = ['SALARY', 'BENEFIT', 'RELOCATION', 'DEDUCTION'];

function rateText(amount: string, currency: string | null | undefined) {
  if ((currency ?? 'VND') === 'PCT') return `${amount}%`;
  const money = moneyText(amount);
  if (currency && currency !== 'VND') return `${money} ${currency}`;
  return money;
}

function itemAmounts(item: PayrollPolicyItem): string[] {
  if (item.rateTable && item.rateTable.length > 0) {
    return item.rateTable.map((row) => `${row.label || row.key}: ${rateText(row.amount, row.currency)}`);
  }
  if (item.rateAmount) return [rateText(item.rateAmount, item.rateCurrency)];
  if (item.capAmount) return [rateText(item.capAmount, item.capCurrency)];
  return [];
}

function PolicyTip({
  label,
  children,
  align = 'right',
}: {
  label: ReactNode;
  children: ReactNode;
  align?: 'left' | 'right';
}) {
  return (
    <span className="group relative inline-flex max-w-full">
      <button
        type="button"
        className="max-w-full truncate text-left text-xs text-[#9aa3b5] underline decoration-dotted underline-offset-2 hover:text-[#eef0f6]"
      >
        {label}
      </button>
      <span
        className={`absolute top-full z-20 mt-1 hidden max-h-64 w-max max-w-[min(28rem,calc(100vw-3rem))] overflow-auto rounded-md border border-[#2a3040] bg-[#0e1016] px-3 py-2 text-left text-xs text-[#eef0f6] shadow-lg group-hover:block group-focus-within:block ${
          align === 'right' ? 'right-0' : 'left-0'
        }`}
      >
        {children}
      </span>
    </span>
  );
}

export function EmployeePayrollPolicyCard({ employeeId }: { employeeId: string }) {
  const allowed = useAuthStore((s) => s.hasPermission(PERMISSION.PAYITEM_READ));
  return allowed ? <PolicyCard employeeId={employeeId} /> : null;
}

function PolicyCard({ employeeId }: { employeeId: string }) {
  const { t } = useTranslation();
  const policyQuery = useQuery({
    queryKey: ['payroll-policy-resolve', employeeId],
    queryFn: () => resolvePayrollPolicy({ employeeId }),
    enabled: Boolean(employeeId),
    staleTime: 5 * 60_000,
  });
  const types = useQuery({
    queryKey: ['pay-item-types'],
    queryFn: fetchPayItemTypes,
    staleTime: 5 * 60_000,
  });
  const labelOf = useMemo(() => {
    const map = new Map((types.data?.items ?? []).map((type) => [type.code, type.label]));
    return (code: string) => map.get(code) ?? code;
  }, [types.data?.items]);

  const policy = policyQuery.data?.policy ?? null;
  const groups = useMemo(() => {
    const items = policy?.items ?? [];
    const known = new Set(GROUP_ORDER);
    const extra = items
      .map((item) => item.group)
      .filter((group) => !known.has(group));
    return [...GROUP_ORDER, ...extra].map((group) => ({
      group,
      items: items.filter((item) => item.group === group),
    })).filter((section) => section.items.length > 0);
  }, [policy?.items]);

  return (
    <div className={`${cardClass} border-[#4ade80]/25 p-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-[#eef0f6]" title={t('employees.overviewPolicyHint')}>
          {t('employees.payrollPolicy')}
        </h2>
        {policy ? (
          <p className={`text-xs ${textSubtle}`}>
            {t('employees.overviewPolicyMeta', {
              cutoff: policy.cutoffDay,
              hours: policy.workHoursPerDay,
              source: policy.fx?.source ?? '—',
              payoutDay: policy.fx?.payoutDay ?? '—',
            })}
          </p>
        ) : null}
      </div>
      {policyQuery.isLoading ? (
        <p className={`mt-3 text-sm ${textSubtle}`}>{t('common.loading')}</p>
      ) : policyQuery.isError ? (
        <p className="mt-3 text-sm text-[#f87171]">{getApiErrorMessage(policyQuery.error)}</p>
      ) : !policy ? (
        <p className={`mt-3 text-sm ${textSubtle}`}>{t('employees.payrollPolicyNone')}</p>
      ) : (
        <>
          <p className="mt-2 text-sm font-semibold text-[#eef0f6]">
            {policy.name}
            <span className={`ml-2 text-xs font-normal ${textSubtle}`}>
              {policy.code}
              {policyQuery.data?.workMode ? ` · ${t(`workMode.${policyQuery.data.workMode}`)}` : ''}
              {policyQuery.data?.departmentCode ? ` · ${policyQuery.data.departmentCode}` : ''}
            </span>
          </p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {groups.map((section) => (
              <div key={section.group}>
                <p className={`text-[11px] uppercase tracking-wide ${textSubtle}`}>
                  {t(`payrollPolicyGroup.${section.group}`, { defaultValue: section.group })}
                </p>
                <div className="mt-1 divide-y divide-[#2a3040]/70">
                  {section.items.map((item) => {
                    const amounts = itemAmounts(item);
                    const who = item.eligibilityKey
                      ? t(`payrollEligibility.${item.eligibilityKey}`, { defaultValue: item.eligibilityKey })
                      : '';
                    const milestone = item.milestoneMonths
                      ? t('employees.overviewPolicyMilestone', { months: item.milestoneMonths })
                      : '';
                    const cutoff =
                      item.cutoffMode && item.cutoffMode !== 'NONE'
                        ? t(`payrollCutoffMode.${item.cutoffMode}`)
                        : '';
                    const note = item.note ?? '';
                    const detailLines = [who, milestone, cutoff, note].filter(Boolean);
                    const summary =
                      amounts.length > 1
                        ? t('employees.overviewPolicyRates', { count: amounts.length })
                        : amounts.length === 1
                          ? amounts[0]
                          : t('employees.overviewPolicyFromForm');
                    const tipBody = (
                      <div className="space-y-1">
                        {amounts.length > 1
                          ? amounts.map((line) => <p key={line}>{line}</p>)
                          : amounts.length === 0
                            ? <p>{t('payrollPolicies.amountFromForm')}</p>
                            : null}
                        {detailLines.map((line) => (
                          <p key={line} className={textSubtle}>
                            {line}
                          </p>
                        ))}
                      </div>
                    );
                    const hasTip = amounts.length !== 1 || detailLines.length > 0;
                    return (
                      <div
                        key={item.payItemTypeCode}
                        className="flex items-center justify-between gap-3 py-1.5 text-sm"
                      >
                        <span className="min-w-0 truncate text-[#eef0f6]">
                          {labelOf(item.payItemTypeCode)}
                          {!item.enabled ? (
                            <span className={`ml-2 text-xs ${textSubtle}`}>{t('payrollPolicies.itemOff')}</span>
                          ) : null}
                        </span>
                        {hasTip ? (
                          <PolicyTip label={summary}>{tipBody}</PolicyTip>
                        ) : (
                          <span className="shrink-0 tabular-nums text-xs text-[#eef0f6]">{summary}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
