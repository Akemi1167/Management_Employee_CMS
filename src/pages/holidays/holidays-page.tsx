import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { PERMISSION } from '@/constants/api-endpoints';
import { getApiErrorMessage } from '@/lib/api-client';
import {
  createHoliday,
  deleteHoliday,
  fetchHolidays,
  updateHoliday,
} from '@/services/holiday.service';
import { useAuthStore } from '@/stores/auth-store';
import type { Holiday } from '@/types/api';

const MULTIPLIER_PRESETS = [1.5, 2, 3];
const MAX_RANGE_DAYS = 31;

function expandDateRange(start: string, end: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return [];
  const effectiveEnd = /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= start ? end : start;
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = effectiveEnd.split('-').map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const last = new Date(Date.UTC(ey, em - 1, ed));
  const dates: string[] = [];
  while (cur <= last && dates.length < MAX_RANGE_DAYS) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export function HolidaysPage() {
  const { t } = useTranslation();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canWrite = hasPermission(PERMISSION.PAYITEM_WRITE);
  const queryClient = useQueryClient();

  const currentYear = String(new Date().getFullYear());
  const [year, setYear] = useState(currentYear);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [date, setDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [name, setName] = useState('');
  const [multiplier, setMultiplier] = useState('3');
  const [enabled, setEnabled] = useState(true);
  const [note, setNote] = useState('');

  const { data: holidays = [], isLoading } = useQuery({
    queryKey: ['holidays', year],
    queryFn: () => fetchHolidays({ year: year.trim() || undefined }),
  });

  const rangeDates = useMemo(
    () => (editing ? (date ? [date] : []) : expandDateRange(date.trim(), endDate.trim())),
    [editing, date, endDate],
  );

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['holidays'] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedMultiplier = Number(multiplier);
      if (
        !date.trim() ||
        !name.trim() ||
        !Number.isFinite(parsedMultiplier) ||
        parsedMultiplier < 1
      ) {
        throw new Error(t('holidays.invalidForm'));
      }
      if (editing) {
        await updateHoliday(editing.id, {
          date: date.trim(),
          name: name.trim(),
          overtimeMultiplier: parsedMultiplier,
          enabled,
          note: note.trim() || null,
        });
        return { created: 0, skipped: 0, updated: 1 };
      }

      const dates = expandDateRange(date.trim(), endDate.trim());
      if (dates.length === 0) {
        throw new Error(t('holidays.invalidForm'));
      }
      let created = 0;
      let skipped = 0;
      for (const d of dates) {
        try {
          await createHoliday({
            date: d,
            name: name.trim(),
            overtimeMultiplier: parsedMultiplier,
            enabled,
            note: note.trim() || null,
          });
          created += 1;
        } catch (err) {
          const msg = getApiErrorMessage(err);
          if (dates.length > 1 && /ton tai|exist|409/i.test(msg)) {
            skipped += 1;
            continue;
          }
          throw err;
        }
      }
      return { created, skipped, updated: 0 };
    },
    onSuccess: (res) => {
      invalidate();
      setDialogOpen(false);
      if (res.updated > 0) {
        toast.success(t('holidays.updated'));
      } else if (res.created > 1 || res.skipped > 0) {
        toast.success(
          t('holidays.createdBatch', { count: res.created, skipped: res.skipped }),
        );
      } else {
        toast.success(t('holidays.created'));
      }
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteHoliday(id),
    onSuccess: () => {
      invalidate();
      toast.success(t('holidays.deleted'));
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
  });

  const openCreate = () => {
    const defaultDate = `${year || currentYear}-01-01`;
    setEditing(null);
    setDate(defaultDate);
    setEndDate('');
    setName('');
    setMultiplier('3');
    setEnabled(true);
    setNote('');
    setDialogOpen(true);
  };

  const openEdit = (item: Holiday) => {
    setEditing(item);
    setDate(item.date);
    setEndDate('');
    setName(item.name);
    setMultiplier(String(item.overtimeMultiplier));
    setEnabled(item.enabled);
    setNote(item.note ?? '');
    setDialogOpen(true);
  };

  const columns: Column<Holiday>[] = [
    {
      key: 'date',
      header: t('holidays.date'),
      render: (item) => <span className="font-mono font-medium">{item.date}</span>,
    },
    {
      key: 'name',
      header: t('holidays.name'),
      render: (item) => item.name,
    },
    {
      key: 'multiplier',
      header: t('holidays.multiplier'),
      render: (item) => (
        <Badge variant="secondary">
          ×{item.overtimeMultiplier} ({Math.round(item.overtimeMultiplier * 100)}%)
        </Badge>
      ),
    },
    {
      key: 'status',
      header: t('holidays.status'),
      render: (item) => (
        <Badge variant={item.enabled ? 'success' : 'finished'}>
          {item.enabled ? t('holidays.active') : t('holidays.disabled')}
        </Badge>
      ),
    },
    {
      key: 'note',
      header: t('holidays.note'),
      render: (item) => <span className="text-muted-foreground">{item.note || '—'}</span>,
    },
    ...(canWrite
      ? [
          {
            key: 'actions',
            header: t('common.actions'),
            render: (item: Holiday) => (
              <div className="flex justify-end gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => openEdit(item)}
                  title={t('common.edit')}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => deleteMutation.mutate(item.id)}
                  disabled={deleteMutation.isPending}
                  title={t('common.delete')}
                >
                  <Trash2 className="h-4 w-4 text-red-500" />
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <PageContainer>
      <PageHeader
        title={t('holidays.title')}
        description={t('holidays.subtitle')}
        actions={
          canWrite ? (
            <Button onClick={openCreate}>
              <Plus className="mr-2 h-4 w-4" />
              {t('holidays.add')}
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4 flex items-center gap-3">
        <Label htmlFor="holiday-year" className="text-sm">
          {t('holidays.year')}
        </Label>
        <Input
          id="holiday-year"
          value={year}
          onChange={(e) => setYear(e.target.value)}
          placeholder="2026"
          className="w-28"
        />
      </div>
      {!isLoading && holidays.length === 0 ? (
        <p className="mb-4 text-sm text-[#f0c36d]">{t('holidays.yearEmpty', { year: year.trim() || currentYear })}</p>
      ) : null}

      <DataTable
        columns={columns}
        data={holidays}
        loading={isLoading}
        emptyMessage={t('holidays.emptyDescription')}
      />

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? t('holidays.editTitle') : t('holidays.addTitle')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              {t('common.save')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {editing ? (
            <div className="space-y-1.5">
              <Label htmlFor="holiday-date">{t('holidays.date')}</Label>
              <Input
                id="holiday-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="holiday-date">{t('holidays.fromDate')}</Label>
                  <Input
                    id="holiday-date"
                    type="date"
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      if (endDate && e.target.value > endDate) {
                        setEndDate(e.target.value);
                      }
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="holiday-end-date">{t('holidays.toDate')}</Label>
                  <Input
                    id="holiday-end-date"
                    type="date"
                    min={date || undefined}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>
              {rangeDates.length > 1 && (
                <p className="text-xs text-emerald-400">
                  {t('holidays.rangePreview', {
                    count: rangeDates.length,
                    from: rangeDates[0],
                    to: rangeDates[rangeDates.length - 1],
                  })}
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="holiday-name">{t('holidays.name')}</Label>
            <Input
              id="holiday-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('holidays.namePlaceholder')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="holiday-multiplier">{t('holidays.multiplier')}</Label>
            <div className="flex items-center gap-2">
              <Input
                id="holiday-multiplier"
                type="number"
                step="0.5"
                min="1"
                max="10"
                value={multiplier}
                onChange={(e) => setMultiplier(e.target.value)}
                className="w-28"
              />
              <div className="flex gap-1">
                {MULTIPLIER_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={Number(multiplier) === preset ? 'default' : 'secondary'}
                    onClick={() => setMultiplier(String(preset))}
                  >
                    ×{preset}
                  </Button>
                ))}
              </div>
            </div>
            <p className="text-xs text-slate-500">{t('holidays.multiplierHint')}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="holiday-note">{t('holidays.note')}</Label>
            <Input id="holiday-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            <span>{t('holidays.active')}</span>
          </label>
        </div>
      </Dialog>
    </PageContainer>
  );
}
