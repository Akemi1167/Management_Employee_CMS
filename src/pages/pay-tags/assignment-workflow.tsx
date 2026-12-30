import { useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { toast } from 'sonner';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cardClass, textSubtle } from '@/constants/theme';
import { getApiErrorCode, getApiErrorMessage } from '@/lib/api-client';
import { applyPayTagBulk, correctEmployeePayTag, previewPayTagBulk } from '@/services/pay-tag.service';
import type { PayTag, PayTagPerson } from '@/types/api';
import { buildOperations, fresh, planFor, type Draft, type Operation, type Target } from './assignment-model';
import { AssignmentRows } from './assignment-rows';
import { TagPicker } from './assignment-tags';

export type Session = {
  target: Target;
  title: string;
  people: PayTagPerson[];
  tags: PayTag[];
  initial?: string;
};

type Batch = { operations: Operation[]; index: number; count: number; reason: string };

export function AssignmentWorkflow({ session, close }: { session: Session; close: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { people, tags, target, initial, title } = session;
  const personal = !!target.employeeId;
  const [ids, setIds] = useState<string[]>(initial ? [initial] : []);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [focus, setFocus] = useState(initial ?? '');
  const [checked, setChecked] = useState<Operation[] | null>(null);
  const [retry, setRetry] = useState<Batch | null>(null);
  const challenge = useRef<Batch | null>(null);
  const [interrupted, setInterrupted] = useState(false);
  const [reason, setReason] = useState(t('assignment.defaultReason', { name: title }));
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const plans = useMemo(() => ids.map(id => planFor(tags.find(tag => tag.id === id)!, people, drafts[id] ?? fresh(), personal)),
    [ids, tags, people, drafts, personal]);
  const ready = plans.flatMap(plan => plan.ready);
  const recipients = new Set(ready.map(row => row.code)).size;
  const blocked = plans.find(plan => plan.missing || plan.issues.length || !plan.chosen.length);
  const review = !!checked;
  const corrections = ready.some(row => row.previous);
  const summary = t('assignment.summary', { people: recipients, count: ready.length });

  function refresh() {
    for (const key of ['pay-tag-roster', 'employee', 'employees', 'tag-departments']) {
      void client.invalidateQueries({ queryKey: [key] });
    }
  }

  const preview = useMutation({
    mutationFn: async () => {
      const operations = buildOperations(plans, target);
      for (const op of operations) {
        if (op.type !== 'add') continue;
        setProgress(op.tagName);
        const result = await previewPayTagBulk(op.tagId, op.body);
        const failed = result.rows.find(row => row.status !== 'ASSIGNED');
        if (!failed && op.body.rows[0]?.yearEndAmount) {
          const checkedRows = new Map(result.rows.map(row => [row.employeeCode.toUpperCase(), row]));
          const mismatch = op.body.rows.find(row => {
            const current = checkedRows.get(row.employeeCode.toUpperCase());
            return current?.yearEndAmount !== row.yearEndAmount || current?.anchorOn !== row.anchorOn;
          });
          if (mismatch) throw new Error(`${op.tagName} · ${mismatch.employeeCode}: ${t('payTags.bulk.status_INVALID_YEAR_END')}`);
        }
        if (failed || !result.dryRun || result.counts.ASSIGNED !== op.body.rows.length) {
          const detail = failed ? `${failed.employeeCode}: ${t(`payTags.bulk.status_${failed.status}`)}` : '';
          throw new Error(`${op.tagName} · ${detail} ${t('assignment.changed')}`);
        }
      }
      return operations;
    },
    onSuccess: setChecked,
    onError: err => { setError(getApiErrorMessage(err)); refresh(); },
  });

  const apply = useMutation({
    mutationFn: async (batch: Batch) => {
      // Keep a checkpoint after each confirmed request. An OTP challenge must
      // resume at the pending operation, never replay successful corrections.
      while (batch.index < batch.operations.length) {
        const op = batch.operations[batch.index];
        setProgress(`${op.tagName} · ${batch.index + 1}/${batch.operations.length}`);
        if (op.type === 'correct') {
          await correctEmployeePayTag(op.employeeId, op.tagId, { ...op.body, reason: batch.reason });
          batch.count++;
        } else {
          const result = await applyPayTagBulk(op.tagId, { ...op.body, reason: batch.reason });
          batch.count += result.counts.ASSIGNED;
          if (result.counts.ASSIGNED !== op.body.rows.length) throw new Error(t('assignment.changed'));
        }
        batch.index++;
      }
      return batch.count;
    },
    retry: false,
    onSuccess: count => {
      refresh();
      toast.success(t('assignment.saved', { count }));
      close();
    },
    onError: (err, batch) => {
      const message = getApiErrorMessage(err);
      if (getApiErrorCode(err) === 'STEP_UP_REQUIRED' || /xac thuc lai|xác thực lại/i.test(message)) {
        challenge.current = batch;
        setRetry(batch);
        return;
      }
      refresh();
      setInterrupted(true);
      setError(`${batch.operations[batch.index].tagName}: ${message} ${t('assignment.partial', { count: batch.count })}`);
    },
  });

  const busy = preview.isPending || apply.isPending || !!retry;
  const issueCount = blocked ? blocked.missing + blocked.issues.length : 0;
  const active = plans.find(plan => plan.tag.id === focus);
  function edit(tagId: string) {
    setError('');
    setChecked(null);
    setFocus(tagId);
  }
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className={`text-sm ${textSubtle}`}>
            {review ? t('assignment.review') : !active ? t('assignment.choose') :
              t(personal ? 'assignment.personalEdit' : 'assignment.groupEdit')}
          </p>
        </div>
        <Button variant="outline" disabled={busy} onClick={close}>{t('common.cancel')}</Button>
      </div>
      {!active ? <TagPicker tags={tags} person={personal ? people[0] : undefined} ids={ids} setIds={setIds} /> : (
        <fieldset className="min-w-0 space-y-4" disabled={busy || interrupted}>
          {!personal && !review && plans.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {plans.map(p => (
                <Button key={p.tag.id} variant={focus === p.tag.id ? 'default' : 'outline'} size="sm"
                  aria-pressed={focus === p.tag.id} onClick={() => edit(p.tag.id)}>
                  {p.tag.name} · {p.missing || p.issues.length ? t('tagRows.filters.error') : p.ready.length}
                </Button>
              ))}
            </div>
          )}
          {review && (
            <div className="space-y-2">
              <h3 className="font-semibold text-[#4ade80]">{summary}</h3>
              <p className={`text-sm ${corrections ? 'text-[#fbbf24]' : textSubtle}`}>
                {t(corrections ? 'assignment.caution' : 'assignment.keep')}
              </p>
            </div>
          )}
          {(personal || review ? plans : [active]).map(plan => {
            const id = plan.tag.id;
            return (
              <div key={id} className={personal || review ? '' : `${cardClass} p-4`}>
                <AssignmentRows plan={plan} personal={personal} review={review} draft={drafts[id] ?? fresh()}
                  update={patch => {
                    setError('');
                    setDrafts(old => ({ ...old, [id]: { ...(old[id] ?? fresh()), ...patch } }));
                  }} />
              </div>
            );
          })}
          {review && (
            <Label className="block space-y-2">
              <span>{t('assignment.reason')}</span>
              <Input maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} />
            </Label>
          )}
        </fieldset>
      )}
      <footer className={`${cardClass} sticky bottom-0 z-10 space-y-2 p-4`}>
        {error && <p role="alert" className="text-sm text-[#fbbf24]">{error}</p>}
        {busy && <p role="status" className="text-xs">{t('common.processing')} {progress}</p>}
        {!review && active && <p className="text-sm">
          {blocked ? t(issueCount ? 'assignment.incomplete' : 'assignment.select', { name: blocked.tag.name, count: issueCount }) :
            ready.length ? summary : t('assignment.unchanged')}
        </p>}
        {interrupted ? <Button onClick={close}>{t('common.close')}</Button> : <div className="flex flex-wrap items-center gap-2">
          {!active ? <>
            <span className="text-sm">{t('payTags.dept.tagsPicked', { count: ids.length })}</span>
            <Button className="ml-auto" disabled={!ids.length} onClick={() => edit(ids[0])}>
              {t(personal ? 'assignment.dates' : 'assignment.who')} <ArrowRight />
            </Button>
          </> : review ? <>
            <Button variant="ghost" disabled={busy} onClick={() => edit(focus)}><ArrowLeft />{t('common.edit')}</Button>
            <Button className="ml-auto" disabled={busy || !checked.length || reason.trim().length < 10}
              onClick={() => apply.mutate({ operations: checked, reason: reason.trim(), index: 0, count: 0 })}>
              <Check />{t('assignment.confirm', { count: recipients })}
            </Button>
          </> : <>
            {!initial && <Button variant="ghost" disabled={busy} onClick={() => edit('')}><ArrowLeft />{t('payTags.pick')}</Button>}
            {blocked && !personal && blocked !== active ?
              <Button className="ml-auto" disabled={busy} onClick={() => edit(blocked.tag.id)}>{t('assignment.next')} <ArrowRight /></Button> :
              <Button className="ml-auto" disabled={busy || !!blocked || !ready.length}
                onClick={() => { setError(''); preview.mutate(); }}>
                {t('assignment.review')} <ArrowRight />
              </Button>}
          </>}
        </div>}
      </footer>
      <StepUpDialog open={!!retry} action={corrections ? `employee:pay-tag:${target.employeeId}` : 'pay-tag:write'}
        onVerified={() => {
          if (!retry || challenge.current !== retry) return;
          challenge.current = null;
          apply.mutate({ ...retry });
          setRetry(null);
        }}
        onClose={() => {
          if (challenge.current?.count) {
            refresh();
            setInterrupted(true);
            setError(t('assignment.partial', { count: challenge.current.count }));
          }
          challenge.current = null;
          setRetry(null);
        }} />
    </div>
  );
}
