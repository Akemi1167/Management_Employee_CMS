import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Plus, Tags, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { EmployeeSuggestInput } from '@/components/shared/employee-suggest-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { PERMISSION } from '@/constants/api-endpoints';
import { cardClass, textSubtle } from '@/constants/theme';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import { DEFAULT_CUTOFF_DAY } from '@/lib/pay-tag-schedule';
import { fetchEmployee } from '@/services/employee.service';
import { fetchPayTags, fetchTagDepartments, fetchTagRoster } from '@/services/pay-tag.service';
import { resolvePayrollPolicy } from '@/services/payroll-policy.service';
import { useAuthStore } from '@/stores/auth-store';
import type { EmployeeWorkMode, PayTagPerson } from '@/types/api';
import { assignmentDayLabel, firstPayment } from './assignment-model';
import { TagInfo } from './assignment-tags';
import { AssignmentWorkflow, type Session } from './assignment-workflow';
import { fold } from './tag-builder-model';

export function DepartmentTagsPage() {
  const { t } = useTranslation();
  const canUpdate = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_UPDATE));
  const canRead = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_READ));
  const canReadPolicy = useAuthStore((s) => s.hasPermission(PERMISSION.PAYITEM_READ));
  const userId = useAuthStore(s => s.user?.id);
  const [params, setParams] = useSearchParams();
  const employeeId = params.get('employeeId') || '';
  const personal = !!employeeId || params.get('scope') === 'person';
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [departmentCode, setDepartment] = useState('');
  const [mode, setMode] = useState<EmployeeWorkMode | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const tags = useQuery({ queryKey: ['pay-tags'], queryFn: fetchPayTags });
  const departments = useQuery({
    queryKey: ['tag-departments', userId], queryFn: fetchTagDepartments,
    enabled: canRead && !personal,
  });
  const department = departments.data?.items.find(d => d.departmentCode === departmentCode);
  const assignedCount = (departmentCodeValue: string, workMode: EmployeeWorkMode) =>
    departments.data?.items.find(d => d.departmentCode === departmentCodeValue)?.assignedByWorkMode?.[workMode] ?? 0;
  const group = department && mode ? { departmentCode, workMode: mode } : undefined;
  const roster = useQuery({
    queryKey: ['pay-tag-roster', userId, departmentCode, mode],
    queryFn: () => fetchTagRoster(group!), enabled: canRead && !personal && !!group,
  });
  const detail = useQuery({
    queryKey: ['employee', employeeId], queryFn: () => fetchEmployee(employeeId),
    enabled: canRead && !!employeeId,
  });
  const employee = personal ? detail.data : undefined;
  const policy = useQuery({
    queryKey: ['payroll-policy-resolve', employeeId],
    queryFn: () => resolvePayrollPolicy({ employeeId }),
    enabled: canRead && canReadPolicy && !!employee,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const cutoffDay = canReadPolicy && policy.data ? policy.data.policy?.cutoffDay ?? DEFAULT_CUTOFF_DAY : undefined;
  const people: PayTagPerson[] = personal
    ? employee ? [{ ...employee, cutoffDay, payTagAssignments: employee.payTagAssignments ?? [] }] : []
    : group ? roster.data?.items ?? [] : [];
  const counts = new Map<string, number>();
  for (const person of people) {
    for (const row of person.payTagAssignments) counts.set(row.tagId, (counts.get(row.tagId) ?? 0) + 1);
  }
  const catalog = tags.data?.items ?? [];
  const enabled = catalog.filter(tag => tag.enabled);
  const assigned = catalog.filter(tag => counts.has(tag.id));
  const shown = assigned.filter(tag => fold(`${tag.name} ${tag.code}`).includes(fold(filter)));
  const loading = tags.isLoading || (personal ? detail.isLoading || policy.isLoading : departments.isLoading || roster.isLoading);
  const error = tags.error || (personal ? detail.error : departments.error || roster.error);
  const active = !employee || employee.employmentStatus === 'ACTIVE';
  const editable = canUpdate && active && !loading && !error;
  const title = employee ? `${employee.fullName} · ${employee.employeeCode}` :
    `${departmentCode} · ${t(`workMode.${mode}`)}`;

  function open(initial?: string) {
    if (!editable || !people.length || (!employee && !group)) return;
    setSession({ initial, tags: enabled, people, title, target: employee ? { employeeId: employee.id } : { group: group! } });
  }
  function changeScope(person: boolean) {
    setParams(person ? { scope: 'person' } : {}, { replace: true });
    setFilter('');
    setSearch('');
  }

  if (session && canRead && canUpdate) return (
    <PageContainer>
      <AssignmentWorkflow session={session} close={() => { setSession(null); setFilter(''); }} />
    </PageContainer>
  );

  return (
    <PageContainer>
      <PageHeader title={t('nav.departmentTags')} description={t('assignment.hint')}
        actions={<Button asChild variant="outline"><Link to="/pay-tags"><Tags />{t('payTags.title')}</Link></Button>} />
      {!canRead ? <p className={textSubtle}>{t('assignment.permission')}</p> : <>
        <section className={`${cardClass} mb-5 space-y-4 p-4`}>
          <div className="flex flex-wrap gap-2">
            <Button variant={personal ? 'ghost' : 'secondary'} aria-pressed={!personal}
              onClick={() => changeScope(false)}><Building2 />{t('assignment.department')}</Button>
            <Button variant={personal ? 'secondary' : 'ghost'} aria-pressed={personal}
              onClick={() => { if (!personal) changeScope(true); }}><UserRound />{t('assignment.person')}</Button>
          </div>
          {personal ? employee ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">{title}</h2>
                <p className={`text-sm ${textSubtle}`}>
                  {employee.departmentCode} {employee.workMode && `· ${t(`workMode.${employee.workMode}`)}`}
                  {' · '}{t('tagBuilder.anchors.HIRE')}: {employee.hiredAt?.slice(0,10).split('-').reverse().join('/')}
                </p>
              </div>
              <Button variant="outline" onClick={() => changeScope(true)}>{t('assignment.switch')}</Button>
            </div>
          ) : (
            <EmployeeSuggestInput value={search} onChange={setSearch} placeholder={t('tagRows.search')}
              onSelect={e => setParams({ employeeId: e.id }, { replace: true })} />
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Select aria-label={t('payTags.dept.stepDepartment')} className="sm:max-w-md" value={departmentCode}
                onChange={e => { setDepartment(e.target.value); setMode(null); setFilter(''); }}>
                <option value="">{t('payTags.dept.stepDepartment')}</option>
                {departments.data?.items.map(d => {
                  const total = d.byWorkMode.ONLINE + d.byWorkMode.OFFLINE;
                  const assigned = (d.assignedByWorkMode?.ONLINE ?? 0) + (d.assignedByWorkMode?.OFFLINE ?? 0);
                  return (
                    <option key={d.departmentCode} value={d.departmentCode}>
                      {d.departmentCode} · {t('assignment.coverage', { assigned, total })}
                    </option>
                  );
                })}
              </Select>
              {department && (['ONLINE','OFFLINE'] as const).map(item => (
                <Button key={item} variant={mode === item ? 'default' : 'outline'} aria-pressed={mode === item}
                  onClick={() => { setMode(item); setFilter(''); }}>
                  {t(`workMode.${item}`)} · {department.byWorkMode[item]}
                  {' · '}
                  {t('assignment.coverage', {
                    assigned: assignedCount(department.departmentCode, item),
                    total: department.byWorkMode[item],
                  })}
                </Button>
              ))}
            </div>
          )}
          {!personal && departments.data?.items.length ? (
            <p className={`text-sm ${textSubtle}`}>
              {t('assignment.coverageHint', {
                assigned: departments.data.items.reduce(
                  (sum, item) => sum + (item.assignedByWorkMode?.ONLINE ?? 0) + (item.assignedByWorkMode?.OFFLINE ?? 0),
                  0,
                ),
                total: departments.data.items.reduce(
                  (sum, item) => sum + item.byWorkMode.ONLINE + item.byWorkMode.OFFLINE,
                  0,
                ),
              })}
            </p>
          ) : null}
        </section>
        {error ? <p role="alert" className="text-sm text-[#f87171]">{getApiErrorMessage(error)}</p> :
          loading ? <p className={textSubtle}>{t('common.loading')}</p> :
          !personal && !departments.data?.items.length ? <p className={textSubtle}>{t('payTags.dept.noDepartment')}</p> :
          !personal && group && !people.length ? <p className={textSubtle}>{t('payTags.dept.empty')}</p> :
          people.length > 0 && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="flex-1 text-lg font-semibold">{t('assignment.applied')} · {assigned.length}</h2>
                <Input type="search" className="sm:w-56" value={filter} placeholder={t('assignment.search')}
                  onChange={e => setFilter(e.target.value)} />
                {editable && <Button disabled={!enabled.length} onClick={() => open()}><Plus />{t('assignment.add')}</Button>}
              </div>
              {!active && <p className="text-sm text-[#fbbf24]">{t('assignment.inactive')}</p>}
              {!shown.length && <p className={`text-sm ${textSubtle}`}>
                {t(!enabled.length ? 'payTags.dept.noTags' : filter ? 'tagBuilder.noResults' : 'payTags.none')}
              </p>}
              {!!shown.length && <div className={`${cardClass} divide-y divide-[#2a3040]`}>
                {shown.map(tag => {
                  const prior = employee?.payTagAssignments?.find(row => row.tagId === tag.id);
                  const rate = tag.rates?.find(r => r.key === prior?.rateKey);
                  const receipt = prior && firstPayment(tag, {
                    day: prior.anchorOn, previous: prior, old: true, level: prior.rateKey ?? '', cutoffDay, error: '',
                  });
                  return (
                    <div key={tag.id} className="flex flex-wrap items-center gap-3 p-4">
                      <TagInfo tag={tag} />
                      <div className="text-right text-sm tabular-nums">
                        {prior ? <>
                          {t(assignmentDayLabel(tag))}: {prior.anchorOn.split('-').reverse().join('/')} {rate?.label}
                          {receipt && <>
                            <p className={textSubtle}>{t('tagRows.period', { period: receipt.period.split('-').reverse().join('/') })}</p>
                            <p className="text-[#4ade80]">{t('tagRows.first')}: {receipt.date.split('-').reverse().join('/')}
                              {prior.yearEndAmount && ` · ${moneyText(prior.yearEndAmount)} VND`}
                            </p>
                          </>}
                          {prior.endedOn && <p className={textSubtle}>{t('payTags.mealEnd')}: {prior.endedOn.split('-').reverse().join('/')}</p>}
                        </> : t('assignment.assigned', { count: counts.get(tag.id) })}
                      </div>
                      {!tag.enabled ? <span className={textSubtle}>{t('tagBuilder.disabled')}</span> :
                        editable && <Button variant="outline" size="sm" onClick={() => open(tag.id)}>
                          {t(personal ? 'assignment.adjust' : 'assignment.manage')}
                        </Button>}
                    </div>
                  );
                })}
              </div>}
            </section>
          )}
      </>}
    </PageContainer>
  );
}
