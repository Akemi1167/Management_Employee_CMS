import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { EmployeeLink } from '@/components/shared/employee-link';
import { PeriodSelect } from '@/components/shared/period-select';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cardClass } from '@/constants/theme';
import { moneyText } from '@/lib/api-client';
import { currentPeriod, formatDay } from '@/lib/period';
import { fetchLarkSyncedForms, fetchPayItemTypes } from '@/services/pay-item.service';
import { SalaryMatchBanner } from '@/pages/employees/salary-match-banner';
import { SalaryWarningBanner } from '@/pages/employees/salary-warning-banner';
import type { LarkSyncedForm, PayItemStatus } from '@/types/api';

const PAGE_SIZE = 20;
const STATUSES: PayItemStatus[] = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'INCLUDED'];

function openLarkForm(row: LarkSyncedForm, missingMessage: string) {
  if (!row.larkRecordUrl) {
    toast.error(missingMessage);
    return;
  }
  window.open(row.larkRecordUrl, '_blank', 'noopener,noreferrer');
}

export function LarkSyncedFormsPage() {
  const { t } = useTranslation();
  const [period, setPeriod] = useState(currentPeriod());
  const [query, setQuery] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [typeCode, setTypeCode] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const list = useQuery({
    queryKey: ['lark-synced-forms', period, query, sourceId, typeCode, status, page],
    queryFn: () =>
      fetchLarkSyncedForms({
        period: period || undefined,
        q: query.trim() || undefined,
        larkDataSourceId: sourceId || undefined,
        payItemTypeCode: typeCode || undefined,
        status: status || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
  });
  const types = useQuery({ queryKey: ['pay-item-types'], queryFn: fetchPayItemTypes });
  const selectedSource = (list.data?.sources ?? []).find((item) => item.id === sourceId);
  const positionSource = selectedSource?.purpose === 'POSITION';

  const columns: Column<LarkSyncedForm>[] = useMemo(
    () => [
      {
        key: 'employeeCode',
        header: t('employees.code'),
        render: (row) => <EmployeeLink id={row.employeeId} code={row.employeeCode} />,
      },
      {
        key: 'employeeFullName',
        header: t('employees.name'),
        render: (row) => row.employeeFullName || '—',
      },
      {
        key: 'larkDataSourceName',
        header: t('larkForms.source'),
        render: (row) => row.larkDataSourceName || '—',
      },
      {
        key: 'payItemTypeCode',
        header: t('payItems.type'),
        render: (row) =>
          row.kind === 'POSITION' ? t('larkForms.positionType') : row.payItemTypeCode,
      },
      {
        key: 'occurredOn',
        header: t('payItems.occurredOn'),
        render: (row) => (row.occurredOn ? formatDay(row.occurredOn) : '—'),
      },
      {
        key: 'amount',
        header: t('payItems.amount'),
        render: (row) =>
          row.amount && row.currency && row.currency !== 'VND'
            ? `${moneyText(row.amount)} ${row.currency}`
            : moneyText(row.amount || null),
      },
      {
        key: 'reason',
        header: t('payItems.reason'),
        render: (row) => row.reason || '—',
      },
      {
        key: 'larkApprovalInstanceId',
        header: t('payItems.larkApproval'),
        render: (row) => row.larkApprovalInstanceId || '—',
      },
      {
        key: 'status',
        header: t('common.status'),
        render: (row) =>
          row.kind === 'POSITION' ? t('larkForms.applied') : <StatusBadge value={row.status} ns="payItemStatus" />,
      },
      {
        key: 'actions',
        header: t('common.actions'),
        sortable: false,
        render: (row) => (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={(event) => {
              event.stopPropagation();
              openLarkForm(row, t('larkForms.missingUrl'));
            }}
          >
            <ExternalLink className="h-4 w-4" />
            {t('larkForms.openLark')}
          </Button>
        ),
      },
    ],
    [t],
  );

  return (
    <PageContainer>
      <PageHeader title={t('larkForms.title')} description={t('larkForms.description')} />
      <SalaryMatchBanner />
      <SalaryWarningBanner />
      <div className={`${cardClass} mb-4 flex flex-wrap gap-2 p-4`}>
        <Input
          className="max-w-xs"
          placeholder={t('larkForms.searchPlaceholder')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
        <PeriodSelect
          value={period}
          onChange={(value) => {
            setPeriod(value);
            setPage(1);
          }}
        />
        <Select
          value={sourceId}
          onChange={(event) => {
            setSourceId(event.target.value);
            setTypeCode('');
            setPage(1);
          }}
        >
          <option value="">{t('larkForms.allSources')}</option>
          {(list.data?.sources ?? []).map((source) => (
            <option key={source.id} value={source.id}>
              {source.name}
            </option>
          ))}
        </Select>
        {positionSource ? null : (
          <>
            <Select
              value={typeCode}
              onChange={(event) => {
                setTypeCode(event.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('payItems.allTypes')}</option>
              {(types.data?.items ?? []).map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </Select>
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('common.all')}</option>
              {STATUSES.map((item) => (
                <option key={item} value={item}>
                  {t(`payItemStatus.${item}`)}
                </option>
              ))}
            </Select>
          </>
        )}
      </div>
      <DataTable
        columns={columns}
        data={list.data?.items ?? []}
        loading={list.isLoading}
        emptyMessage={t('larkForms.empty')}
        onRowClick={(row) => openLarkForm(row, t('larkForms.missingUrl'))}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: list.data?.total ?? 0,
          onPageChange: setPage,
        }}
      />
    </PageContainer>
  );
}
