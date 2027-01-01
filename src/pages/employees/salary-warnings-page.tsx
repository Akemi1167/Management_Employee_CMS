import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { EmployeeLink } from '@/components/shared/employee-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cardClass } from '@/constants/theme';
import { moneyText } from '@/lib/api-client';
import { downloadXlsx } from '@/lib/xlsx-workbook';
import { fetchSalaryWarnings } from '@/services/employee.service';
import type { SalaryRangeWarningKind, SalaryWarningItem } from '@/types/api';

export function SalaryWarningsPage() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const list = useQuery({
    queryKey: ['salary-warnings'],
    queryFn: fetchSalaryWarnings,
  });

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (list.data?.items ?? []).filter((item) => {
      if (kind && !item.kinds.includes(kind as SalaryRangeWarningKind)) return false;
      if (!needle) return true;
      return [item.employeeCode, item.fullName, item.departmentCode, item.position]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [kind, list.data?.items, query]);

  const columns: Column<SalaryWarningItem>[] = useMemo(
    () => [
      {
        key: 'employeeCode',
        header: t('employees.code'),
        render: (row) => <EmployeeLink id={row.employeeId} code={row.employeeCode} />,
      },
      { key: 'fullName', header: t('employees.name') },
      { key: 'departmentCode', header: t('employees.department') },
      {
        key: 'kinds',
        header: t('salaryWarnings.kind'),
        render: (row) => row.kinds.map((item) => t(`salaryWarnings.kinds.${item}`)).join(' · '),
      },
      {
        key: 'baseSalary',
        header: t('employees.baseSalary'),
        render: (row) => moneyText(row.baseSalary),
      },
      {
        key: 'probationSalary',
        header: t('employees.probationSalary'),
        render: (row) => moneyText(row.probationSalary),
      },
      {
        key: 'confirmedSalary',
        header: t('employees.confirmedSalary'),
        render: (row) => moneyText(row.confirmedSalary),
      },
      {
        key: 'raiseMax',
        header: t('employees.raiseMax'),
        render: (row) => moneyText(row.raiseMax),
      },
      {
        key: 'salaryCurrency',
        header: t('employees.salaryCurrency'),
        render: (row) => row.salaryCurrency || '—',
      },
    ],
    [t],
  );

  const exportRows = () => {
    downloadXlsx('canh-bao-luong-co-ban.xlsx', [
      {
        name: 'Canh bao',
        freezeRows: 1,
        autoFilterRow: 1,
        colWidths: [14, 18, 28, 36, 16, 16, 16, 16, 10],
        rows: [
          [
            t('employees.code'),
            t('employees.name'),
            t('employees.department'),
            t('salaryWarnings.kind'),
            t('employees.baseSalary'),
            t('employees.probationSalary'),
            t('employees.confirmedSalary'),
            t('employees.raiseMax'),
            t('employees.salaryCurrency'),
          ],
          ...rows.map((row) => [
            row.employeeCode,
            row.fullName,
            row.departmentCode,
            row.kinds.map((item) => t(`salaryWarnings.kinds.${item}`)).join(' · '),
            row.baseSalary ?? '',
            row.probationSalary ?? '',
            row.confirmedSalary ?? '',
            row.raiseMax ?? '',
            row.salaryCurrency ?? '',
          ]),
        ],
      },
    ]);
  };

  return (
    <PageContainer>
      <PageHeader
        title={t('salaryWarnings.title')}
        description={t('salaryWarnings.description')}
        actions={
          <Button type="button" variant="outline" onClick={exportRows} disabled={rows.length === 0}>
            <Download className="h-4 w-4" />
            {t('salaryWarnings.export')}
          </Button>
        }
      />
      <div className={`${cardClass} mb-3 flex flex-wrap gap-2 p-3`}>
        <Input
          className="max-w-xs"
          placeholder={t('salaryWarnings.searchPlaceholder')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="">{t('common.all')}</option>
          <option value="ABOVE_RAISE_MAX">{t('salaryWarnings.kinds.ABOVE_RAISE_MAX')}</option>
          <option value="BELOW_PROBATION_AND_CONFIRMED">
            {t('salaryWarnings.kinds.BELOW_PROBATION_AND_CONFIRMED')}
          </option>
        </Select>
      </div>
      <DataTable
        columns={columns}
        data={rows}
        loading={list.isLoading}
        emptyMessage={t('salaryWarnings.empty')}
      />
    </PageContainer>
  );
}
