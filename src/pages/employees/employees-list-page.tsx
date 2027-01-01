import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  Download,
  Eye,
  KeyRound,
  MapPinned,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  UserX,
  Wallet,
} from 'lucide-react';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { EmployeeSuggestInput } from '@/components/shared/employee-suggest-input';
import { IconActionButton, IconActionLink } from '@/components/shared/icon-action';
import { StatusBadge } from '@/components/shared/status-badge';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { cardClass, textSubtle } from '@/constants/theme';
import { PERMISSION } from '@/constants/api-endpoints';
import { getApiErrorMessage } from '@/lib/api-client';
import { formatDay } from '@/lib/period';
import { hasAssignedWallet } from '@/lib/wallet-workflow';
import { managersByRegion } from '@/lib/region-managers';
import { EmployeeRosterDriftBanner } from '@/pages/employees/employee-roster-drift-banner';
import { SalaryMatchBanner } from '@/pages/employees/salary-match-banner';
import { SalaryWarningBanner } from '@/pages/employees/salary-warning-banner';
import { exportSalaryRosterXlsx } from '@/lib/salary-roster-export';
import { fetchEmployees, WIPE_ALL_EMPLOYEES_PHRASE, wipeAllEmployees } from '@/services/employee.service';
import { fetchUsers } from '@/services/user.service';
import { useAuthStore } from '@/stores/auth-store';
import type { Employee } from '@/types/api';

const PAGE_SIZE = 20;

function runOrStepUp(error: unknown, onStepUp: () => void) {
  const message = getApiErrorMessage(error);
  if (/xac thuc lai|xác thực lại/i.test(message)) {
    onStepUp();
    return;
  }
  toast.error(message);
}

export function EmployeesListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const canCreate = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_WRITE));
  const canImport = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_UPDATE));
  const isAdmin = useAuthStore((s) => Boolean(s.user?.roles.includes('system_admin')));
  const canUpdate = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_UPDATE));
  const canWallet = useAuthStore((s) => s.hasPermission(PERMISSION.WALLET_WRITE));
  const canWalletRead = useAuthStore((s) => s.hasPermission(PERMISSION.WALLET_READ));
  const canSalary = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_SALARY_READ));
  const canContact = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_CONTACT_READ));
  const canPortal = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_WRITE));
  const canReadUsers = useAuthStore((s) => s.hasPermission(PERMISSION.USER_READ));
  const initialUnassigned = searchParams.get('unassigned') === '1';
  const [query, setQuery] = useState(searchParams.get('query') ?? '');
  const [departmentCode, setDepartmentCode] = useState(searchParams.get('departmentCode') ?? '');
  const [regionCode, setRegionCode] = useState(initialUnassigned ? '' : (searchParams.get('regionCode') ?? ''));
  const [employmentStatus, setEmploymentStatus] = useState(searchParams.get('employmentStatus') ?? '');
  const [payrollProcess, setPayrollProcess] = useState(searchParams.get('payrollProcess') ?? '');
  const [workMode, setWorkMode] = useState(searchParams.get('workMode') ?? '');
  const [applied, setApplied] = useState({
    query: searchParams.get('query') ?? '',
    departmentCode: searchParams.get('departmentCode') ?? '',
    regionCode: initialUnassigned ? '' : (searchParams.get('regionCode') ?? ''),
    unassignedOnly: initialUnassigned,
    employmentStatus: searchParams.get('employmentStatus') ?? '',
    payrollProcess: searchParams.get('payrollProcess') ?? '',
    workMode: searchParams.get('workMode') ?? '',
  });
  const [page, setPage] = useState(1);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipePhrase, setWipePhrase] = useState('');
  const [wipeReason, setWipeReason] = useState('');
  const [stepUp, setStepUp] = useState<{ retry: () => void } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['employees', applied, page],
    queryFn: () =>
      fetchEmployees({
        page,
        pageSize: PAGE_SIZE,
        query: applied.query || undefined,
        departmentCode: applied.departmentCode || undefined,
        regionCode: applied.unassignedOnly ? undefined : applied.regionCode || undefined,
        unassignedRegion: applied.unassignedOnly || undefined,
        employmentStatus: applied.employmentStatus || undefined,
        excludeTerminated: !applied.query && !applied.employmentStatus ? true : undefined,
        payrollProcess: applied.payrollProcess || undefined,
        workMode: applied.workMode || undefined,
      }),
  });
  const managers = useQuery({
    queryKey: ['cms-users', 'region-managers'],
    queryFn: () => fetchUsers({ page: 1, pageSize: 200, status: 'ACTIVE' }),
    enabled: canReadUsers,
  });
  const managerNames = useMemo(
    () => managersByRegion(managers.data?.items ?? []),
    [managers.data?.items],
  );
  const publishFilters = (next: typeof applied) => {
    const params = new URLSearchParams();
    if (next.query) params.set('query', next.query);
    if (next.departmentCode) params.set('departmentCode', next.departmentCode);
    if (next.unassignedOnly) params.set('unassigned', '1');
    else if (next.regionCode) params.set('regionCode', next.regionCode);
    if (next.employmentStatus) params.set('employmentStatus', next.employmentStatus);
    if (next.payrollProcess) params.set('payrollProcess', next.payrollProcess);
    if (next.workMode) params.set('workMode', next.workMode);
    setSearchParams(params, { replace: true });
    setApplied(next);
  };

  const applyFilters = (status = employmentStatus, nextQuery = query) => {
    const trimmed = nextQuery.trim();
    setPage(1);
    setQuery(trimmed);
    setEmploymentStatus(status);
    publishFilters({
      query: trimmed,
      departmentCode: departmentCode.trim(),
      regionCode: regionCode.trim(),
      unassignedOnly: false,
      employmentStatus: status,
      payrollProcess,
      workMode,
    });
  };

  const exportSalary = useMutation({
    mutationFn: () =>
      exportSalaryRosterXlsx(
        {
          query: applied.query || undefined,
          departmentCode: applied.departmentCode || undefined,
          regionCode: applied.unassignedOnly ? undefined : applied.regionCode || undefined,
          unassignedRegion: applied.unassignedOnly || undefined,
          employmentStatus: applied.employmentStatus || undefined,
          excludeTerminated: !applied.query && !applied.employmentStatus ? true : undefined,
          payrollProcess: applied.payrollProcess || undefined,
          workMode: applied.workMode || undefined,
        },
        {
          title: t('employees.salaryExportTitle'),
          sheetSummary: t('employees.salaryExportSummary'),
          sheetAll: t('employees.salaryExportAll'),
          summaryHeaders: [
            t('employees.department'),
            t('employees.salaryExportCount'),
            t('employees.salaryExportHasSalary'),
            t('employees.salaryExportMissing'),
          ],
          headers: [
            t('employees.department'),
            t('employees.code'),
            t('employees.name'),
            t('employees.position'),
            t('employees.hiredAt'),
            t('employees.baseSalary'),
            t('employees.probationSalary'),
            t('employees.confirmedSalary'),
            t('employees.raiseMax'),
            t('employees.salaryCurrency'),
            t('common.status'),
            t('employees.salaryExportNote'),
          ],
          missingSalary: t('employees.salaryExportMissing'),
        },
      ),
    onSuccess: (result) => {
      toast.success(t('employees.salaryExportDone', { count: result.totalRows }));
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const wipe = useMutation({
    mutationFn: () => wipeAllEmployees(wipeReason.trim()),
    onSuccess: (result) => {
      toast.success(t('employees.wipeAllDone', { count: result.deleted.employees ?? 0 }));
      setWipeOpen(false);
      setWipePhrase('');
      setWipeReason('');
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (error) => runOrStepUp(error, () => setStepUp({ retry: () => wipe.mutate() })),
  });

  const columns: Column<Employee>[] = [
    { key: 'employeeCode', header: t('employees.code') },
    { key: 'fullName', header: t('employees.name') },
    ...(canContact
      ? [{ key: 'workEmail', header: t('employees.workEmail'), render: (row: Employee) => row.workEmail || '—' }]
      : []),
    { key: 'departmentCode', header: t('employees.department') },
    {
      key: 'regionCode',
      header: t('employees.region'),
      sortValue: (row) => row.regionCode ?? '',
      render: (row) => {
        const code = row.regionCode?.trim();
        if (!code) {
          return (
            <Link
              to="/regions?unassigned=1"
              className="text-[#fbbf24] hover:underline"
              onClick={(event) => event.stopPropagation()}
            >
              {t('employees.unassignedRegion')}
            </Link>
          );
        }
        const owners = managerNames.get(code) ?? [];
        return (
          <span className="inline-flex flex-wrap items-center gap-x-2" onClick={(event) => event.stopPropagation()}>
            <Link to={`/regions?region=${encodeURIComponent(code)}`} className="text-[#4ade80] hover:underline">
              {code}
            </Link>
            {owners.map((owner) => (
              <Link key={owner.id} to={`/users/${owner.id}`} className="text-[#9aa3b5] hover:underline">
                {owner.name}
              </Link>
            ))}
          </span>
        );
      },
    },
    { key: 'position', header: t('employees.position'), render: (row) => row.position || '—' },
    {
      key: 'workMode',
      header: t('employees.workMode'),
      render: (row) =>
        row.workMode ? <StatusBadge value={row.workMode} ns="workMode" /> : '—',
    },
    ...(canSalary
      ? [
          {
            key: 'salaryCurrency',
            header: t('employees.salaryCurrency'),
            render: (row: Employee) => row.salaryCurrency || '—',
          },
        ]
      : []),
    {
      key: 'payrollProcess',
      header: t('employees.payrollProcess'),
      render: (row) => <StatusBadge value={row.payrollProcess ?? 'INTERNAL'} ns="payrollProcess" />,
    },
    {
      key: 'employmentStatus',
      header: t('common.status'),
      render: (row) => <StatusBadge value={row.employmentStatus} ns="employment" />,
    },
    { key: 'hiredAt', header: t('employees.hiredAt'), render: (row) => formatDay(row.hiredAt) },
    { key: 'terminatedAt', header: t('employees.terminatedAt'), render: (row) => formatDay(row.terminatedAt) },
    ...(canWalletRead
      ? [
          {
            key: 'wallet',
            header: t('employees.walletColumn'),
            sortValue: (row: Employee) => row.wallet?.addressMasked,
            render: (row: Employee) => (
              <span>
                {row.wallet?.addressMasked || '—'}
                {row.wallet?.hasImage ? (
                  <span className="ml-2 text-[10px] text-[#4ade80]">{t('employees.walletHasImage')}</span>
                ) : null}
              </span>
            ),
          },
        ]
      : []),
    {
      key: 'actions',
      header: t('common.actions'),
      sortable: false,
      className: 'px-3',
      render: (row) => (
        <div className="flex shrink-0 items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
          {canUpdate ? (
            <IconActionLink
              to={`/employees/${row.id}#employee-profile`}
              label={t('common.edit')}
              tone="primary"
            >
              <Pencil className="h-3.5 w-3.5" />
            </IconActionLink>
          ) : null}
          {canWallet && !hasAssignedWallet(row.wallet) ? (
            <IconActionLink
              to={`/employees/${row.id}#employee-wallet`}
              label={t('employees.assignWallet')}
            >
              <Wallet className="h-3.5 w-3.5" />
            </IconActionLink>
          ) : null}
          {canWalletRead && hasAssignedWallet(row.wallet) ? (
            <IconActionLink
              to={`/wallet?employeeCode=${encodeURIComponent(row.employeeCode)}`}
              label={t('employees.viewWallet')}
            >
              <Eye className="h-3.5 w-3.5" />
            </IconActionLink>
          ) : null}
          {canPortal ? (
            <IconActionLink
              to={`/employees/${row.id}#portal-account`}
              label={t('employees.setPortalPassword')}
            >
              <KeyRound className="h-3.5 w-3.5" />
            </IconActionLink>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title={t('employees.title')}
        description={t('employees.description')}
        actions={
          <div className="flex flex-wrap items-center gap-0.5">
            {canSalary ? (
              <IconActionButton
                label={t('employees.salaryExport')}
                disabled={exportSalary.isPending}
                onClick={() => exportSalary.mutate()}
              >
                <Download className="h-4 w-4" />
              </IconActionButton>
            ) : null}
            {canWallet ? (
              <IconActionLink to="/employees/wallets/import" label={t('employees.walletImportTitle')}>
                <Wallet className="h-4 w-4" />
              </IconActionLink>
            ) : null}
            <IconActionLink to="/regions" label={t('nav.regions')}>
              <MapPinned className="h-4 w-4" />
            </IconActionLink>
            {canCreate ? (
              <IconActionLink to="/employees/create" label={t('employees.createTitle')} tone="primary">
                <Plus className="h-4 w-4" />
              </IconActionLink>
            ) : null}
            {canImport ? (
              <IconActionLink to="/employees/import" label={t('employees.importTitle')} tone="primary">
                <Upload className="h-4 w-4" />
              </IconActionLink>
            ) : null}
            {isAdmin ? (
              <IconActionButton
                label={t('employees.wipeAll')}
                tone="danger"
                onClick={() => setWipeOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
              </IconActionButton>
            ) : null}
          </div>
        }
      />
      <EmployeeRosterDriftBanner />
      <SalaryMatchBanner />
      <SalaryWarningBanner />
      <div className={`${cardClass} mb-3 p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <EmployeeSuggestInput
            className="min-w-[200px] flex-1 basis-[220px] sm:max-w-[280px]"
            placeholder={t('employees.searchPlaceholder')}
            value={query}
            onChange={setQuery}
            onSubmit={() => applyFilters()}
            onSelect={(employee) => applyFilters(employmentStatus, employee.fullName)}
          />
          <Input
            className="w-[140px] shrink-0"
            placeholder={t('employees.department')}
            value={departmentCode}
            onChange={(e) => setDepartmentCode(e.target.value)}
          />
          <Input
            className="w-[110px] shrink-0"
            placeholder={t('employees.region')}
            value={regionCode}
            onChange={(e) => setRegionCode(e.target.value)}
          />
          <Select
            className="w-[150px] shrink-0"
            value={employmentStatus}
            onChange={(e) => setEmploymentStatus(e.target.value)}
            aria-label={t('common.status')}
          >
            <option value="">{t('common.all')}</option>
            <option value="ACTIVE">{t('employment.ACTIVE')}</option>
            <option value="ON_LEAVE">{t('employment.ON_LEAVE')}</option>
            <option value="SUSPENDED">{t('employment.SUSPENDED')}</option>
            <option value="TERMINATED">{t('employment.TERMINATED')}</option>
          </Select>
          <Select
            className="w-[140px] shrink-0"
            value={workMode}
            onChange={(e) => setWorkMode(e.target.value)}
            aria-label={t('employees.workMode')}
          >
            <option value="">{t('common.all')}</option>
            <option value="ONLINE">{t('workMode.ONLINE')}</option>
            <option value="OFFLINE">{t('workMode.OFFLINE')}</option>
          </Select>
          <Select
            className="w-[150px] shrink-0"
            value={payrollProcess}
            onChange={(e) => setPayrollProcess(e.target.value)}
            aria-label={t('employees.payrollProcess')}
          >
            <option value="">{t('common.all')}</option>
            <option value="INTERNAL">{t('payrollProcess.INTERNAL')}</option>
            <option value="LARK">{t('payrollProcess.LARK')}</option>
          </Select>
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" size="sm" onClick={() => applyFilters()}>
              <Search className="h-4 w-4" />
              {t('common.search')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => applyFilters('TERMINATED')}
            >
              <UserX className="h-4 w-4" />
              {t('employees.filterTerminated')}
            </Button>
          </div>
        </div>
        {!applied.query && !applied.employmentStatus ? (
          <p className={`mt-2 text-xs ${textSubtle}`}>{t('employees.hideTerminatedHint')}</p>
        ) : null}
      </div>
      <DataTable
        columns={columns}
        data={data?.items ?? []}
        loading={isLoading}
        onRowClick={(row) => navigate(`/employees/${row.id}`)}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          onPageChange: setPage,
        }}
      />
      <Dialog
        open={wipeOpen}
        onClose={() => setWipeOpen(false)}
        title={t('employees.wipeAll')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setWipeOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={
                wipe.isPending ||
                wipePhrase.trim() !== WIPE_ALL_EMPLOYEES_PHRASE ||
                wipeReason.trim().length < 10
              }
              onClick={() => wipe.mutate()}
            >
              {t('employees.wipeAllConfirm')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className={`text-sm ${textSubtle}`}>{t('employees.wipeAllHint')}</p>
          <div className="space-y-1.5">
            <Label>{t('employees.wipeAllPhraseLabel', { phrase: WIPE_ALL_EMPLOYEES_PHRASE })}</Label>
            <Input value={wipePhrase} onChange={(event) => setWipePhrase(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t('common.reason')}</Label>
            <Input value={wipeReason} onChange={(event) => setWipeReason(event.target.value)} />
          </div>
        </div>
      </Dialog>
      <StepUpDialog
        open={Boolean(stepUp)}
        action="employee:write:wipe-all"
        onClose={() => setStepUp(null)}
        onVerified={() => stepUp?.retry()}
      />
    </PageContainer>
  );
}
