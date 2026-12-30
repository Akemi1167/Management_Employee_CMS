import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Info,
  ReceiptText,
  ShieldAlert,
  StickyNote,
  Wallet,
} from 'lucide-react';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { EmployeeSuggestInput } from '@/components/shared/employee-suggest-input';
import { PeriodSelect } from '@/components/shared/period-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  cardClass,
  detailFieldCell,
  sectionAccent,
  sectionHeading,
  textBody,
  textFieldLabel,
  textFieldValue,
  textSubtle,
} from '@/constants/theme';
import { daysText, decimalText, isBlankDecimal, moneyText } from '@/lib/portal-format';
import { currentPeriod, formatDate, formatDay } from '@/lib/period';
import { cn } from '@/lib/utils';
import { fetchPortalPreview } from '@/services/hr-records.service';
import type {
  PortalPreviewAttendance,
  PortalPreviewPayroll,
  PortalPreviewPayrollComponent,
  PortalPreviewPenalty,
  PortalPreviewSource,
} from '@/types/api';

type PreviewTab = 'attendance' | 'penalties' | 'payroll';

const TABS: Array<{ id: PreviewTab; icon: typeof CalendarCheck; labelKey: string }> = [
  { id: 'attendance', icon: CalendarCheck, labelKey: 'portalPreview.tabs.attendance' },
  { id: 'penalties', icon: ClipboardList, labelKey: 'portalPreview.tabs.penalties' },
  { id: 'payroll', icon: Wallet, labelKey: 'portalPreview.tabs.payroll' },
];

function DetailField({
  label,
  value,
  hint,
  emphasis,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  emphasis?: boolean;
}) {
  return (
    <div className={detailFieldCell}>
      <p className={textFieldLabel}>{label}</p>
      <p className={cn('mt-1', emphasis ? 'text-base font-semibold text-[#4ade80]' : textFieldValue)}>
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[10px] text-[#9aa3b5]">{hint}</p> : null}
    </div>
  );
}

function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className={sectionHeading}>
      <span className={sectionAccent} />
      {children}
    </h2>
  );
}

function SourceBanner({ source }: { source: PortalPreviewSource }) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        'mb-4 rounded-xl border px-4 py-3 text-sm',
        source === 'PUBLISHED'
          ? 'border-[#34d399]/40 bg-[#34d399]/10 text-[#6ee7b7]'
          : 'border-[#fbbf24]/40 bg-[#fbbf24]/10 text-[#fcd34d]',
      )}
    >
      {source === 'PUBLISHED'
        ? t('portalPreview.publishedHint')
        : source === 'STAGING'
          ? t('portalPreview.stagingHint')
          : t('portalPreview.liveHint')}
    </div>
  );
}

function StatusBar({
  record,
  source,
}: {
  record: { version: number; publishedAt: string; confirmed: boolean; confirmedAt: string | null };
  source: PortalPreviewSource;
}) {
  const { t } = useTranslation();
  return (
    <div className={cn(cardClass, 'mb-4 flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between')}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div>
          <span className={cn('block', textFieldLabel)}>{t('portalPreview.version')}</span>
          <span className="text-sm font-medium text-[#eef0f6]">
            {source !== 'PUBLISHED' ? t('portalPreview.previewVersion') : `v${record.version}`}
          </span>
        </div>
        <div>
          <span className={cn('block', textFieldLabel)}>{t('portalPreview.publishedAt')}</span>
          <span className="text-sm font-medium text-[#eef0f6]">
            {source !== 'PUBLISHED' ? t('portalPreview.notPublished') : formatDate(record.publishedAt)}
          </span>
        </div>
        <div>
          <span className={cn('block', textFieldLabel)}>{t('portalPreview.confirmed')}</span>
          {record.confirmed ? (
            <Badge variant="success" className="mt-0.5 gap-1">
              <CheckCircle2 className="h-3 w-3" />
              {formatDate(record.confirmedAt)}
            </Badge>
          ) : (
            <Badge variant="warning" className="mt-0.5 gap-1">
              <Clock className="h-3 w-3" />
              {t('portalPreview.notConfirmed')}
            </Badge>
          )}
        </div>
      </div>
      <p className={cn('text-xs', textSubtle)}>{t('portalPreview.readOnly')}</p>
    </div>
  );
}

function ComponentList({
  title,
  items,
  currency,
}: {
  title: string;
  items: PortalPreviewPayrollComponent[];
  currency: string;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className={cn('mb-2', textFieldLabel)}>{title}</p>
      <ul className="divide-y divide-[#2a3040]/70 overflow-hidden rounded-lg border border-[#2a3040]/70">
        {items.map((item, index) => (
          <li
            key={`${item.code}-${index}`}
            className="flex items-center justify-between gap-3 bg-[#1a1e28]/40 px-3 py-2.5"
          >
            <span className="min-w-0 text-sm text-[#eef0f6]">{item.label || item.code}</span>
            <span
              className={cn(
                'shrink-0 text-sm font-medium',
                item.kind === 'DEDUCTION' ? 'text-[#fca5a5]' : 'text-[#eef0f6]',
              )}
            >
              {item.kind === 'DEDUCTION' && !isBlankDecimal(item.amount) ? '−' : ''}
              {moneyText(item.amount, currency)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AttendanceView({
  data,
  source,
}: {
  data: PortalPreviewAttendance;
  source: PortalPreviewSource;
}) {
  const { t } = useTranslation();
  const fields: Array<{
    key: keyof PortalPreviewAttendance['summary'];
    labelKey: string;
    unitKey: string;
    format: 'days' | 'hours';
  }> = [
    { key: 'periodWorkingDays', labelKey: 'portalPreview.attendance.periodWorkingDays', unitKey: 'portalPreview.daysUnit', format: 'days' },
    { key: 'actualWorkedDays', labelKey: 'portalPreview.attendance.actualWorkedDays', unitKey: 'portalPreview.daysUnit', format: 'days' },
    { key: 'overtimeDays', labelKey: 'portalPreview.attendance.overtimeDays', unitKey: 'portalPreview.daysUnit', format: 'days' },
    { key: 'overtimeHours', labelKey: 'portalPreview.attendance.overtimeHours', unitKey: 'portalPreview.hoursUnit', format: 'hours' },
    { key: 'specialLeaveDays', labelKey: 'portalPreview.attendance.specialLeaveDays', unitKey: 'portalPreview.daysUnit', format: 'days' },
    { key: 'unpaidLeaveDays', labelKey: 'portalPreview.attendance.unpaidLeaveDays', unitKey: 'portalPreview.daysUnit', format: 'days' },
  ];

  return (
    <>
      <SourceBanner source={source} />
      <StatusBar record={data} source={source} />
      <section className={cn(cardClass, 'p-5')}>
        <SectionHeading>{t('portalPreview.attendance.summary')}</SectionHeading>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(({ key, labelKey, unitKey, format }) => (
            <DetailField
              key={key}
              label={t(labelKey)}
              value={format === 'hours' ? decimalText(data.summary[key]) : daysText(data.summary[key])}
              hint={t(unitKey)}
              emphasis={key === 'actualWorkedDays'}
            />
          ))}
        </div>
      </section>
      {data.note ? (
        <section className={cn(cardClass, 'mt-4 p-5')}>
          <SectionHeading>
            <StickyNote className="h-4 w-4 text-[#4ade80]" />
            {t('portalPreview.note')}
          </SectionHeading>
          <p className={cn('whitespace-pre-line text-sm leading-relaxed', textBody)}>{data.note}</p>
        </section>
      ) : null}
    </>
  );
}

function PenaltyStatusBadge({ value }: { value: string }) {
  const { t } = useTranslation();
  const variant =
    value === 'WAIVED' ? 'success' : value === 'ACTIVE' ? 'warning' : value === 'CANCELLED' ? 'finished' : 'secondary';
  return <Badge variant={variant}>{t(`portalPreview.penaltyStatus.${value}`, { defaultValue: value })}</Badge>;
}

function PenaltiesView({
  data,
  source,
}: {
  data: PortalPreviewPenalty;
  source: PortalPreviewSource;
}) {
  const { t } = useTranslation();
  return (
    <>
      <SourceBanner source={source} />
      <StatusBar record={data} source={source} />
      <section className={cn(cardClass, 'mb-4 p-5')}>
        <SectionHeading>{t('portalPreview.tabs.penalties')}</SectionHeading>
        <div className="grid gap-3 sm:grid-cols-2">
          <DetailField
            label={t('portalPreview.penalties.totalAmount')}
            value={moneyText(data.totalAmount, data.currency)}
            emphasis
          />
          <DetailField label={t('portalPreview.penalties.generalReason')} value={data.reason || '—'} />
        </div>
      </section>
      <div className={cn(cardClass, 'overflow-hidden text-[#eef0f6]')}>
        <div className="flex items-center gap-2 border-b border-[#2a3040] px-5 py-4">
          <ReceiptText className="h-4 w-4 text-[#4ade80]" />
          <h2 className="text-sm font-semibold">{t('portalPreview.penalties.items')}</h2>
          <span className={cn('ml-auto text-xs', textSubtle)}>{data.items.length}</span>
        </div>
        <div className="overflow-x-auto">
          {data.items.length === 0 ? (
            <p className={cn('p-5 text-sm', textBody)}>{t('portalPreview.penalties.noItems')}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#2a3040] bg-[#1a1e28]/60">
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-[#4ade80]">
                    {t('portalPreview.penalties.reason')}
                  </th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-[#4ade80]">
                    {t('portalPreview.penalties.amount')}
                  </th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-[#4ade80]">
                    {t('portalPreview.penalties.occurredOn')}
                  </th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-[#4ade80]">
                    {t('portalPreview.penalties.status')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item, index) => (
                  <tr key={`${item.reason}-${index}`} className="border-b border-[#2a3040]/70">
                    <td className="px-4 py-3">{item.reason}</td>
                    <td className="px-4 py-3">{moneyText(item.amount, data.currency)}</td>
                    <td className="px-4 py-3">{formatDay(item.occurredOn)}</td>
                    <td className="px-4 py-3">
                      <PenaltyStatusBadge value={item.penaltyStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {data.items.length === 0 ? (
        <p className={cn('mt-3 flex items-start gap-2 text-xs', textBody)}>
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
          {t('portalPreview.penalties.noItemsHint')}
        </p>
      ) : null}
    </>
  );
}

function PayrollView({
  data,
  source,
}: {
  data: PortalPreviewPayroll;
  source: PortalPreviewSource;
}) {
  const { t } = useTranslation();
  const earnings = data.components.filter((item) => item.kind === 'EARNING');
  const deductions = data.components.filter((item) => item.kind === 'DEDUCTION');
  const hasUnfinalizedTotals =
    isBlankDecimal(data.grossAmount) || isBlankDecimal(data.totalDeduction);

  return (
    <>
      <SourceBanner source={source} />
      <StatusBar record={data} source={source} />
      <section className={cn(cardClass, 'mb-4 p-5')}>
        <SectionHeading>{t('portalPreview.tabs.payroll')}</SectionHeading>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <DetailField
            label={t('portalPreview.payroll.netAmount')}
            value={moneyText(data.netAmount, data.currency)}
            emphasis
          />
          <DetailField
            label={t('portalPreview.payroll.grossAmount')}
            value={moneyText(data.grossAmount, data.currency)}
            hint={isBlankDecimal(data.grossAmount) ? t('portalPreview.payroll.notFinalized') : undefined}
          />
          <DetailField
            label={t('portalPreview.payroll.totalDeduction')}
            value={moneyText(data.totalDeduction, data.currency)}
            hint={isBlankDecimal(data.totalDeduction) ? t('portalPreview.payroll.notFinalized') : undefined}
          />
          <DetailField
            label={t('portalPreview.payroll.baseSalary')}
            value={moneyText(data.baseSalary, data.currency)}
          />
          <DetailField
            label={t('portalPreview.payroll.totalBaseSalary')}
            value={moneyText(data.totalBaseSalary, data.currency)}
          />
          <DetailField
            label={t('portalPreview.payroll.periodSalary')}
            value={moneyText(data.periodSalary, data.currency)}
          />
          <DetailField
            label={t('portalPreview.attendance.periodWorkingDays')}
            value={daysText(data.periodWorkingDays)}
            hint={t('portalPreview.daysUnit')}
          />
          <DetailField
            label={t('portalPreview.attendance.actualWorkedDays')}
            value={daysText(data.actualWorkedDays)}
            hint={t('portalPreview.daysUnit')}
          />
          <DetailField
            label={t('portalPreview.attendance.overtimeDays')}
            value={daysText(data.overtimeDays)}
            hint={t('portalPreview.daysUnit')}
          />
          <DetailField
            label={t('portalPreview.payroll.overtimeHours')}
            value={decimalText(data.overtimeHours)}
            hint={t('portalPreview.hoursUnit')}
          />
          <DetailField
            label={t('portalPreview.payroll.usdtAmount')}
            value={moneyText(data.usdtAmount, 'USDT')}
          />
        </div>
        {hasUnfinalizedTotals ? (
          <p className={cn('mt-3 flex items-start gap-2 text-xs', textBody)}>
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
            {t('portalPreview.payroll.notFinalizedHint')}
          </p>
        ) : null}
      </section>
      {data.components.length > 0 ? (
        <section className={cn(cardClass, 'mb-4 p-5')}>
          <SectionHeading>{t('portalPreview.payroll.components')}</SectionHeading>
          <div className="grid gap-4 lg:grid-cols-2">
            <ComponentList
              title={t('portalPreview.payroll.earnings')}
              items={earnings}
              currency={data.currency}
            />
            <ComponentList
              title={t('portalPreview.payroll.deductions')}
              items={deductions}
              currency={data.currency}
            />
          </div>
        </section>
      ) : null}
      {data.note ? (
        <section className={cn(cardClass, 'mb-4 p-5')}>
          <SectionHeading>
            <StickyNote className="h-4 w-4 text-[#4ade80]" />
            {t('portalPreview.note')}
          </SectionHeading>
          <p className={cn('whitespace-pre-line text-sm leading-relaxed', textBody)}>{data.note}</p>
        </section>
      ) : null}
      <Badge variant="outline" className="gap-1.5">
        <ShieldAlert className="h-3 w-3" />
        {t('portalPreview.payroll.sensitiveNotice')}
      </Badge>
    </>
  );
}

export function PortalPreviewPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const employeeId = searchParams.get('employeeId') ?? '';
  const period = searchParams.get('period') || currentPeriod();
  const tabParam = searchParams.get('tab');
  const tab: PreviewTab =
    tabParam === 'attendance' || tabParam === 'penalties' || tabParam === 'payroll' ? tabParam : 'payroll';
  const [query, setQuery] = useState(searchParams.get('q') ?? '');

  const preview = useQuery({
    queryKey: ['portal-preview', employeeId, period],
    queryFn: () => fetchPortalPreview(employeeId, period),
    enabled: Boolean(employeeId && period),
  });

  const employeeLabel = useMemo(() => {
    if (!preview.data) return query;
    return `${preview.data.employee.employeeCode} · ${preview.data.employee.fullName}`;
  }, [preview.data, query]);

  const updateParams = (next: Record<string, string>) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    setSearchParams(params, { replace: true });
  };

  return (
    <PageContainer>
      <PageHeader title={t('portalPreview.title')} description={t('portalPreview.description')} />

      <div className={cn(cardClass, 'mb-4 grid gap-3 p-4 md:grid-cols-[minmax(0,1.4fr)_220px]')}>
        <div>
          <p className={cn('mb-1', textFieldLabel)}>{t('portalPreview.employee')}</p>
          <EmployeeSuggestInput
            value={employeeId && preview.data ? employeeLabel : query}
            onChange={(value) => {
              setQuery(value);
              if (employeeId) updateParams({ employeeId: '', q: value });
            }}
            onSelect={(employee) => {
              setQuery(`${employee.employeeCode} · ${employee.fullName}`);
              updateParams({
                employeeId: employee.id,
                q: `${employee.employeeCode} · ${employee.fullName}`,
              });
            }}
            placeholder={t('portalPreview.employeePlaceholder')}
          />
        </div>
        <div>
          <p className={cn('mb-1', textFieldLabel)}>{t('common.period')}</p>
          <PeriodSelect value={period} onChange={(value) => updateParams({ period: value })} />
        </div>
      </div>

      {!employeeId ? (
        <div className={cn(cardClass, 'p-8 text-center')}>
          <p className="text-sm text-[#eef0f6]">{t('portalPreview.pickEmployee')}</p>
          <p className={cn('mt-1 text-sm', textSubtle)}>{t('portalPreview.pickEmployeeHint')}</p>
        </div>
      ) : null}

      {employeeId && preview.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full rounded-xl" />
          <div className={cn(cardClass, 'p-5')}>
            <Skeleton className="h-40 w-full rounded-lg" />
          </div>
        </div>
      ) : null}

      {employeeId && preview.isError ? (
        <div className={cn(cardClass, 'p-5')}>
          <p className="text-sm text-[#fca5a5]">{t('portalPreview.loadFailed')}</p>
        </div>
      ) : null}

      {preview.data ? (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#eef0f6]">
                {preview.data.employee.fullName} · {preview.data.employee.employeeCode}
              </p>
              <p className={cn('text-xs', textSubtle)}>{preview.data.employee.departmentCode}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {TABS.map(({ id, icon: Icon, labelKey }) => (
                <Button
                  key={id}
                  variant={tab === id ? 'default' : 'outline'}
                  onClick={() => updateParams({ tab: id })}
                >
                  <Icon className="h-4 w-4" />
                  {t(labelKey)}
                </Button>
              ))}
            </div>
          </div>

          {tab === 'attendance' ? (
            <AttendanceView data={preview.data.attendance} source={preview.data.sources.attendance} />
          ) : null}
          {tab === 'penalties' ? (
            preview.data.penalties ? (
              <PenaltiesView data={preview.data.penalties} source={preview.data.sources.penalties} />
            ) : (
              <div className={cn(cardClass, 'p-5')}>
                <p className="text-sm text-[#fcd34d]">{t('portalPreview.skip.MISSING_FX_RATE')}</p>
              </div>
            )
          ) : null}
          {tab === 'payroll' ? (
            preview.data.payroll ? (
              <PayrollView data={preview.data.payroll} source={preview.data.sources.payroll} />
            ) : (
              <div className={cn(cardClass, 'p-5')}>
                <p className="text-sm text-[#fcd34d]">
                  {t(`portalPreview.skip.${preview.data.skipReason ?? 'NOT_IN_PERIOD'}`, {
                    defaultValue: t('portalPreview.skip.UNKNOWN'),
                  })}
                </p>
              </div>
            )
          ) : null}
        </>
      ) : null}
    </PageContainer>
  );
}
