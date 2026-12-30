import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { textSubtle } from '@/constants/theme';
import { downloadXlsx } from '@/lib/xlsx-workbook';
import { fetchEmployeeRosterDrift } from '@/services/employee.service';
import type { EmployeeRosterDriftItem, EmployeeRosterDriftKind } from '@/types/api';

const KINDS: EmployeeRosterDriftKind[] = [
  'CODE_MISMATCH',
  'ACTIVE_ON_LEAVERS',
  'ACTIVE_NOT_ON_EMPLOYEE_LIST',
  'ACTIVE_MISSING_BOTH',
  'ACTIVE_ON_BOTH_LISTS',
  'TERMINATED_ON_EMPLOYEE_LIST',
  'LEAVERS_IDENTITY_MISMATCH',
];

export function EmployeeRosterDriftBanner() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('');
  const drift = useQuery({
    queryKey: ['employee-roster-drift'],
    queryFn: () => fetchEmployeeRosterDrift(),
    staleTime: 60_000,
    retry: 1,
  });

  const refreshDrift = async () => {
    const report = await fetchEmployeeRosterDrift(true);
    queryClient.setQueryData(['employee-roster-drift'], report);
  };

  const items = drift.data?.items ?? [];
  const visible = useMemo(
    () => (kind ? items.filter((item) => item.kind === kind) : items),
    [items, kind],
  );

  if (drift.isError) {
    return (
      <div
        role="alert"
        className="mb-3 rounded-xl border border-[#fbbf24]/40 bg-[#fbbf24]/10 px-4 py-3 text-sm text-[#fbbf24]"
      >
        {t('employees.rosterDriftLoadError')}
      </div>
    );
  }

  if (!drift.data || items.length === 0) {
    return null;
  }

  const exportRows = () => {
    downloadXlsx(`canh-bao-lech-cms-lark.xlsx`, [
      {
        name: 'Danh sach',
        freezeRows: 1,
        autoFilterRow: 1,
        colWidths: [28, 16, 16, 16, 18, 22, 16, 28, 28, 70],
        rows: [
          [
            t('employees.rosterDriftKind'),
            t('employees.rosterDriftCmsCode'),
            t('employees.rosterDriftPreviousCode'),
            t('employees.rosterDriftNextCode'),
            t('employees.name'),
            t('employees.department'),
            t('common.status'),
            t('employees.rosterDriftPreviousSync'),
            t('employees.rosterDriftLaterSync'),
            t('employees.rosterDriftReason'),
          ],
          ...items.map((item) => [
            t(`employees.rosterDriftKinds.${item.kind}`),
            item.cmsCode,
            item.previousCode ?? '',
            item.nextCode ?? '',
            item.fullName,
            item.departmentCode,
            item.employmentStatus,
            syncLabel(item.previousSessionCode, item.previousSessionAt),
            syncLabel(item.laterSessionCode, item.laterSessionAt),
            item.reason,
          ]),
        ],
      },
    ]);
  };

  return (
    <>
      <div
        role="alert"
        className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fbbf24]/40 bg-[#fbbf24]/10 px-4 py-3"
      >
        <div className="flex min-w-0 items-start gap-2 text-sm text-[#fbbf24]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">
              {t('employees.rosterDriftTitle', { count: items.length })}
            </p>
            <p className={`mt-1 text-xs ${textSubtle}`}>
              {t('employees.rosterDriftSummary', {
                employeeList: drift.data.employeeListCount,
                leavers: drift.data.leaversListCount,
                cms: drift.data.cmsCount,
                codeMismatch: drift.data.counts.CODE_MISMATCH,
              })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
            {t('employees.rosterDriftOpen')}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={exportRows}>
            <Download className="h-4 w-4" />
            {t('employees.rosterDriftExport')}
          </Button>
        </div>
      </div>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('employees.rosterDriftDialogTitle')}
        className="max-w-6xl"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={drift.isFetching}
              onClick={() => {
                void refreshDrift();
              }}
            >
              <RefreshCw className="h-4 w-4" />
              {t('employees.rosterDriftRefresh')}
            </Button>
            <Button type="button" variant="outline" onClick={exportRows}>
              <Download className="h-4 w-4" />
              {t('employees.rosterDriftExport')}
            </Button>
            <Button type="button" onClick={() => setOpen(false)}>
              {t('common.close')}
            </Button>
          </>
        }
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Select
            className="w-[280px]"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            aria-label={t('employees.rosterDriftKind')}
          >
            <option value="">{t('common.all')}</option>
            {KINDS.map((value) => (
              <option key={value} value={value}>
                {t(`employees.rosterDriftKinds.${value}`)} ({drift.data.counts[value]})
              </option>
            ))}
          </Select>
          <p className={`text-xs ${textSubtle}`}>{t('employees.rosterDriftCodeHint')}</p>
        </div>
        <div className="overflow-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-[#4ade80]">
              <tr>
                <th className="px-2 py-2">{t('employees.rosterDriftKind')}</th>
                <th className="px-2 py-2">{t('employees.rosterDriftCmsCode')}</th>
                <th className="px-2 py-2">{t('employees.rosterDriftPreviousCode')}</th>
                <th className="px-2 py-2">{t('employees.rosterDriftNextCode')}</th>
                <th className="px-2 py-2">{t('employees.name')}</th>
                <th className="px-2 py-2">{t('employees.rosterDriftPreviousSync')}</th>
                <th className="px-2 py-2">{t('employees.rosterDriftLaterSync')}</th>
                <th className="px-2 py-2">{t('employees.rosterDriftReason')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <DriftRow key={`${item.kind}-${item.employeeId}-${item.cmsCode}`} item={item} />
              ))}
            </tbody>
          </table>
        </div>
      </Dialog>
    </>
  );
}

function DriftRow({ item }: { item: EmployeeRosterDriftItem }) {
  const { t } = useTranslation();
  return (
    <tr className="border-t border-[#2a3040] align-top">
      <td className="px-2 py-2 text-[#fbbf24]">{t(`employees.rosterDriftKinds.${item.kind}`)}</td>
      <td className="px-2 py-2 font-mono">{item.cmsCode}</td>
      <td className="px-2 py-2 font-mono">{item.previousCode ?? '—'}</td>
      <td className="px-2 py-2 font-mono">{item.nextCode ?? '—'}</td>
      <td className="px-2 py-2">{item.fullName}</td>
      <td className="px-2 py-2 text-xs">{syncLabel(item.previousSessionCode, item.previousSessionAt)}</td>
      <td className="px-2 py-2 text-xs">{syncLabel(item.laterSessionCode, item.laterSessionAt)}</td>
      <td className="max-w-xl px-2 py-2 text-xs leading-relaxed text-[#b8bfd0]">{item.reason}</td>
    </tr>
  );
}

function syncLabel(code: string | null, at: string | null) {
  if (!code && !at) return '—';
  if (!at) return code ?? '—';
  return `${code ?? ''} ${at.replace('T', ' ').slice(0, 19)}`.trim();
}
