import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Download, Eye } from 'lucide-react';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { EmployeeLink } from '@/components/shared/employee-link';
import { FilterField, FilterGrid } from '@/components/shared/filter-bar';
import { PeriodSelect } from '@/components/shared/period-select';
import { StatusBadge } from '@/components/shared/status-badge';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { cardClass } from '@/constants/theme';
import { PERMISSION } from '@/constants/api-endpoints';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import { ALL_PERIODS, periodFilterValue, previousPeriod } from '@/lib/period';
import { exportPeriodPayrollXlsx } from '@/lib/payroll-export';
import { fetchEmployee } from '@/services/employee.service';
import {
  fetchAttendance,
  fetchAttendanceRecord,
  fetchPayroll,
  fetchPayrollRecord,
  fetchPenalties,
  fetchPenaltyRecord,
  fetchPeriodPayrollFx,
  generatePeriodPayroll,
  patchAttendance,
  patchPayroll,
  patchPenalty,
  previewPeriodPayroll,
  savePeriodPayrollFx,
  type PeriodPayrollPreview,
} from '@/services/hr-records.service';
import { useAuthStore } from '@/stores/auth-store';
import { AttendanceGeneratePanel, PenaltyItemsList } from './attendance-generate-panel';
import type { AttendanceRecord, PayrollRecord, PenaltyRecord, WorkflowStatus } from '@/types/api';

const PAGE_SIZE = 20;
const WORKFLOW_FILTERS: WorkflowStatus[] = [
  'UPLOADED',
  'VALIDATED',
  'PENDING_APPROVAL',
  'APPROVED',
  'PUBLISHED',
  'REJECTED',
];

function compactFields(form: Record<string, string>) {
  return Object.fromEntries(Object.entries(form).filter(([, value]) => value.trim() !== ''));
}

const OBJECT_ID = /^[a-f0-9]{24}$/i;

function readableCode(code?: string | null) {
  if (!code || OBJECT_ID.test(code)) return null;
  return code;
}

type NamedEmployeeRow = {
  employeeId: string | null;
  employeeCode?: string | null;
  employeeName?: string | null;
};

function useEmployeeNames(rows: NamedEmployeeRow[]) {
  const canRead = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_READ));
  const missing = [
    ...new Set(
      rows
        .filter((row) => !row.employeeName?.trim() && row.employeeId)
        .map((row) => row.employeeId as string),
    ),
  ].sort();

  return useQuery({
    queryKey: ['employee-names', missing],
    enabled: canRead && missing.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const entries = await Promise.all(
        missing.map(async (id) => {
          try {
            const employee = await fetchEmployee(id);
            return [id, employee.fullName] as const;
          } catch {
            return [id, null] as const;
          }
        }),
      );
      return new Map(entries);
    },
  });
}

function employeeDisplayName(
  row: NamedEmployeeRow,
  names: Map<string, string | null> | undefined,
  loading: boolean,
) {
  const fromRecord = row.employeeName?.trim();
  const fromDirectory = row.employeeId ? names?.get(row.employeeId)?.trim() : '';
  const code = readableCode(row.employeeCode);
  return fromRecord || fromDirectory || (loading ? '…' : code || '—');
}

function FilterBar() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const employeeId = searchParams.get('employeeId') ?? '';
  const period = periodFilterValue(searchParams.get('period'), employeeId ? '' : previousPeriod());
  const source = searchParams.get('source') ?? 'staging';
  const status = searchParams.get('status') ?? '';
  const importSessionId = searchParams.get('importSessionId') ?? '';

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    setSearchParams(next);
  };

  return (
    <div className={`${cardClass} mb-4 p-4`}>
      <FilterGrid>
        <FilterField label={t('common.period')}>
          <PeriodSelect allowAll value={period} onChange={(value) => update({ period: value || ALL_PERIODS })} />
        </FilterField>
        <FilterField label={t('source.label')}>
          <Select value={source} onChange={(e) => update({ source: e.target.value })}>
            <option value="staging">{t('source.staging')}</option>
            <option value="published">{t('source.published')}</option>
          </Select>
        </FilterField>
        {source === 'staging' ? (
          <FilterField label={t('common.status')}>
            <Select value={status} onChange={(e) => update({ status: e.target.value })}>
              <option value="">{t('common.all')}</option>
              {WORKFLOW_FILTERS.map((value) => (
                <option key={value} value={value}>
                  {t(`workflow.${value}`)}
                </option>
              ))}
            </Select>
          </FilterField>
        ) : null}
        <FilterField label={t('imports.sessionId')}>
          <Input
            value={importSessionId}
            onChange={(e) => update({ importSessionId: e.target.value.trim() })}
            placeholder={t('imports.sessionId')}
          />
        </FilterField>
        <FilterField label={t('employees.idFilter')}>
          <Input
            value={employeeId}
            onChange={(e) => update({ employeeId: e.target.value.trim() })}
            placeholder={t('employees.idFilter')}
          />
        </FilterField>
      </FilterGrid>
      <p className="mt-3 text-xs text-[#9aa3b5]">{t('source.hint')}</p>
    </div>
  );
}

function useHrFilters() {
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const employeeId = searchParams.get('employeeId') ?? '';
  const period = periodFilterValue(searchParams.get('period'), employeeId ? '' : previousPeriod());
  const source = searchParams.get('source') ?? 'staging';
  const status = searchParams.get('status') ?? '';
  const importSessionId = searchParams.get('importSessionId') ?? '';
  return {
    page,
    setPage,
    period,
    source,
    query: {
      period: period || undefined,
      source,
      page,
      pageSize: PAGE_SIZE,
      status: source === 'staging' && status ? status : undefined,
      importSessionId: importSessionId || undefined,
      employeeId: employeeId || undefined,
    },
  };
}

export function AttendanceListPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const canEdit = useAuthStore((s) => s.hasPermission(PERMISSION.ATTENDANCE_STAGING_UPDATE));
  const { page, setPage, source, query } = useHrFilters();
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [reason, setReason] = useState('');
  const [form, setForm] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery({
    queryKey: ['attendance', query],
    queryFn: () => fetchAttendance(query),
  });
  const names = useEmployeeNames(data?.items ?? []);

  const save = useMutation({
    mutationFn: () => patchAttendance(editing!.id, { reason, ...compactFields(form) }),
    onSuccess: () => {
      toast.success(t('attendance.saved'));
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
      void queryClient.invalidateQueries({ queryKey: ['penalties'] });
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const openEdit = async (row: AttendanceRecord) => {
    try {
      const detail = await fetchAttendanceRecord(row.id, source);
      setEditing(detail);
      setReason('');
      setForm({
        periodWorkingDays: detail.periodWorkingDays ?? '',
        actualWorkedDays: detail.actualWorkedDays ?? '',
        overtimeDays: detail.overtimeDays ?? '',
        overtimeHours: detail.overtimeHours ?? '',
        specialLeaveDays: detail.specialLeaveDays ?? '',
        unpaidLeaveDays: detail.unpaidLeaveDays ?? '',
        employedDays: detail.employedDays ?? '',
        penaltyAmount: detail.penaltyAmount ?? '',
        note: detail.note ?? '',
      });
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  const columns: Column<AttendanceRecord>[] = [
    {
      key: 'employeeName',
      header: t('employees.name'),
      sortValue: (row) => employeeDisplayName(row, names.data, names.isFetching),
      render: (row) => (
        <EmployeeLink
          id={row.employeeId}
          code={employeeDisplayName(row, names.data, names.isFetching)}
        />
      ),
    },
    { key: 'period', header: t('common.period') },
    { key: 'periodWorkingDays', header: t('attendance.workingDays'), sortValue: (row) => row.periodWorkingDays ?? row.summary?.periodWorkingDays, render: (row) => moneyText(row.periodWorkingDays ?? row.summary?.periodWorkingDays) },
    { key: 'actualWorkedDays', header: t('attendance.actualDays'), sortValue: (row) => row.actualWorkedDays ?? row.summary?.actualWorkedDays, render: (row) => moneyText(row.actualWorkedDays ?? row.summary?.actualWorkedDays) },
    { key: 'overtimeDays', header: t('attendance.overtime'), sortValue: (row) => row.overtimeDays ?? row.summary?.overtimeDays, render: (row) => moneyText(row.overtimeDays ?? row.summary?.overtimeDays) },
    { key: 'overtimeHours', header: t('attendance.overtimeHours'), sortValue: (row) => row.overtimeHours ?? row.summary?.overtimeHours, render: (row) => moneyText(row.overtimeHours ?? row.summary?.overtimeHours) },
    { key: 'specialLeaveDays', header: t('attendance.specialLeave'), sortValue: (row) => row.specialLeaveDays ?? row.summary?.specialLeaveDays, render: (row) => moneyText(row.specialLeaveDays ?? row.summary?.specialLeaveDays) },
    { key: 'unpaidLeaveDays', header: t('attendance.unpaidLeave'), sortValue: (row) => row.unpaidLeaveDays ?? row.summary?.unpaidLeaveDays, render: (row) => moneyText(row.unpaidLeaveDays ?? row.summary?.unpaidLeaveDays) },
    { key: 'employedDays', header: t('attendance.employedDays'), render: (row) => moneyText(row.employedDays) },
    {
      key: 'penaltyAmount',
      header: t('attendance.penaltyAmount'),
      render: (row) => moneyText(row.penaltyAmount),
    },
    { key: 'status', header: t('common.status'), render: (row) => <StatusBadge value={row.status} ns="workflow" /> },
  ];

  return (
    <PageContainer>
      <PageHeader title={t('attendance.title')} description={t('attendance.description')} />
      <FilterBar />
      <AttendanceGeneratePanel period={query.period ?? ''} />
      <DataTable
        columns={columns}
        data={data?.items ?? []}
        loading={isLoading}
        onRowClick={canEdit && source === 'staging' ? (row) => void openEdit(row) : undefined}
        pagination={{ page, pageSize: PAGE_SIZE, total: data?.total ?? 0, onPageChange: setPage }}
      />
      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={t('attendance.edit')}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>
              {t('common.cancel')}
            </Button>
            <Button disabled={reason.length < 10 || save.isPending} onClick={() => save.mutate()}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        {(
          [
            ['periodWorkingDays', 'workingDays'],
            ['actualWorkedDays', 'actualDays'],
            ['overtimeDays', 'overtime'],
            ['overtimeHours', 'overtimeHours'],
            ['specialLeaveDays', 'specialLeave'],
            ['unpaidLeaveDays', 'unpaidLeave'],
            ['employedDays', 'employedDays'],
            ['penaltyAmount', 'penaltyAmount'],
            ['note', 'note'],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="mb-3 space-y-1.5">
            <Label>{key === 'note' ? t('common.note') : t(`attendance.${label}`)}</Label>
            <Input value={form[key] ?? ''} onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))} />
          </div>
        ))}
        <div className="space-y-1.5">
          <Label>{t('common.reason')}</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </Dialog>
    </PageContainer>
  );
}

export function PenaltiesListPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const canEdit = useAuthStore((s) => s.hasPermission(PERMISSION.PENALTY_STAGING_UPDATE));
  const { page, setPage, source, query } = useHrFilters();
  const [amountSort, setAmountSort] = useState<'asc' | 'desc' | null>(null);
  const [editing, setEditing] = useState<PenaltyRecord | null>(null);
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [penaltyReason, setPenaltyReason] = useState('');
  const editable = canEdit && source === 'staging';

  const penaltyQuery = {
    ...query,
    ...(amountSort ? { sortBy: 'amount', sortOrder: amountSort } : {}),
  };
  const { data, isLoading } = useQuery({
    queryKey: ['penalties', penaltyQuery],
    queryFn: () => fetchPenalties(penaltyQuery),
  });
  const names = useEmployeeNames(data?.items ?? []);

  const save = useMutation({
    mutationFn: () =>
      patchPenalty(editing!.id, {
        reason,
        ...compactFields({ amount, penaltyReason }),
      }),
    onSuccess: () => {
      toast.success(t('penalties.saved'));
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['penalties'] });
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const openEdit = async (row: PenaltyRecord) => {
    try {
      const detail = await fetchPenaltyRecord(row.id, source);
      setEditing(detail);
      setReason('');
      setAmount(detail.amount ?? '');
      setPenaltyReason(detail.penaltyReason ?? '');
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  const columns: Column<PenaltyRecord>[] = [
    {
      key: 'employeeName',
      header: t('employees.name'),
      sortValue: (row) => employeeDisplayName(row, names.data, names.isFetching),
      render: (row) => (
        <EmployeeLink
          id={row.employeeId}
          code={employeeDisplayName(row, names.data, names.isFetching)}
        />
      ),
    },
    { key: 'period', header: t('common.period') },
    {
      key: 'amount',
      header: t('penalties.amount'),
      sortMode: 'server',
      render: (row) => moneyText(row.amount ?? row.totalAmount),
    },
    { key: 'currency', header: t('penalties.currency') },
    {
      key: 'penaltyReason',
      header: t('penalties.reason'),
      render: (row) =>
        row.items?.length
          ? [t('attendanceGenerate.itemCount', { count: row.items.length }), row.penaltyReason]
              .filter(Boolean)
              .join(' · ')
          : (row.penaltyReason ?? '—'),
    },
    { key: 'status', header: t('common.status'), render: (row) => <StatusBadge value={row.status} ns="workflow" /> },
  ];

  return (
    <PageContainer>
      <PageHeader title={t('penalties.title')} description={t('penalties.description')} />
      <FilterBar />
      <AttendanceGeneratePanel period={query.period ?? ''} />
      <DataTable
        columns={columns}
        data={data?.items ?? []}
        loading={isLoading}
        onRowClick={(row) => void openEdit(row)}
        serverSort={amountSort ? { key: 'amount', direction: amountSort } : null}
        onServerSortChange={(next) => {
          setPage(1);
          setAmountSort(next?.key === 'amount' ? next.direction : null);
        }}
        pagination={{ page, pageSize: PAGE_SIZE, total: data?.total ?? 0, onPageChange: setPage }}
      />
      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editable ? t('penalties.edit') : t('attendanceGenerate.details')}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>
              {t('common.cancel')}
            </Button>
            {editable ? (
              <Button disabled={reason.length < 10 || save.isPending} onClick={() => save.mutate()}>
                {t('common.save')}
              </Button>
            ) : null}
          </>
        }
      >
        <PenaltyItemsList items={editing?.items} editable={editable} />
        {editable ? (
          <>
            <div className="mb-3 space-y-1.5">
              <Label>{t('penalties.amount')}</Label>
              <Input value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="mb-3 space-y-1.5">
              <Label>{t('penalties.reason')}</Label>
              <Input value={penaltyReason} onChange={(e) => setPenaltyReason(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>{t('common.reason')}</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          </>
        ) : editing?.items?.length ? null : (
          <p className="text-sm text-[#b8bfd0]">
            {moneyText(editing?.amount ?? editing?.totalAmount)} · {editing?.penaltyReason || '—'}
          </p>
        )}
      </Dialog>
    </PageContainer>
  );
}

export function PayrollListPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [, setSearchParams] = useSearchParams();
  const canEdit = useAuthStore((s) => s.hasPermission(PERMISSION.PAYROLL_STAGING_UPDATE));
  const canSeeSalary = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_SALARY_READ));
  const { page, setPage, source, query } = useHrFilters();
  const [editing, setEditing] = useState<PayrollRecord | null>(null);
  const [reason, setReason] = useState('');
  const [form, setForm] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PeriodPayrollPreview | null>(null);
  const [generateReason, setGenerateReason] = useState('');
  const [fxRate, setFxRate] = useState('');
  const [fxReason, setFxReason] = useState('');
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [stepUpKind, setStepUpKind] = useState<'generate' | 'fx'>('generate');
  const period = query.period ?? '';

  const { data, isLoading } = useQuery({
    queryKey: ['payroll', query],
    queryFn: () => fetchPayroll(query),
  });
  const names = useEmployeeNames(data?.items ?? []);
  const fx = useQuery({
    queryKey: ['payroll-fx', period],
    queryFn: () => fetchPeriodPayrollFx(period),
    enabled: canSeeSalary && Boolean(period),
  });

  useEffect(() => {
    setFxRate(fx.data?.rate ?? '');
  }, [fx.data?.rate, period]);

  const save = useMutation({
    mutationFn: () => patchPayroll(editing!.id, { reason, ...compactFields(form) }),
    onSuccess: () => {
      toast.success(t('payroll.saved'));
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const openEdit = async (row: PayrollRecord) => {
    try {
      const detail = await fetchPayrollRecord(row.id, source);
      setEditing(detail);
      setReason('');
      setForm({
        baseSalary: detail.baseSalary ?? '',
        totalBaseSalary: detail.totalBaseSalary ?? '',
        periodSalary: detail.periodSalary ?? '',
        payableDays: detail.payableDays ?? '',
        overtimeHours: detail.overtimeHours ?? '',
        grossAmount: detail.grossAmount ?? '',
        totalDeduction: detail.totalDeduction ?? '',
        netAmount: detail.netAmount ?? '',
        usdtAmount: detail.usdtAmount ?? '',
        note: detail.note ?? '',
      });
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  const columns: Column<PayrollRecord>[] = [
    {
      key: 'employeeName',
      header: t('employees.name'),
      sortValue: (row) => employeeDisplayName(row, names.data, names.isFetching),
      render: (row) => (
        <EmployeeLink
          id={row.employeeId}
          code={employeeDisplayName(row, names.data, names.isFetching)}
        />
      ),
    },
    { key: 'period', header: t('common.period') },
    { key: 'baseSalary', header: t('payroll.baseSalary'), render: (row) => moneyText(row.baseSalary) },
    { key: 'periodSalary', header: t('payroll.periodSalary'), render: (row) => moneyText(row.periodSalary) },
    { key: 'grossAmount', header: t('payroll.gross'), render: (row) => moneyText(row.grossAmount) },
    { key: 'totalDeduction', header: t('payroll.deduction'), render: (row) => moneyText(row.totalDeduction) },
    { key: 'netAmount', header: t('payroll.net'), render: (row) => moneyText(row.netAmount) },
    { key: 'usdtAmount', header: t('payroll.usdt'), render: (row) => moneyText(row.usdtAmount) },
    { key: 'status', header: t('common.status'), render: (row) => <StatusBadge value={row.status} ns="workflow" /> },
  ];

  const fieldLabels: Record<string, string> = {
    baseSalary: t('payroll.baseSalary'),
    totalBaseSalary: t('payroll.totalBase'),
    periodSalary: t('payroll.periodSalary'),
    payableDays: t('payroll.payableDays'),
    overtimeHours: t('payroll.overtimeHours'),
    grossAmount: t('payroll.gross'),
    totalDeduction: t('payroll.deduction'),
    netAmount: t('payroll.net'),
    usdtAmount: t('payroll.usdt'),
    note: t('common.note'),
  };

  const exportPayroll = useMutation({
    mutationFn: async () => {
      const result = preview?.period === period ? preview : await previewPeriodPayroll(period);
      if (preview?.period !== period) setPreview(result);
      return exportPeriodPayrollXlsx(result, {
        sheetPayroll: t('payroll.export.sheetPayroll'),
        sheetComponents: t('payroll.export.sheetComponents'),
        sheetSkipped: t('payroll.export.sheetSkipped'),
        title: t('payroll.export.title'),
        headers: [
          t('employees.code'),
          t('employees.name'),
          t('employees.department'),
          t('employees.salaryCurrency'),
          t('payroll.baseSalary'),
          t('payroll.totalBase'),
          t('payroll.payableDays'),
          t('payroll.export.periodWorkingDays'),
          t('payroll.periodSalary'),
          t('payroll.export.overtimeDays'),
          t('payroll.overtimeHours'),
          t('payroll.gross'),
          t('payroll.deduction'),
          t('payroll.net'),
          t('payroll.usdt'),
          t('payroll.export.carryover'),
          t('common.note'),
        ],
        componentHeaders: [
          t('employees.code'),
          t('employees.name'),
          t('payroll.export.componentCode'),
          t('payroll.export.componentKind'),
          t('payroll.components'),
          t('payItems.amount'),
          t('common.note'),
        ],
        skippedHeaders: [t('employees.code'), t('common.reason')],
        earning: t('payroll.export.earning'),
        deduction: t('payroll.export.deduction'),
      });
    },
    onSuccess: ({ filename, totalRows }) => {
      toast.success(t('payroll.export.done', { count: totalRows, filename }));
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const previewPayroll = useMutation({
    mutationFn: () => previewPeriodPayroll(period),
    onSuccess: (result) => {
      setPreview(result);
      toast.success(
        t('payroll.previewReady', {
          calculated: result.calculatedCount,
          total: result.employeeCount,
          net: moneyText(result.totalNet),
        }),
      );
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const generatePayroll = useMutation({
    mutationFn: () => generatePeriodPayroll(period, generateReason.trim()),
    onSuccess: (result) => {
      setPreview(result);
      setStepUpOpen(false);
      toast.success(t('payroll.generated', { code: result.sessionCode ?? '' }));
      if (result.sessionId) {
        setSearchParams((current) => {
          const next = new URLSearchParams(current);
          next.set('period', period);
          next.set('source', 'staging');
          next.set('importSessionId', result.sessionId!);
          return next;
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (error) => {
      const message = getApiErrorMessage(error);
      if (/xac thuc lai|xác thực lại/i.test(message)) {
        setStepUpKind('generate');
        setStepUpOpen(true);
        return;
      }
      toast.error(message);
    },
  });

  const saveFx = useMutation({
    mutationFn: () => savePeriodPayrollFx(period, fxRate.trim(), fxReason.trim()),
    onSuccess: (result) => {
      setStepUpOpen(false);
      setFxRate(result.rate ?? '');
      toast.success(t('payroll.fxSaved', { rate: result.rate ?? '' }));
      void queryClient.invalidateQueries({ queryKey: ['payroll-fx', period] });
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
      if (preview) previewPayroll.mutate();
    },
    onError: (error) => {
      const message = getApiErrorMessage(error);
      if (/xac thuc lai|xác thực lại/i.test(message)) {
        setStepUpKind('fx');
        setStepUpOpen(true);
        return;
      }
      toast.error(message);
    },
  });

  return (
    <PageContainer>
      <PageHeader
        title={t('payroll.title')}
        description={t('payroll.description')}
        actions={
          canSeeSalary ? (
            <>
              <Button variant="outline" asChild>
                <Link to={`/portal-preview${period ? `?period=${encodeURIComponent(period)}` : ''}`}>
                  <Eye className="h-4 w-4" />
                  {t('portalPreview.open')}
                </Link>
              </Button>
              <Button
                variant="outline"
                disabled={!period || exportPayroll.isPending}
                onClick={() => exportPayroll.mutate()}
              >
                <Download className="h-4 w-4" />
                {exportPayroll.isPending ? t('common.loading') : t('payroll.export.button')}
              </Button>
            </>
          ) : null
        }
      />
      <FilterBar />
      {canSeeSalary ? (
        <div className={`${cardClass} mb-4 space-y-3 p-4`}>
          <div>
            <p className="font-medium text-[#eef0f6]">{t('payroll.calculateTitle')}</p>
            <p className="text-sm text-[#b8bfd0]">{t('payroll.calculateHint')}</p>
          </div>
          {!period ? <p className="text-sm text-[#f0c36d]">{t('payroll.needPeriod')}</p> : null}
          {period ? (
            <div className="space-y-2 rounded-md border border-[#2a3040] p-3">
              <p className="text-sm font-medium text-[#eef0f6]">{t('payroll.fxTitle')}</p>
              <p className="text-sm text-[#b8bfd0]">
                {fx.data?.usdtReady
                  ? t('payroll.fxReady', {
                      rate: fx.data.rate,
                      source: fx.data.source,
                      day: fx.data.payoutDay,
                    })
                  : t('payroll.fxMissing', { source: 'TAI', day: 11 })}
              </p>
              {canEdit ? (
                <div className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
                  <Input
                    value={fxRate}
                    onChange={(e) => setFxRate(e.target.value)}
                    placeholder={fx.data?.rate ?? t('payroll.fxRate')}
                    inputMode="decimal"
                  />
                  <Input
                    value={fxReason}
                    onChange={(e) => setFxReason(e.target.value)}
                    placeholder={t('payroll.fxReason')}
                  />
                  <Button
                    variant="outline"
                    disabled={
                      !period ||
                      !/^\d{1,7}(\.\d{1,4})?$/.test(fxRate.trim()) ||
                      fxReason.trim().length < 10 ||
                      saveFx.isPending
                    }
                    onClick={() => saveFx.mutate()}
                  >
                    {t('payroll.fxSave')}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!period || previewPayroll.isPending}
              onClick={() => previewPayroll.mutate()}
            >
              {t('payroll.preview')}
            </Button>
            {canEdit ? (
              <Button
                disabled={!period || generateReason.trim().length < 10 || generatePayroll.isPending}
                onClick={() => generatePayroll.mutate()}
              >
                {t('payroll.generate')}
              </Button>
            ) : null}
          </div>
          {canEdit ? (
            <div className="space-y-1.5">
              <Label>{t('payroll.reason')}</Label>
              <Input value={generateReason} onChange={(e) => setGenerateReason(e.target.value)} />
            </div>
          ) : null}
          {preview ? (
            <div className="space-y-2 text-sm text-[#b8bfd0]">
              <p>
                {t('payroll.previewReady', {
                  calculated: preview.calculatedCount,
                  total: preview.employeeCount,
                  net: moneyText(preview.totalNet),
                })}
              </p>
              {preview.coverage ? (
                <p>
                  {t('payroll.coverage', {
                    withPolicy: preview.coverage.withPolicy,
                    withoutPolicy: preview.coverage.withoutPolicy,
                    withPayTags: preview.coverage.withPayTags,
                    withoutPayTags: preview.coverage.withoutPayTags,
                    holidays: preview.coverage.holidayCount,
                  })}
                </p>
              ) : null}
              {preview.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
              {preview.skippedCount > 0 ? (
                <p>
                  {t('payroll.skipped', { count: preview.skippedCount })}
                  {': '}
                  {preview.skipped.map((row) => row.employeeCode).join(', ')}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <DataTable
        columns={columns}
        data={data?.items ?? []}
        loading={isLoading}
        onRowClick={canEdit && source === 'staging' ? (row) => void openEdit(row) : undefined}
        pagination={{ page, pageSize: PAGE_SIZE, total: data?.total ?? 0, onPageChange: setPage }}
      />
      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={t('payroll.edit')}
        className="max-w-2xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>
              {t('common.cancel')}
            </Button>
            <Button disabled={reason.length < 10 || save.isPending} onClick={() => save.mutate()}>
              {t('common.save')}
            </Button>
          </>
        }
      >
        {editing?.components?.length ? (
          <div className="mb-4 text-sm text-[#b8bfd0]">
            <p className="mb-1 font-medium text-[#eef0f6]">{t('payroll.components')}</p>
            {editing.components.map((item, index) => (
              <p key={`${item.code}-${index}`}>
                {item.label ?? item.code}: {moneyText(item.amount)}
              </p>
            ))}
          </div>
        ) : null}
        {Object.keys(fieldLabels).map((key) => (
          <div key={key} className="mb-3 space-y-1.5">
            <Label>{fieldLabels[key]}</Label>
            <Input value={form[key] ?? ''} onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))} />
          </div>
        ))}
        <div className="space-y-1.5">
          <Label>{t('common.reason')}</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </Dialog>
      <StepUpDialog
        open={stepUpOpen}
        action={stepUpKind === 'fx' ? 'payroll:fx' : 'payroll:calculate'}
        onClose={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          if (stepUpKind === 'fx') saveFx.mutate();
          else generatePayroll.mutate();
        }}
      />
    </PageContainer>
  );
}
