import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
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
import { isRealIsoDay, parseBulkList } from '@/lib/pay-tag-bulk';
import { applyPayTagBulk, previewPayTagBulk } from '@/services/pay-tag.service';
import type { PayTag, PayTagBulkResult, PayTagBulkStatus } from '@/types/api';

const STATUS_TONE: Record<PayTagBulkStatus, string> = {
  ASSIGNED: 'text-[#4ade80]',
  ALREADY_ASSIGNED: 'text-[#9aa3b5]',
  NOT_FOUND: 'text-[#f87171]',
  TERMINATED: 'text-[#fbbf24]',
  DUPLICATE_IN_LIST: 'text-[#fbbf24]',
  MISSING_ANCHOR: 'text-[#f87171]',
  INVALID_ANCHOR: 'text-[#f87171]',
  INVALID_YEAR_END: 'text-[#f87171]',
};

const STATUS_ORDER: PayTagBulkStatus[] = [
  'ASSIGNED',
  'ALREADY_ASSIGNED',
  'NOT_FOUND',
  'TERMINATED',
  'DUPLICATE_IN_LIST',
  'MISSING_ANCHOR',
  'INVALID_ANCHOR',
  'INVALID_YEAR_END',
];

export function PayTagBulkDialog({ tag, onClose }: { tag: PayTag | null; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [anchorOn, setAnchorOn] = useState('');
  const [rateKey, setRateKey] = useState('');
  const [reason, setReason] = useState('');
  const [result, setResult] = useState<PayTagBulkResult | null>(null);
  const [checkedKey, setCheckedKey] = useState('');
  const [stepUp, setStepUp] = useState<null | { retry: () => void }>(null);

  const parsed = useMemo(() => parseBulkList(text), [text]);
  const rates = tag?.rates ?? [];
  const needsRate = rates.length > 0;
  const inputKey = `${anchorOn}\n${rateKey}\n${text}`;
  const anchorValid = !anchorOn || isRealIsoDay(anchorOn);
  const missingAnchor =
    !anchorOn && parsed.rows.some((row) => !row.anchorOn) ? parsed.rows.filter((row) => !row.anchorOn).length : 0;
  const canCheck =
    parsed.rows.length > 0 &&
    parsed.rows.length <= 1000 &&
    anchorValid &&
    missingAnchor === 0 &&
    (!needsRate || Boolean(rateKey));
  const checked = result?.dryRun === true && checkedKey === inputKey;
  const toAssign = checked ? (result?.counts.ASSIGNED ?? 0) : 0;

  const body = () => ({
    ...(anchorOn ? { anchorOn } : {}),
    ...(rateKey ? { rateKey } : {}),
    rows: parsed.rows,
  });

  useEffect(() => {
    setRateKey('');
  }, [tag?.id]);

  const preview = useMutation({
    mutationFn: () => previewPayTagBulk(tag!.id, body()),
    onSuccess: (data) => {
      setResult(data);
      setCheckedKey(inputKey);
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const apply = useMutation({
    mutationFn: () => applyPayTagBulk(tag!.id, { ...body(), reason: reason.trim() }),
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
    setText('');
    setAnchorOn('');
    setReason('');
    setResult(null);
    setCheckedKey('');
    onClose();
  };

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_000_000) {
      toast.error(t('payTags.bulk.fileTooBig'));
      return;
    }
    setText(await file.text());
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <Dialog
      open={Boolean(tag)}
      onClose={close}
      title={t('payTags.bulk.title', { name: tag?.name ?? '' })}
      className="max-w-3xl"
      footer={
        <>
          <Button type="button" variant="outline" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!canCheck || preview.isPending}
            onClick={() => preview.mutate()}
          >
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
        <p className={`text-xs ${textSubtle}`}>{t('payTags.bulk.hint')}</p>
        {needsRate ? (
          <div className="space-y-1">
            <Label>{t('payTags.rate')}</Label>
            <Select value={rateKey} onChange={(event) => setRateKey(event.target.value)} placeholder={t('payTags.ratePick')}>
              {rates.map((rate) => (
                <option key={rate.key} value={rate.key}>
                  {rate.label} · {moneyText(rate.amount)}
                </option>
              ))}
            </Select>
            <p className={`text-xs ${textSubtle}`}>{t('payTags.rateBulkHint')}</p>
          </div>
        ) : null}

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <Label>{t('payTags.bulk.list')}</Label>
            <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
              {t('payTags.bulk.loadFile')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="hidden"
              onChange={(event) => void loadFile(event.target.files?.[0])}
            />
          </div>
          <textarea
            value={text}
            rows={8}
            placeholder={'NV001\nNV002,2026-02-10'}
            className="flex w-full rounded-md border border-[#2a3040] bg-[#1a1e28] px-3 py-2 font-mono text-sm text-[#eef0f6] shadow-xs outline-none focus-visible:border-[#16a34a] focus-visible:ring-[3px] focus-visible:ring-[#16a34a]/50"
            onChange={(event) => setText(event.target.value)}
          />
          <p className={`text-xs ${textSubtle}`}>
            {t('payTags.bulk.parsed', { count: parsed.rows.length })}
            {parsed.rows.length > 1000 ? ` · ${t('payTags.bulk.tooMany')}` : ''}
          </p>
          {parsed.issues.length > 0 ? (
            <ul className="max-h-24 overflow-auto text-xs text-[#f87171]">
              {parsed.issues.slice(0, 20).map((issue) => (
                <li key={issue.line}>
                  {t('payTags.bulk.line', { line: issue.line })}: {issue.text} — {t(`payTags.bulk.issue_${issue.reason}`)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>{t('payTags.bulk.defaultAnchor')}</Label>
            <Input type="date" value={anchorOn} onChange={(event) => setAnchorOn(event.target.value)} />
            {missingAnchor > 0 ? (
              <p className="text-xs text-[#f87171]">{t('payTags.bulk.needAnchor', { count: missingAnchor })}</p>
            ) : null}
          </div>
          <div className="space-y-1">
            <Label>{t('common.reason')}</Label>
            <Input value={reason} onChange={(event) => setReason(event.target.value)} />
          </div>
        </div>

        {result ? (
          <div className="space-y-2">
            <p className="text-sm font-medium text-[#eef0f6]">
              {result.dryRun ? t('payTags.bulk.previewTitle') : t('payTags.bulk.resultTitle')}
              {!result.dryRun || checked ? '' : ` · ${t('payTags.bulk.stale')}`}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {STATUS_ORDER.filter((status) => result.counts[status] > 0).map((status) => (
                <span key={status} className={STATUS_TONE[status]}>
                  {statusLabel(t, status, result.dryRun)}: {result.counts[status]}
                </span>
              ))}
            </div>
            <div className="max-h-56 overflow-auto rounded-md border border-[#2a3040]">
              <table className="w-full text-xs">
                <tbody>
                  {result.rows.map((row, index) => (
                    <tr key={`${row.employeeCode}-${index}`} className="border-b border-[#2a3040] last:border-0">
                      <td className="px-3 py-1.5 font-mono text-[#eef0f6]">{row.employeeCode}</td>
                      <td className="px-3 py-1.5 text-[#9aa3b5]">{row.anchorOn ?? '—'}</td>
                      <td className={`px-3 py-1.5 ${STATUS_TONE[row.status]}`}>
                        {statusLabel(t, row.status, result.dryRun)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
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
    </Dialog>
  );
}

function statusLabel(t: TFunction, status: PayTagBulkStatus, dryRun: boolean) {
  if (status === 'ASSIGNED') {
    return t(dryRun ? 'payTags.bulk.status_WILL_ASSIGN' : 'payTags.bulk.status_ASSIGNED');
  }
  return t(`payTags.bulk.status_${status}`);
}
