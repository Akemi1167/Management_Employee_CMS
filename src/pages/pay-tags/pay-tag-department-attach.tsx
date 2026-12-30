import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { cardClass, textSubtle } from '@/constants/theme';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import { isRealIsoDay } from '@/lib/pay-tag-bulk';
import { fetchEmployees } from '@/services/employee.service';
import { fetchPayrollPolicyDepartments } from '@/services/payroll-policy.service';
import { applyPayTagBulk, previewPayTagBulk } from '@/services/pay-tag.service';
import type { PayTag, PayTagBulkResult } from '@/types/api';

const MODES = ['ONLINE', 'OFFLINE'] as const;
type ProfileMode = (typeof MODES)[number];

type GroupPerson = { employeeCode: string; fullName: string; hiredAt: string };

function profileDay(value: string | null | undefined) {
  const day = value?.slice(0, 10) ?? '';
  return isRealIsoDay(day) ? day : '';
}

async function loadGroup(departmentCode: string, workMode: ProfileMode) {
  const people: GroupPerson[] = [];
  let page = 1;
  let total = 0;
  do {
    const result = await fetchEmployees({
      departmentCode,
      workMode,
      employmentStatus: 'ACTIVE',
      page,
      pageSize: 200,
    });
    total = result.total;
    for (const employee of result.items) {
      if (!employee.employeeCode) continue;
      people.push({
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        hiredAt: profileDay(employee.hiredAt),
      });
    }
    if (result.items.length === 0) break;
    page += 1;
  } while (people.length < total && people.length <= 1000);
  return { people, total };
}

export function PayTagDepartmentAttach({ tags, canUpdate }: { tags: PayTag[]; canUpdate: boolean }) {
  const { t } = useTranslation();
  const departments = useQuery({
    queryKey: ['payroll-policy-departments'],
    queryFn: fetchPayrollPolicyDepartments,
  });
  const [query, setQuery] = useState('');
  const [departmentCode, setDepartmentCode] = useState('');
  const [mode, setMode] = useState<ProfileMode | ''>('');
  const [pickingDepartment, setPickingDepartment] = useState(true);

  const rows = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return (departments.data?.items ?? []).filter(
      (row) => !needle || row.departmentCode.includes(needle),
    );
  }, [departments.data?.items, query]);
  const selected = (departments.data?.items ?? []).find((row) => row.departmentCode === departmentCode) ?? null;
  const group = useQuery({
    queryKey: ['department-tag-people', departmentCode, mode],
    queryFn: () => loadGroup(departmentCode, mode as ProfileMode),
    enabled: Boolean(departmentCode && mode),
  });

  return (
    <section className={`${cardClass} mb-4 space-y-4 p-4`}>
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#eef0f6]">{t('payTags.dept.stepDepartment')}</h2>
          {selected && !pickingDepartment ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setPickingDepartment(true)}>
              {t('payTags.dept.changeDepartment')}
            </Button>
          ) : null}
        </div>
        {selected && !pickingDepartment ? (
          <p className="mt-2 font-mono text-xs text-[#eef0f6]">
            {selected.departmentCode}
            <span className={`ml-2 font-sans ${textSubtle}`}>
              {t('workMode.ONLINE')} {selected.byWorkMode.ONLINE} · {t('workMode.OFFLINE')} {selected.byWorkMode.OFFLINE}
            </span>
          </p>
        ) : (
        <>
        <Input
          className="mt-2"
          value={query}
          placeholder={t('payTags.dept.search')}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
          {departments.isLoading ? (
            <p className={`text-sm ${textSubtle}`}>{t('common.loading')}</p>
          ) : departments.isError ? (
            <p className="text-sm text-[#f87171]">{getApiErrorMessage(departments.error)}</p>
          ) : rows.length === 0 ? (
            <p className={`text-sm ${textSubtle}`}>{t('payTags.dept.noDepartment')}</p>
          ) : (
            rows.map((row) => (
              <button
                key={row.departmentCode}
                type="button"
                onClick={() => {
                  setDepartmentCode(row.departmentCode);
                  setMode('');
                  setPickingDepartment(false);
                }}
                className={
                  row.departmentCode === departmentCode
                    ? 'w-full rounded-lg bg-[#1c2030] px-3 py-2 text-left font-mono text-xs text-[#eef0f6]'
                    : 'w-full rounded-lg px-3 py-2 text-left font-mono text-xs text-[#eef0f6] hover:bg-[#1a1e28]'
                }
              >
                {row.departmentCode}
                <span className={`ml-2 font-sans ${textSubtle}`}>
                  {t('workMode.ONLINE')} {row.byWorkMode.ONLINE} · {t('workMode.OFFLINE')} {row.byWorkMode.OFFLINE}
                </span>
              </button>
            ))
          )}
        </div>
        </>
        )}
      </div>

      {selected ? (
        <div>
          <h2 className="text-sm font-semibold text-[#eef0f6]">{t('payTags.dept.stepMode')}</h2>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {MODES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setMode(item)}
                className={
                  mode === item
                    ? 'rounded-lg border border-[#16a34a] bg-[#16a34a]/10 px-3 py-3 text-left'
                    : 'rounded-lg border border-[#2a3040] px-3 py-3 text-left hover:bg-[#1a1e28]'
                }
              >
                <p className="text-sm font-medium text-[#eef0f6]">{t(`workMode.${item}`)}</p>
                <p className={`text-xs ${textSubtle}`}>
                  {t('payTags.dept.people', { count: selected.byWorkMode[item] })}
                </p>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {selected && mode ? (
        <AssignBoard
          key={`${selected.departmentCode}:${mode}`}
          tags={tags.filter((tag) => tag.enabled)}
          departmentCode={selected.departmentCode}
          mode={mode}
          people={group.data?.people ?? []}
          total={group.data?.total ?? selected.byWorkMode[mode]}
          loadingPeople={group.isLoading}
          peopleError={group.isError ? getApiErrorMessage(group.error) : ''}
          canUpdate={canUpdate}
        />
      ) : null}
    </section>
  );
}

type TagCheck = { tagId: string; name: string; result: PayTagBulkResult };

function tagCaption(tag: PayTag, label: (key: string) => string) {
  if (tag.cadence === 'INSTALLMENTS') return label('payTags.cadence_INSTALLMENTS');
  return `${moneyText(tag.amount)} · ${label(`payTags.cadence_${tag.cadence}`)}`;
}

function AssignBoard({
  tags,
  departmentCode,
  mode,
  people,
  total,
  loadingPeople,
  peopleError,
  canUpdate,
}: {
  tags: PayTag[];
  departmentCode: string;
  mode: ProfileMode;
  people: GroupPerson[];
  total: number;
  loadingPeople: boolean;
  peopleError: string;
  canUpdate: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [personQuery, setPersonQuery] = useState('');
  const [dates, setDates] = useState<Record<string, string>>({});
  const [fillDay, setFillDay] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rateByTag, setRateByTag] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [checks, setChecks] = useState<TagCheck[]>([]);
  const [checkedKey, setCheckedKey] = useState('');
  const [stepUp, setStepUp] = useState<null | { retry: () => void }>(null);
  const selectedTags = tags.filter((tag) => selectedIds.includes(tag.id));
  const missingRate = selectedTags.some((tag) => (tag.rates?.length ?? 0) > 0 && !rateByTag[tag.id]);
  const dateKey = people.map((person) => `${person.employeeCode}:${dates[person.employeeCode] ?? person.hiredAt}`).join('|');
  const selectionKey = selectedTags.map((tag) => `${tag.id}:${rateByTag[tag.id] ?? ''}`).join('|');
  const inputKey = `${departmentCode}|${mode}|${selectionKey}|${dateKey}`;
  const checked = checks.length > 0 && checkedKey === inputKey;
  const toAssign = checked ? checks.reduce((sum, item) => sum + item.result.counts.ASSIGNED, 0) : 0;
  const missingDates = people.filter((person) => !isRealIsoDay(dates[person.employeeCode] ?? person.hiredAt)).length;
  const visible = people.filter((person) => {
    const needle = personQuery.trim().toLowerCase();
    if (!needle) return true;
    return (
      person.employeeCode.toLowerCase().includes(needle) ||
      person.fullName.toLowerCase().includes(needle)
    );
  });

  function anchorOf(person: GroupPerson) {
    return dates[person.employeeCode] ?? person.hiredAt;
  }

  const preview = useMutation({
    mutationFn: async () => {
      if (people.length === 0) throw new Error(t('payTags.dept.empty'));
      if (total > 1000) throw new Error(t('payTags.dept.tooMany', { count: total }));
      if (selectedTags.length === 0) throw new Error(t('payTags.dept.pickTags'));
      if (missingDates > 0) throw new Error(t('payTags.dept.missingDates', { count: missingDates }));
      if (missingRate) throw new Error(t('payTags.ratePick'));
      const rows = people.map((person) => ({ employeeCode: person.employeeCode, anchorOn: anchorOf(person) }));
      const next: TagCheck[] = [];
      for (const tag of selectedTags) {
        const result = await previewPayTagBulk(tag.id, {
          ...(rateByTag[tag.id] ? { rateKey: rateByTag[tag.id] } : {}),
          rows,
        });
        next.push({ tagId: tag.id, name: tag.name, result });
      }
      return next;
    },
    onSuccess: (data) => {
      setChecks(data);
      setCheckedKey(inputKey);
      if (!reason.trim()) {
        setReason(
          t('payTags.dept.reasonDefault', {
            department: departmentCode,
            mode: t(`workMode.${mode}`),
          }),
        );
      }
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const apply = useMutation({
    mutationFn: async () => {
      if (!checked) throw new Error(t('payTags.dept.pickTags'));
      let assigned = 0;
      for (const item of checks) {
        const rows = item.result.rows
          .filter((row) => row.status === 'ASSIGNED')
          .map((row) => ({
            employeeCode: row.employeeCode,
            anchorOn: dates[row.employeeCode] ?? row.anchorOn ?? '',
          }));
        if (rows.length === 0) continue;
        const data = await applyPayTagBulk(item.tagId, {
          ...(rateByTag[item.tagId] ? { rateKey: rateByTag[item.tagId] } : {}),
          rows,
          reason: reason.trim(),
        });
        assigned += data.counts.ASSIGNED;
      }
      return assigned;
    },
    onSuccess: (assigned) => {
      setChecks([]);
      setCheckedKey('');
      setSelectedIds([]);
      toast.success(t('payTags.bulk.done', { count: assigned }));
      void queryClient.invalidateQueries({ queryKey: ['employee'] });
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (error) => {
      const message = getApiErrorMessage(error);
      if (/xac thuc lai|xác thực lại/i.test(message)) {
        setStepUp({ retry: () => apply.mutate() });
        return;
      }
      toast.error(message);
    },
  });

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-[#eef0f6]">{t('payTags.dept.stepTags')}</h2>
        <p className={`mt-1 text-xs ${textSubtle}`}>{t('payTags.dept.anchorHint')}</p>
      </div>
      {peopleError ? <p className="text-sm text-[#f87171]">{peopleError}</p> : null}
      {loadingPeople ? (
        <p className={`text-sm ${textSubtle}`}>{t('common.loading')}</p>
      ) : total > 1000 ? (
        <p className="text-sm text-[#f87171]">{t('payTags.dept.tooMany', { count: total })}</p>
      ) : people.length === 0 ? (
        <p className={`text-sm ${textSubtle}`}>{t('payTags.dept.empty')}</p>
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,0.8fr)]">
          <div className="rounded-lg border border-[#2a3040]">
            <div className="space-y-2 border-b border-[#2a3040] p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-[#eef0f6]">{t('payTags.dept.peopleHeading')}</p>
                <p className={`text-xs ${textSubtle}`}>{t('payTags.dept.people', { count: people.length })}</p>
              </div>
              <Input
                value={personQuery}
                placeholder={t('payTags.dept.findPerson')}
                onChange={(event) => setPersonQuery(event.target.value)}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Input className="w-40" type="date" value={fillDay} onChange={(event) => setFillDay(event.target.value)} />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!isRealIsoDay(fillDay) || visible.length === 0}
                  onClick={() =>
                    setDates((current) => {
                      const next = { ...current };
                      for (const person of visible) next[person.employeeCode] = fillDay;
                      return next;
                    })
                  }
                >
                  {t('payTags.dept.fillVisible')}
                </Button>
                <span className={`text-xs ${textSubtle}`}>{t('payTags.dept.searchKeepsGroup')}</span>
              </div>
            </div>
            <div className="max-h-[28rem] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#141820]">
                  <tr className={`border-b border-[#2a3040] ${textSubtle}`}>
                    <th className="px-3 py-2 font-medium">{t('payTags.dept.person')}</th>
                    <th className="px-3 py-2 font-medium">{t('payTags.dept.code')}</th>
                    <th className="px-3 py-2 font-medium">{t('payTags.dept.anchor')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((person) => (
                    <tr key={person.employeeCode} className="border-b border-[#2a3040]/70">
                      <td className="max-w-[14rem] truncate px-3 py-1.5 text-[#eef0f6]">{person.fullName || person.employeeCode}</td>
                      <td className={`px-3 py-1.5 font-mono ${textSubtle}`}>{person.employeeCode}</td>
                      <td className="px-3 py-1.5">
                        <Input
                          type="date"
                          value={anchorOf(person)}
                          aria-label={t('payTags.dept.anchor')}
                          onChange={(event) =>
                            setDates((current) => ({ ...current, [person.employeeCode]: event.target.value }))
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="rounded-lg border border-[#2a3040]">
            <div className="border-b border-[#2a3040] px-3 py-2">
              <p className="text-sm font-medium text-[#eef0f6]">{t('payTags.dept.tagsHeading')}</p>
              <p className={`text-xs ${textSubtle}`}>{t('payTags.dept.tagsPicked', { count: selectedTags.length })}</p>
            </div>
            <div className="max-h-[28rem] space-y-1 overflow-y-auto p-2">
              {tags.length === 0 ? (
                <p className={`px-2 py-2 text-sm ${textSubtle}`}>{t('payTags.dept.noTags')}</p>
              ) : (
                tags.map((tag) => {
                  const picked = selectedIds.includes(tag.id);
                  const rates = tag.rates ?? [];
                  return (
                    <div key={tag.id} className={picked ? 'rounded-lg bg-[#1c2030] px-2 py-2' : 'rounded-lg px-2 py-2'}>
                      <label className="flex cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={picked}
                          onChange={() =>
                            setSelectedIds((current) =>
                              current.includes(tag.id) ? current.filter((id) => id !== tag.id) : [...current, tag.id],
                            )
                          }
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-[#eef0f6]">{tag.name}</span>
                          <span className={`block text-xs ${textSubtle}`}>{tagCaption(tag, t)}</span>
                        </span>
                      </label>
                      {picked && rates.length > 0 ? (
                        <div className="mt-2 pl-6">
                          <Label>{t('payTags.rate')}</Label>
                          <Select
                            value={rateByTag[tag.id] ?? ''}
                            onChange={(event) => setRateByTag((current) => ({ ...current, [tag.id]: event.target.value }))}
                          >
                            <option value="">{t('payTags.ratePick')}</option>
                            {rates.map((rate) => (
                              <option key={rate.key} value={rate.key}>
                                {rate.label} · {moneyText(rate.amount)}
                              </option>
                            ))}
                          </Select>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
      {canUpdate && people.length > 0 && total <= 1000 ? (
        <div className="space-y-2">
          <div className="space-y-1">
            <Label>{t('payTags.dept.reason')}</Label>
            <Input value={reason} onChange={(event) => setReason(event.target.value)} />
          </div>
          {missingDates > 0 ? (
            <p className="text-xs text-[#f87171]">{t('payTags.dept.missingDates', { count: missingDates })}</p>
          ) : null}
          {checked
            ? checks.map((item) => (
                <p key={item.tagId} className="text-sm text-[#eef0f6]">
                  {t('payTags.dept.summaryLine', {
                    name: item.name,
                    assign: item.result.counts.ASSIGNED,
                    already: item.result.counts.ALREADY_ASSIGNED,
                  })}
                </p>
              ))
            : null}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={
                loadingPeople ||
                selectedTags.length === 0 ||
                missingDates > 0 ||
                missingRate ||
                preview.isPending
              }
              onClick={() => preview.mutate()}
            >
              {t('payTags.bulk.check')}
            </Button>
            <Button
              type="button"
              disabled={!checked || toAssign === 0 || reason.trim().length < 10 || apply.isPending}
              onClick={() => apply.mutate()}
            >
              {t('payTags.dept.attach', { count: selectedTags.length })}
            </Button>
          </div>
        </div>
      ) : null}
      <StepUpDialog
        open={Boolean(stepUp)}
        action="pay-tag:write"
        onClose={() => setStepUp(null)}
        onVerified={() => {
          const retry = stepUp?.retry;
          setStepUp(null);
          retry?.();
        }}
      />
    </div>
  );
}
