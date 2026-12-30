import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PERMISSION } from '@/constants/api-endpoints';
import { cardClass } from '@/constants/theme';
import { getApiErrorMessage, moneyText } from '@/lib/api-client';
import { formatDay } from '@/lib/period';
import {
  generatePeriodAttendance,
  previewPeriodAttendance,
  type PeriodAttendancePreview,
} from '@/services/hr-records.service';
import { useAuthStore } from '@/stores/auth-store';
import type { PenaltyRecord } from '@/types/api';

export function AttendanceGeneratePanel({ period }: { period: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [, setSearchParams] = useSearchParams();
  const has = useAuthStore((s) => s.hasPermission);
  const [result, setResult] = useState<PeriodAttendancePreview | null>(null);
  const [reason, setReason] = useState('');
  const [stepUpOpen, setStepUpOpen] = useState(false);

  const preview = useMutation({
    mutationFn: () => previewPeriodAttendance(period),
    onSuccess: setResult,
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const generate = useMutation({
    mutationFn: () => generatePeriodAttendance(period, reason.trim()),
    onSuccess: (saved) => {
      setResult(saved);
      setReason('');
      toast.success(t('attendanceGenerate.generated', { code: saved.sessionCode ?? '' }));
      setSearchParams((current) => {
        const next = new URLSearchParams(current);
        next.set('period', saved.period);
        next.set('source', 'staging');
        next.delete('status');
        if (saved.sessionId) next.set('importSessionId', saved.sessionId);
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
      void queryClient.invalidateQueries({ queryKey: ['penalties'] });
      void queryClient.invalidateQueries({ queryKey: ['portal-preview'] });
    },
    onError: (error) => {
      const message = getApiErrorMessage(error);
      if (/xac thuc lai|xác thực lại/i.test(message)) {
        setStepUpOpen(true);
        return;
      }
      toast.error(message);
    },
  });

  const canPreview =
    has(PERMISSION.ATTENDANCE_READ) && has(PERMISSION.PENALTY_READ) && has(PERMISSION.PAYITEM_READ);
  const canGenerate =
    has(PERMISSION.ATTENDANCE_STAGING_UPDATE) && has(PERMISSION.PENALTY_STAGING_UPDATE);
  if (!canPreview) return null;

  const shown = result?.period === period ? result : null;
  const busy = preview.isPending || generate.isPending;

  return (
    <div className={`${cardClass} mb-4 space-y-3 p-4`}>
      <div>
        <p className="font-medium text-[#eef0f6]">{t('attendanceGenerate.title')}</p>
        <p className="text-sm text-[#b8bfd0]">{t('attendanceGenerate.hint')}</p>
      </div>
      {!period ? <p className="text-sm text-[#f0c36d]">{t('attendanceGenerate.needPeriod')}</p> : null}
      {canGenerate ? (
        <div className="space-y-1.5">
          <Label htmlFor="attendance-generate-reason">{t('attendanceGenerate.reason')}</Label>
          <Input
            id="attendance-generate-reason"
            value={reason}
            maxLength={1000}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={!period || busy} onClick={() => preview.mutate()}>
          {preview.isPending ? t('common.loading') : t('attendanceGenerate.preview')}
        </Button>
        {canGenerate ? (
          <Button
            disabled={!period || busy || reason.trim().length < 10}
            onClick={() => generate.mutate()}
          >
            {generate.isPending ? t('common.loading') : t('attendanceGenerate.generate')}
          </Button>
        ) : null}
      </div>
      {shown ? (
        <div className="space-y-1.5 text-sm text-[#b8bfd0]">
          <p>
            {t('attendanceGenerate.summary', {
              count: shown.calculatedCount,
              total: shown.employeeCount,
              otDays: moneyText(shown.overtimeDays),
              otHours: moneyText(shown.overtimeHours),
              paid: moneyText(shown.specialLeaveDays),
              unpaid: moneyText(shown.unpaidLeaveDays),
            })}
          </p>
          <p>
            {t('attendanceGenerate.penalties', {
              items: shown.penaltyCount,
              people: shown.penalizedCount,
              amount: moneyText(shown.totalPenalty),
            })}
          </p>
          {shown.skippedCount > 0 ? (
            <p className="text-[#f0c36d]">
              {t('attendanceGenerate.skipped', {
                count: shown.skippedCount,
                codes: shown.skipped.map((row) => row.employeeCode).join(', '),
              })}
            </p>
          ) : null}
          {shown.sessionId ? (
            <p>
              {t('attendanceGenerate.generated', { code: shown.sessionCode ?? '' })}{' '}
              <Link className="text-[#4ade80] underline" to={`/imports/${shown.sessionId}`}>
                {t('attendanceGenerate.openSession')}
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}
      <StepUpDialog
        open={stepUpOpen}
        action="attendance:calculate"
        onClose={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          generate.mutate();
        }}
      />
    </div>
  );
}

export function PenaltyItemsList({ items, editable }: { items: PenaltyRecord['items']; editable: boolean }) {
  const { t } = useTranslation();
  if (!items?.length) return null;
  return (
    <div className="mb-4 text-sm text-[#b8bfd0]">
      <p className="mb-1 font-medium text-[#eef0f6]">{t('attendanceGenerate.details')}</p>
      <ul className="max-h-64 divide-y divide-[#2a3040] overflow-y-auto">
        {items.map((item, index) => (
          <li key={index} className="flex items-start justify-between gap-3 py-1.5">
            <span>
              {item.occurredOn ? `${formatDay(item.occurredOn)} · ` : ''}
              {item.reason}
            </span>
            <span className="shrink-0 tabular-nums text-[#eef0f6]">{moneyText(item.amount)}</span>
          </li>
        ))}
      </ul>
      {editable ? <p className="mt-2 text-xs">{t('attendanceGenerate.adjustHint')}</p> : null}
    </div>
  );
}
