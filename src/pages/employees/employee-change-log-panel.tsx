import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { DataTable, type Column } from '@/components/shared/data-table';
import { cardClass, textSubtle } from '@/constants/theme';
import { auditActionLabel } from '@/lib/audit-display';
import { formatDate, formatDay } from '@/lib/period';
import { fetchEmployeeChanges } from '@/services/employee.service';
import type { EmployeeChangeLogItem } from '@/types/api';

const PAGE_SIZE = 20;
const DAY_FIELDS = new Set(['hiredAt', 'terminatedAt', 'anchorOn', 'endedOn']);
const MONEY_FIELDS = new Set(['baseSalary', 'probationSalary', 'confirmedSalary', 'raiseMax']);

export function EmployeeChangeLogPanel({ employeeId }: { employeeId: string }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['employee-changes', employeeId, page],
    queryFn: () => fetchEmployeeChanges(employeeId, { page, pageSize: PAGE_SIZE }),
    enabled: Boolean(employeeId),
  });

  const columns: Column<EmployeeChangeLogItem>[] = [
    {
      key: 'occurredAt',
      header: t('audit.occurredAt'),
      render: (row) => formatDate(row.occurredAt),
    },
    {
      key: 'actor',
      header: t('employees.changeLogActor'),
      render: (row) => actorText(t, row.actor),
    },
    {
      key: 'action',
      header: t('audit.action'),
      render: (row) => (
        <div>
          <div>{auditActionLabel(t, row.action)}</div>
          <div className={`text-xs ${textSubtle}`}>{sourceText(t, row.source)}</div>
        </div>
      ),
    },
    {
      key: 'changes',
      header: t('employees.changeLogWhat'),
      render: (row) => {
        if (row.changes.length === 0) {
          return <span className={textSubtle}>{row.reason || '—'}</span>;
        }
        const snapshotOnly = row.changes.length > 3 && row.changes.every((change) => change.before == null);
        return (
          <ul className="space-y-1">
            {snapshotOnly ? (
              <li className={`text-xs ${textSubtle}`}>{t('employees.changeLogSnapshot')}</li>
            ) : null}
            {row.changes.map((change) => (
              <li key={`${row.id}-${change.field}`}>
                <span className="font-medium text-[#eef0f6]">{fieldLabel(t, change.field)}</span>
                {': '}
                {snapshotOnly ? (
                  <span>{formatChangeValue(t, change.field, change.after)}</span>
                ) : (
                  <>
                    <span className={textSubtle}>{formatChangeValue(t, change.field, change.before)}</span>
                    {' → '}
                    <span>{formatChangeValue(t, change.field, change.after)}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        );
      },
    },
    {
      key: 'reason',
      header: t('common.reason'),
      render: (row) => row.reason || '—',
    },
  ];

  return (
    <div className={`${cardClass} overflow-hidden`}>
      <div className="border-b border-[#2a3040] px-5 py-4">
        <h2 className="text-sm font-semibold text-[#eef0f6]">{t('employees.changeLogTitle')}</h2>
        <p className={`mt-1.5 text-sm ${textSubtle}`}>{t('employees.changeLogHint')}</p>
      </div>
      <DataTable
        columns={columns}
        data={query.data?.items ?? []}
        loading={query.isLoading}
        emptyMessage={query.isError ? t('employees.changeLogError') : t('employees.changeLogEmpty')}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: query.data?.total ?? 0,
          onPageChange: setPage,
        }}
      />
    </div>
  );
}

function actorText(t: (key: string, options?: { defaultValue?: string }) => string, actor: string | null) {
  if (actor === 'lark-scheduler') return t('employees.changeLogLarkRoster');
  if (actor === 'lark-pay-item-scheduler') return t('employees.changeLogLarkSalary');
  return actor?.trim() || t('audit.unknownActor');
}

function sourceText(
  t: (key: string, options?: { defaultValue?: string }) => string,
  source: EmployeeChangeLogItem['source'],
) {
  if (source === 'lark_sync') return t('employees.changeLogSourceSync');
  if (source === 'lark_salary') return t('employees.changeLogSourceSalary');
  if (source === 'lark_position') return t('employees.changeLogSourcePosition');
  return t('employees.changeLogSourceCms');
}

function fieldLabel(t: (key: string, options?: { defaultValue?: string }) => string, field: string) {
  return t(`employees.changeFields.${field}`, { defaultValue: field });
}

function formatChangeValue(
  t: (key: string, options?: { defaultValue?: string }) => string,
  field: string,
  value: string | null,
) {
  if (value == null || value === '') return '—';
  if (DAY_FIELDS.has(field)) return formatDay(value);
  if (field === 'employmentStatus') return t(`employment.${value}`, { defaultValue: value });
  if (field === 'payrollProcess') return t(`payrollProcess.${value}`, { defaultValue: value });
  if (field === 'workMode') return t(`workMode.${value}`, { defaultValue: value });
  if (MONEY_FIELDS.has(field)) {
    const amount = Number(value);
    return Number.isFinite(amount) ? amount.toLocaleString('vi-VN') : value;
  }
  if (value === 'true') return t('common.yes');
  if (value === 'false') return t('common.no');
  return value;
}
