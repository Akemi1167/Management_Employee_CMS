import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { textSubtle } from '@/constants/theme';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import { isRealIsoDay } from '@/lib/pay-tag-bulk';
import { fetchEmployees } from '@/services/employee.service';
import { fetchPayrollPolicyDepartments } from '@/services/payroll-policy.service';
import { applyPayTagBulk, previewPayTagBulk } from '@/services/pay-tag.service';
import type { PayTag, PayTagBulkResult } from '@/types/api';

const MODES = ['ONLINE', 'OFFLINE'] as const;
type ProfileMode = (typeof MODES)[number];

async function employeeCodes(departmentCode: string, workMode: ProfileMode) {
  const codes: string[] = [];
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
      if (employee.employeeCode) codes.push(employee.employeeCode);
    }
    if (result.items.length === 0) break;
    page += 1;
  } while (codes.length < total && codes.length <= 1000);
  return { codes, total };
}

export function PayTagDepartmentDialog({ tag, onClose }: { tag: PayTag | null; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const departments = useQuery({
    queryKey: ['payroll-policy-departments'],
    queryFn: fetchPayrollPolicyDepartments,
    enabled: Boolean(tag),
  });
  const [choice, setChoice] = useState('');
  const [anchorOn, setAnchorOn] = useState('');
  const [rateKey, setRateKey] = useState('');
  const [reason, setReason] = useState('');
  const [result, setResult] = useState<PayTagBulkResult | null>(null);
  const [checkedKey, setCheckedKey] = useState('');
  const [stepUp, setStepUp] = useState<null | { retry: () => void }>(null);

  const rates = tag?.rates ?? [];
  const needsRate = rates.length > 0;
  const [departmentCode = '', mode = ''] = choice.split('::');
  const profileMode: ProfileMode | null = mode === 'ONLINE' || mode === 'OFFLINE' ? mode : null;
  const inputKey = `${choice}|${anchorOn}|${rateKey}`;
  const checked = result?.dryRun === true && checkedKey === inputKey;
  const toAssign = checked ? (result?.counts.ASSIGNED ?? 0) : 0;
  const canCheck = Boolean(tag && profileMode && departmentCode && isRealIsoDay(anchorOn) && (!needsRate || rateKey));

  const rows = useMemo(() => departments.data?.items ?? [], [departments.data?.items]);

  useEffect(() => {
    setChoice('');
    setAnchorOn('');
    setRateKey('');
    setReason('');
    setResult(null);
    setCheckedKey('');
  }, [tag?.id]);

  const preview = useMutation({
    mutationFn: async () => {
      if (!tag || !profileMode) throw new Error(t('payTags.dept.pick'));
      const { codes, total } = await employeeCodes(departmentCode, profileMode);
      if (codes.length === 0) throw new Error(t('payTags.dept.empty'));
      if (total > 1000) throw new Error(t('payTags.dept.tooMany', { count: total }));
      return previewPayTagBulk(tag.id, {
        anchorOn,
        ...(rateKey ? { rateKey } : {}),
        rows: codes.map((employeeCode) => ({ employeeCode })),
      });
    },
    onSuccess: (data) => {
      setResult(data);
      setCheckedKey(inputKey);
      if (!reason.trim()) {
        setReason(
          t('payTags.dept.reasonDefault', {
            department: departmentCode,
            mode: t(`workMode.${profileMode}`),
          }),
        );
      }
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const apply = useMutation({
    mutationFn: () => {
      if (!tag || !result) throw new Error(t('payTags.dept.pick'));
      const rowsToAssign = result.rows
        .filter((row) => row.status === 'ASSIGNED')
        .map((row) => ({ employeeCode: row.employeeCode, anchorOn: row.anchorOn ?? anchorOn }));
      return applyPayTagBulk(tag.id, {
        anchorOn,
        ...(rateKey ? { rateKey } : {}),
        rows: rowsToAssign,
        reason: reason.trim(),
      });
    },
    onSuccess: (data) => {
      setResult(data);
      setCheckedKey('');
      toast.success(t('payTags.bulk.done', { count: data.counts.ASSIGNED }));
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

  const close = () => {
    if (preview.isPending || apply.isPending) return;
    onClose();
  };

  return (
    <>
      <Dialog
        open={Boolean(tag)}
        onClose={close}
        title={t('payTags.dept.title', { name: tag?.name ?? '' })}
        className="max-w-lg"
        footer={
          <>
            <Button type="button" variant="outline" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button type="button" variant="outline" disabled={!canCheck || preview.isPending} onClick={() => preview.mutate()}>
              {t('payTags.bulk.check')}
            </Button>
            <Button
              type="button"
              disabled={toAssign === 0 || reason.trim().length < 10 || apply.isPending}
              onClick={() => apply.mutate()}
            >
              {t('payTags.bulk.apply', { count: toAssign })}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className={`text-xs ${textSubtle}`}>{t('payTags.dept.hint')}</p>
          <div className="space-y-1">
            <Label>{t('payTags.dept.group')}</Label>
            <Select className="mt-1" value={choice} onChange={(event) => { setChoice(event.target.value); setResult(null); }}>
              <option value="">{t('payTags.dept.pick')}</option>
              {rows.map((row) => (
                <optgroup key={row.departmentCode} label={row.departmentCode}>
                  {MODES.map((itemMode) => (
                    <option key={itemMode} value={`${row.departmentCode}::${itemMode}`}>
                      {t(`workMode.${itemMode}`)} ({row.byWorkMode[itemMode]})
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
            {departments.isError ? (
              <p className="text-xs text-[#f87171]">{getApiErrorMessage(departments.error)}</p>
            ) : null}
          </div>
          {needsRate ? (
            <div className="space-y-1">
              <Label>{t('payTags.rate')}</Label>
              <Select value={rateKey} onChange={(event) => setRateKey(event.target.value)}>
                <option value="">{t('payTags.ratePick')}</option>
                {rates.map((rate) => (
                  <option key={rate.key} value={rate.key}>
                    {rate.label} · {moneyText(rate.amount)}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          <div className="space-y-1">
            <Label>{t('payTags.dept.anchor')}</Label>
            <Input type="date" value={anchorOn} onChange={(event) => setAnchorOn(event.target.value)} />
            <p className={`text-xs ${textSubtle}`}>{t('payTags.dept.anchorHint')}</p>
          </div>
          {checked && result ? (
            <p className="text-sm text-[#eef0f6]">
              {t('payTags.dept.summary', {
                assign: result.counts.ASSIGNED,
                already: result.counts.ALREADY_ASSIGNED,
              })}
            </p>
          ) : null}
          <div className="space-y-1">
            <Label>{t('payTags.dept.reason')}</Label>
            <Input value={reason} onChange={(event) => setReason(event.target.value)} />
          </div>
        </div>
      </Dialog>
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
    </>
  );
}
