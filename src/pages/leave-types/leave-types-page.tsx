import { useState } from 'react';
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
  createLeaveType,
  deleteLeaveType,
  fetchLeaveTypes,
  updateLeaveType,
} from '@/services/leave-type.service';
import { useAuthStore } from '@/stores/auth-store';
import type { LeaveTypeRule } from '@/types/api';

const DEDUCTION_PRESETS = [0, 50, 100];

export function LeaveTypesPage() {
  const { t } = useTranslation();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canWrite = hasPermission(PERMISSION.PAYITEM_WRITE);
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LeaveTypeRule | null>(null);
  const [keyword, setKeyword] = useState('');
  const [label, setLabel] = useState('');
  const [deductionPercent, setDeductionPercent] = useState('100');
  const [enabled, setEnabled] = useState(true);
  const [note, setNote] = useState('');

  const { data: rules = [], isLoading } = useQuery({
    queryKey: ['leave-types'],
    queryFn: () => fetchLeaveTypes(),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['leave-types'] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedPercent = Number(deductionPercent);
      if (
        !keyword.trim() ||
        !label.trim() ||
        !Number.isFinite(parsedPercent) ||
        parsedPercent < 0 ||
        parsedPercent > 100
      ) {
        throw new Error(t('leaveTypes.invalidForm'));
      }
      const payload = {
        keyword: keyword.trim(),
        label: label.trim(),
        deductionPercent: parsedPercent,
        enabled,
        note: note.trim() || null,
      };
      if (editing) {
        return updateLeaveType(editing.id, payload);
      }
      return createLeaveType(payload);
    },
    onSuccess: () => {
      invalidate();
      setDialogOpen(false);
      toast.success(editing ? t('leaveTypes.updated') : t('leaveTypes.created'));
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteLeaveType(id),
    onSuccess: () => {
      invalidate();
      toast.success(t('leaveTypes.deleted'));
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
  });

  const openCreate = () => {
    setEditing(null);
    setKeyword('');
    setLabel('');
    setDeductionPercent('100');
    setEnabled(true);
    setNote('');
    setDialogOpen(true);
  };

  const openEdit = (item: LeaveTypeRule) => {
    setEditing(item);
    setKeyword(item.keyword);
    setLabel(item.label);
    setDeductionPercent(String(item.deductionPercent));
    setEnabled(item.enabled);
    setNote(item.note ?? '');
    setDialogOpen(true);
  };

  const columns: Column<LeaveTypeRule>[] = [
    {
      key: 'keyword',
      header: t('leaveTypes.keyword'),
      render: (item) => <span className="font-mono text-xs">{item.keyword}</span>,
    },
    {
      key: 'label',
      header: t('leaveTypes.label'),
      render: (item) => item.label,
    },
    {
      key: 'deductionPercent',
      header: t('leaveTypes.deductionPercent'),
      render: (item) =>
        item.deductionPercent === 0 ? (
          <Badge variant="success">{t('leaveTypes.paidBadge')}</Badge>
        ) : (
          <Badge variant={item.deductionPercent >= 100 ? 'danger' : 'warning'}>
            -{item.deductionPercent}%
          </Badge>
        ),
    },
    {
      key: 'status',
      header: t('leaveTypes.status'),
      render: (item) => (
        <Badge variant={item.enabled ? 'success' : 'neutral'}>
          {item.enabled ? t('leaveTypes.active') : t('leaveTypes.disabled')}
        </Badge>
      ),
    },
    {
      key: 'note',
      header: t('leaveTypes.note'),
      render: (item) => <span className="text-muted-foreground">{item.note || '—'}</span>,
    },
    ...(canWrite
      ? [
          {
            key: 'actions',
            header: t('common.actions'),
            render: (item: LeaveTypeRule) => (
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
        title={t('leaveTypes.title')}
        subtitle={t('leaveTypes.subtitle')}
        actions={
          canWrite ? (
            <Button onClick={openCreate}>
              <Plus className="mr-2 h-4 w-4" />
              {t('leaveTypes.add')}
            </Button>
          ) : undefined
        }
      />

      <DataTable
        columns={columns}
        data={rules}
        rowKey={(item) => item.id}
        loading={isLoading}
        emptyTitle={t('leaveTypes.emptyTitle')}
        emptyDescription={t('leaveTypes.emptyDescription')}
      />

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? t('leaveTypes.editTitle') : t('leaveTypes.addTitle')}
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
          <div className="space-y-1.5">
            <Label htmlFor="leave-keyword">{t('leaveTypes.keyword')}</Label>
            <Input
              id="leave-keyword"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder={t('leaveTypes.keywordPlaceholder')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="leave-label">{t('leaveTypes.label')}</Label>
            <Input
              id="leave-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={t('leaveTypes.labelPlaceholder')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="leave-percent">{t('leaveTypes.deductionPercent')}</Label>
            <div className="flex items-center gap-2">
              <Input
                id="leave-percent"
                type="number"
                step="5"
                min="0"
                max="100"
                value={deductionPercent}
                onChange={(e) => setDeductionPercent(e.target.value)}
                className="w-28"
              />
              <div className="flex gap-1">
                {DEDUCTION_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={Number(deductionPercent) === preset ? 'primary' : 'secondary'}
                    onClick={() => setDeductionPercent(String(preset))}
                  >
                    {preset === 0 ? t('leaveTypes.paidPreset') : `-${preset}%`}
                  </Button>
                ))}
              </div>
            </div>
            <p className="text-xs text-slate-500">{t('leaveTypes.percentHint')}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="leave-note">{t('leaveTypes.note')}</Label>
            <Input id="leave-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            <span>{t('leaveTypes.active')}</span>
          </label>
        </div>
      </Dialog>
    </PageContainer>
  );
}
