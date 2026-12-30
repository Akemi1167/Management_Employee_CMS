import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { PERMISSION } from '@/constants/api-endpoints';
import { cardClass, textSubtle } from '@/constants/theme';
import { getApiErrorMessage } from '@/lib/api-client';
import { fetchPayItemTypes } from '@/services/pay-item.service';
import {
  fetchPayrollPolicies,
  fetchPayrollPolicyDepartments,
  updatePayrollPolicyBindings,
} from '@/services/payroll-policy.service';
import { useAuthStore } from '@/stores/auth-store';
import type {
  PayrollPolicy,
  PayrollPolicyDepartmentBinding,
  PayrollPolicyDepartmentStats,
} from '@/types/api';

const MODES = ['ONLINE', 'OFFLINE'] as const;
type ProfileMode = (typeof MODES)[number];

function bindingKey(binding: PayrollPolicyDepartmentBinding) {
  return `${binding.departmentCode}::${binding.workMode}`;
}

function sameBindings(left: PayrollPolicyDepartmentBinding[], right: PayrollPolicyDepartmentBinding[]) {
  const keys = (rows: PayrollPolicyDepartmentBinding[]) => rows.map(bindingKey).sort();
  const a = keys(left);
  const b = keys(right);
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

function policyForMode(policies: PayrollPolicy[], departmentCode: string, mode: ProfileMode) {
  const specific = policies.find((policy) =>
    policy.departmentBindings.some(
      (row) => row.departmentCode === departmentCode && row.workMode === mode,
    ),
  );
  if (specific) return specific;
  return (
    policies.find((policy) =>
      policy.departmentBindings.some(
        (row) => row.departmentCode === departmentCode && row.workMode === 'ANY',
      ),
    ) ?? null
  );
}

/** Đổi chính sách của một nhóm Online/Offline. ANY cũ được tách để nhóm còn lại giữ nguyên. */
function planModeChange(
  policies: PayrollPolicy[],
  departmentCode: string,
  mode: ProfileMode,
  nextPolicyId: string | null,
) {
  const other: ProfileMode = mode === 'ONLINE' ? 'OFFLINE' : 'ONLINE';
  return policies
    .map((policy) => {
      const hadAny = policy.departmentBindings.some(
        (row) => row.departmentCode === departmentCode && row.workMode === 'ANY',
      );
      let bindings = policy.departmentBindings.filter(
        (row) =>
          row.departmentCode !== departmentCode ||
          (row.workMode !== mode && row.workMode !== 'ANY'),
      );
      if (
        hadAny &&
        !bindings.some((row) => row.departmentCode === departmentCode && row.workMode === other)
      ) {
        bindings = [...bindings, { departmentCode, workMode: other }];
      }
      if (
        policy.id === nextPolicyId &&
        !bindings.some((row) => row.departmentCode === departmentCode && row.workMode === mode)
      ) {
        bindings = [...bindings, { departmentCode, workMode: mode }];
      }
      return { id: policy.id, bindings };
    })
    .filter((row) => {
      const current = policies.find((policy) => policy.id === row.id);
      return current ? !sameBindings(current.departmentBindings, row.bindings) : false;
    })
    .sort((left, right) => Number(left.id === nextPolicyId) - Number(right.id === nextPolicyId));
}

export function PayrollPoliciesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission(PERMISSION.PAYITEM_WRITE));
  const policies = useQuery({ queryKey: ['payroll-policies'], queryFn: fetchPayrollPolicies });
  const departments = useQuery({
    queryKey: ['payroll-policy-departments'],
    queryFn: fetchPayrollPolicyDepartments,
  });
  const types = useQuery({ queryKey: ['pay-item-types'], queryFn: fetchPayItemTypes });
  const items = policies.data?.items ?? [];
  const [query, setQuery] = useState('');
  const [selectedCode, setSelectedCode] = useState('');

  const labelOf = useMemo(() => {
    const map = new Map((types.data?.items ?? []).map((type) => [type.code, type.label]));
    return (code: string) => map.get(code) || code;
  }, [types.data?.items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return (departments.data?.items ?? []).filter(
      (row) => !needle || row.departmentCode.includes(needle),
    );
  }, [departments.data?.items, query]);

  useEffect(() => {
    if (!selectedCode && filtered[0]) setSelectedCode(filtered[0].departmentCode);
  }, [filtered, selectedCode]);

  const selected = filtered.find((row) => row.departmentCode === selectedCode) ?? null;

  const save = useMutation({
    mutationFn: async (input: {
      departmentCode: string;
      mode: ProfileMode;
      policyId: string | null;
      policies: PayrollPolicy[];
    }) => {
      const planned = planModeChange(input.policies, input.departmentCode, input.mode, input.policyId);
      const done: Array<{ id: string; previous: PayrollPolicyDepartmentBinding[] }> = [];
      try {
        for (const row of planned) {
          const previous =
            input.policies.find((policy) => policy.id === row.id)?.departmentBindings ?? [];
          await updatePayrollPolicyBindings(row.id, row.bindings);
          done.push({ id: row.id, previous });
        }
      } catch (error) {
        for (const row of [...done].reverse()) {
          await updatePayrollPolicyBindings(row.id, row.previous).catch(() => undefined);
        }
        throw error;
      }
    },
    onSuccess: async () => {
      toast.success(t('payrollPolicies.saved'));
      await queryClient.invalidateQueries({ queryKey: ['payroll-policies'] });
      await queryClient.invalidateQueries({ queryKey: ['payroll-policy-departments'] });
      await queryClient.invalidateQueries({ queryKey: ['payroll-policy-resolve'] });
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  return (
    <PageContainer>
      <PageHeader title={t('payrollPolicies.title')} description={t('payrollPolicies.bindHint')} />
      {departments.isLoading || policies.isLoading ? (
        <p className={`text-sm ${textSubtle}`}>{t('common.loading')}</p>
      ) : departments.isError ? (
        <p className="text-sm text-[#f87171]">{getApiErrorMessage(departments.error)}</p>
      ) : policies.isError ? (
        <p className="text-sm text-[#f87171]">{getApiErrorMessage(policies.error)}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <div className={`${cardClass} p-3`}>
            <Input
              value={query}
              placeholder={t('payrollPolicies.search')}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="mt-3 max-h-[70vh] space-y-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className={`px-1 text-sm ${textSubtle}`}>{t('payrollPolicies.emptyDepartments')}</p>
              ) : (
                filtered.map((row) => (
                  <DepartmentButton
                    key={row.departmentCode}
                    row={row}
                    active={row.departmentCode === selected?.departmentCode}
                    policies={items}
                    onSelect={() => setSelectedCode(row.departmentCode)}
                  />
                ))
              )}
            </div>
          </div>

          {selected ? (
            <div className="grid gap-3 md:grid-cols-2">
              {MODES.map((mode) => (
                <ModeCard
                  key={mode}
                  departmentCode={selected.departmentCode}
                  mode={mode}
                  count={selected.byWorkMode[mode]}
                  policies={items}
                  canWrite={canWrite}
                  pending={save.isPending}
                  labelOf={labelOf}
                  onSave={(policyId) =>
                    save.mutate({
                      departmentCode: selected.departmentCode,
                      mode,
                      policyId,
                      policies: items,
                    })
                  }
                />
              ))}
              {selected.byWorkMode.UNKNOWN > 0 ? (
                <p className={`text-xs md:col-span-2 ${textSubtle}`}>
                  {t('payrollPolicies.unknownMode', { count: selected.byWorkMode.UNKNOWN })}
                </p>
              ) : null}
            </div>
          ) : (
            <p className={`text-sm ${textSubtle}`}>{t('payrollPolicies.selectDepartment')}</p>
          )}
        </div>
      )}
    </PageContainer>
  );
}

function DepartmentButton({
  row,
  active,
  policies,
  onSelect,
}: {
  row: PayrollPolicyDepartmentStats;
  active: boolean;
  policies: PayrollPolicy[];
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onSelect}
      className={
        active
          ? 'w-full rounded-lg bg-[#1c2030] px-3 py-2 text-left'
          : 'w-full rounded-lg px-3 py-2 text-left hover:bg-[#1a1e28]'
      }
    >
      <p className="truncate font-mono text-xs text-[#eef0f6]">{row.departmentCode}</p>
      {MODES.map((mode) => {
        const policy = policyForMode(policies, row.departmentCode, mode);
        return (
          <p key={mode} className={`truncate text-[11px] ${textSubtle}`}>
            {t(`workMode.${mode}`)} {row.byWorkMode[mode]} · {policy?.name ?? t('payrollPolicies.noneAttached')}
          </p>
        );
      })}
    </button>
  );
}

function ModeCard({
  departmentCode,
  mode,
  count,
  policies,
  canWrite,
  pending,
  labelOf,
  onSave,
}: {
  departmentCode: string;
  mode: ProfileMode;
  count: number;
  policies: PayrollPolicy[];
  canWrite: boolean;
  pending: boolean;
  labelOf: (code: string) => string;
  onSave: (policyId: string | null) => void;
}) {
  const { t } = useTranslation();
  const current = policyForMode(policies, departmentCode, mode);
  const [draftId, setDraftId] = useState(current?.id ?? '');
  const [openItems, setOpenItems] = useState(false);

  useEffect(() => {
    setDraftId(current?.id ?? '');
    setOpenItems(false);
  }, [current?.id, departmentCode, mode]);

  const draft = policies.find((policy) => policy.id === draftId) ?? null;
  const shown = draft ?? current;
  const enabledItems = (shown?.items ?? []).filter((item) => item.enabled);
  const preview = enabledItems.slice(0, 8);
  const changed = (draft?.id ?? '') !== (current?.id ?? '');
  const choices = policies.filter((policy) => policy.enabled || policy.id === current?.id);

  return (
    <section className={`${cardClass} p-4`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-[#eef0f6]">{t(`workMode.${mode}`)}</h2>
        <p className={`text-xs ${textSubtle}`}>{t('payrollPolicies.people', { count })}</p>
      </div>
      <div className="mt-3">
        <Label>{t('payrollPolicies.choosePolicy')}</Label>
        <Select
          className="mt-1"
          value={draftId}
          disabled={!canWrite || pending}
          onChange={(event) => setDraftId(event.target.value)}
        >
          <option value="">{t('payrollPolicies.noneAttached')}</option>
          {choices.map((policy) => (
            <option key={policy.id} value={policy.id}>
              {policy.name}
            </option>
          ))}
        </Select>
      </div>
      {shown ? (
        <>
          <p className={`mt-2 text-xs ${textSubtle}`}>
            {t('employees.overviewPolicyMeta', {
              cutoff: shown.cutoffDay,
              hours: shown.workHoursPerDay,
              source: shown.fx?.source ?? '—',
              payoutDay: shown.fx?.payoutDay ?? '—',
            })}
          </p>
          <button
            type="button"
            className="mt-2 text-xs text-[#4ade80]"
            onClick={() => setOpenItems((open) => !open)}
          >
            {t('payrollPolicies.itemsTitle', { count: enabledItems.length })}
          </button>
          {openItems ? (
            <ul className={`mt-2 space-y-1 text-xs ${textSubtle}`}>
              {preview.map((item) => (
                <li key={item.payItemTypeCode}>{labelOf(item.payItemTypeCode)}</li>
              ))}
              {enabledItems.length > preview.length ? (
                <li>{t('payrollPolicies.moreItems', { count: enabledItems.length - preview.length })}</li>
              ) : null}
              {enabledItems.length === 0 ? <li>{t('payrollPolicies.noItems')}</li> : null}
            </ul>
          ) : null}
        </>
      ) : (
        <p className={`mt-2 text-xs ${textSubtle}`}>{t('payrollPolicies.modeEmpty')}</p>
      )}
      {canWrite ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" disabled={!changed || pending} onClick={() => onSave(draftId || null)}>
            {draftId ? t('payrollPolicies.bind') : t('payrollPolicies.unbind')}
          </Button>
          {current && draftId ? (
            <Button type="button" variant="outline" disabled={pending} onClick={() => onSave(null)}>
              {t('payrollPolicies.unbind')}
            </Button>
          ) : null}
        </div>
      ) : (
        <p className={`mt-4 text-xs ${textSubtle}`}>{t('payrollPolicies.readOnly')}</p>
      )}
    </section>
  );
}
