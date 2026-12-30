import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { EmployeeLink } from '@/components/shared/employee-link';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cardClass, textSubtle } from '@/constants/theme';
import { PERMISSION } from '@/constants/api-endpoints';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import {
  applyPendingSalarySync,
  dismissPendingSalarySync,
  fetchSalaryMatches,
} from '@/services/employee.service';
import { useAuthStore } from '@/stores/auth-store';
import type { SalaryMatchItem } from '@/types/api';

function runOrStepUp(error: unknown, onStepUp: () => void) {
  const message = getApiErrorMessage(error);
  if (/xac thuc lai|xác thực lại/i.test(message)) {
    onStepUp();
    return;
  }
  toast.error(message);
}

function salaryPair(current: string | null, form: string | null) {
  if (!form) return moneyText(current);
  return `${moneyText(current)} → ${moneyText(form)}`;
}

export function SalaryMatchesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const canUpdate = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_UPDATE));
  const [query, setQuery] = useState('');
  const [decision, setDecision] = useState<{ row: SalaryMatchItem; action: 'apply' | 'dismiss' } | null>(
    null,
  );
  const [reason, setReason] = useState('');
  const [stepUp, setStepUp] = useState<{ action: string; retry: () => void } | null>(null);

  const list = useQuery({
    queryKey: ['salary-matches'],
    queryFn: fetchSalaryMatches,
  });

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const items = list.data?.items ?? [];
    if (!needle) return items;
    return items.filter((item) =>
      [item.employeeCode, item.fullName, item.departmentCode, item.position]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    );
  }, [list.data?.items, query]);

  const decide = useMutation({
    mutationFn: () => {
      if (!decision) throw new Error('missing decision');
      return decision.action === 'apply'
        ? applyPendingSalarySync(decision.row.employeeId, reason.trim())
        : dismissPendingSalarySync(decision.row.employeeId, reason.trim());
    },
    onSuccess: () => {
      toast.success(t('employees.salarySyncDecided'));
      setDecision(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['salary-matches'] });
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      if (decision) {
        void queryClient.invalidateQueries({ queryKey: ['employee', decision.row.employeeId] });
        void queryClient.invalidateQueries({ queryKey: ['employee-changes', decision.row.employeeId] });
      }
    },
    onError: (error) =>
      runOrStepUp(error, () =>
        setStepUp({
          action: `employee:update:${decision?.row.employeeId ?? ''}`,
          retry: () => decide.mutate(),
        }),
      ),
  });

  const columns: Column<SalaryMatchItem>[] = useMemo(
    () => [
      {
        key: 'employeeCode',
        header: t('employees.code'),
        render: (row) => <EmployeeLink id={row.employeeId} code={row.employeeCode} />,
      },
      {
        key: 'fullName',
        header: t('employees.name'),
        render: (row) => row.fullName,
      },
      {
        key: 'position',
        header: t('salaryMatches.positionChange'),
        render: (row) =>
          row.positionAdjust
            ? `${row.positionAdjust.fromPosition || '—'} → ${row.positionAdjust.toPosition || '—'}`
            : row.position || '—',
      },
      {
        key: 'baseSalary',
        header: t('employees.baseSalary'),
        render: (row) => salaryPair(row.current.baseSalary, row.form.baseSalary),
      },
      {
        key: 'confirmedSalary',
        header: t('employees.confirmedSalary'),
        render: (row) =>
          row.form.confirmedSalary
            ? salaryPair(row.current.confirmedSalary, row.form.confirmedSalary)
            : moneyText(row.current.confirmedSalary),
      },
      {
        key: 'lock',
        header: t('salaryMatches.adjustedRange'),
        render: (row) =>
          row.positionAdjust?.baseSalaryBefore || row.positionAdjust?.baseSalaryAfter
            ? `${moneyText(row.positionAdjust.baseSalaryBefore)} → ${moneyText(row.positionAdjust.baseSalaryAfter)}`
            : '—',
      },
      {
        key: 'forms',
        header: t('larkForms.openLark'),
        sortable: false,
        render: (row) => (
          <div className="flex flex-wrap gap-2">
            {row.salaryFormUrl ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(event) => {
                  event.stopPropagation();
                  window.open(row.salaryFormUrl ?? '', '_blank', 'noopener,noreferrer');
                }}
              >
                <ExternalLink className="h-4 w-4" />
                {t('salaryMatches.openSalaryForm')}
              </Button>
            ) : null}
            {row.positionAdjust?.larkRecordUrl ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(event) => {
                  event.stopPropagation();
                  window.open(row.positionAdjust?.larkRecordUrl ?? '', '_blank', 'noopener,noreferrer');
                }}
              >
                <ExternalLink className="h-4 w-4" />
                {t('salaryMatches.openPositionForm')}
              </Button>
            ) : null}
          </div>
        ),
      },
      {
        key: 'actions',
        header: t('common.actions'),
        sortable: false,
        render: (row) =>
          canUpdate ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                onClick={(event) => {
                  event.stopPropagation();
                  setDecision({ row, action: 'apply' });
                  setReason('');
                }}
              >
                {t('employees.salarySyncApply')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={(event) => {
                  event.stopPropagation();
                  setDecision({ row, action: 'dismiss' });
                  setReason('');
                }}
              >
                {t('employees.salarySyncKeep')}
              </Button>
            </div>
          ) : (
            <span className={`text-xs ${textSubtle}`}>{t('employees.salarySyncNeedUpdate')}</span>
          ),
      },
    ],
    [canUpdate, t],
  );

  return (
    <PageContainer>
      <PageHeader title={t('salaryMatches.title')} description={t('salaryMatches.description')} />
      <div className={`${cardClass} mb-4 p-4`}>
        <Input
          className="max-w-xs"
          placeholder={t('salaryMatches.searchPlaceholder')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <DataTable
        columns={columns}
        data={rows}
        loading={list.isLoading}
        emptyMessage={t('salaryMatches.empty')}
      />
      <Dialog
        open={Boolean(decision)}
        title={
          decision?.action === 'apply' ? t('salaryMatches.applyTitle') : t('salaryMatches.dismissTitle')
        }
        onClose={() => {
          if (!decide.isPending) {
            setDecision(null);
            setReason('');
          }
        }}
      >
        <div className="space-y-3">
          {decision ? (
            <p className={`text-sm ${textSubtle}`}>
              {t(
                decision.action === 'apply' ? 'salaryMatches.applyHint' : 'salaryMatches.dismissHint',
                {
                  name: decision.row.fullName,
                  current: moneyText(decision.row.current.baseSalary),
                  form: moneyText(decision.row.form.baseSalary),
                },
              )}
            </p>
          ) : null}
          <div className="space-y-1">
            <Label>{t('common.reason')}</Label>
            <Input value={reason} onChange={(event) => setReason(event.target.value)} />
            <p className={`text-xs ${textSubtle}`}>{t('salaryMatches.reasonHint')}</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={decide.isPending}
              onClick={() => {
                setDecision(null);
                setReason('');
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={decide.isPending || reason.trim().length < 10}
              onClick={() => decide.mutate()}
            >
              {decision?.action === 'apply'
                ? t('employees.salarySyncApply')
                : t('employees.salarySyncKeep')}
            </Button>
          </div>
        </div>
      </Dialog>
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
