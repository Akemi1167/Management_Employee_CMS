import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Copy, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { CreateButton } from '@/components/shared/create-button';
import { IconActionButton } from '@/components/shared/icon-action';
import { StepUpDialog } from '@/components/shared/step-up-dialog';
import { TablePagination } from '@/components/shared/table-pagination';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { PERMISSION } from '@/constants/api-endpoints';
import { cardClass, textBody, textSubtle } from '@/constants/theme';
import { getApiErrorCode, getApiErrorMessage, moneyText } from '@/lib/api-client';
import { createPayTag, deletePayTag, fetchPayTags, updatePayTag, type PayTagInput } from '@/services/pay-tag.service';
import { useAuthStore } from '@/stores/auth-store';
import type { PayTag } from '@/types/api';
import { anchorType } from './assignment-model';
import { fold, groups, isYearEndType, tagType, types, yearEndTypes } from './tag-builder-model';
import { TagTypeIcon } from './tag-builder-type-icon';
import { TagWizard, type Editor } from './tag-builder-wizard';

type Write = { action: 'delete'; id: string } | { action: 'save'; id?: string; body: PayTagInput };
const pageSize = 12;
const queryKey = ['pay-tags'];

export function PayTagsPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const canUpdate = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_UPDATE));
  const tags = useQuery({ queryKey, queryFn: fetchPayTags });
  const catalog = tags.data?.items ?? [];
  const catalogReady = tags.isSuccess && !tags.isFetching;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [deleting, setDeleting] = useState<PayTag | null>(null);
  const [retry, setRetry] = useState<Write | null>(null);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);

  function resetFilters() {
    setQuery('');
    setGroup('');
    setType('');
    setPage(1);
  }

  const write = useMutation({
    mutationFn: async (request: Write) => {
      if (request.action === 'delete') await deletePayTag(request.id);
      else if (request.id) await updatePayTag(request.id, request.body);
      else await createPayTag(request.body);
    },
    onSuccess: (_, request) => {
      if (request.action === 'save') {
        setEditor(null);
        resetFilters();
        toast.success(t('payTags.saved'));
      } else {
        setDeleting(null);
        toast.success(t('payTags.deleted'));
      }
      void client.invalidateQueries({ queryKey });
    },
    onError: (error, request) => {
      const message = getApiErrorMessage(error);
      if (getApiErrorCode(error) === 'STEP_UP_REQUIRED' || /xac thuc lai|xác thực lại/i.test(message)) setRetry(request);
      else toast.error(message);
    },
  });

  const term = fold(query);
  const filtered = catalog.filter((tag) => {
    const family = tag.group && groups.includes(tag.group) ? tag.group : 'OTHER';
    const kind = tagType(tag);
    if ((group && group !== family) || (type && type !== kind)) return false;
    return !term || fold([
      tag.code, tag.name, tag.description, t(`tagBuilder.types.${kind}`), t(`payTags.group_${family}`),
      isYearEndType(kind) ? t(`tagBuilder.hints.${kind}`) : t(`tagBuilder.anchors.${anchorType(tag)}`),
      tag.rates?.map((item) => item.label).join(' '),
    ].join(' ')).includes(term);
  });
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  const hasFilters = Boolean(query || group || type);

  return (
    <PageContainer className="px-3 sm:px-6">
      {canUpdate && editor ? (
        <TagWizard editor={editor} catalog={catalog} catalogReady={catalogReady} saving={write.isPending} verifying={!!retry}
          cancel={() => { setRetry(null); setEditor(null); }}
          save={(body) => write.mutate({ action: 'save', id: editor.mode === 'edit' ? editor.tag.id : undefined, body })} />
      ) : (
        <>
          <PageHeader title={t('payTags.title')} description={t('payTags.hint')}
            actions={
              <>
                <Button asChild variant="outline">
                  <Link to="/department-tags"><Building2 />{t('nav.departmentTags')}</Link>
                </Button>
                {canUpdate && (
                  <CreateButton onClick={() => setEditor({ mode: 'create' })}>
                    <Plus />{t('payTags.create')}
                  </CreateButton>
                )}
              </>
            } />
          {canUpdate && tags.isSuccess && (
            <div className="grid gap-3 md:grid-cols-2">
              {yearEndTypes.map((template) => {
                const existing = catalog.find((tag) => tagType(tag) === template);
                return (
                  <button key={template} type="button" disabled={!catalogReady}
                    className={`${cardClass} flex items-center gap-3 p-4 text-left transition-colors enabled:hover:border-[#16a34a] focus-visible:outline-[#4ade80] disabled:opacity-60`}
                    onClick={() => setEditor(existing ? { mode: 'edit', tag: existing } : { mode: 'create', template })}>
                    <TagTypeIcon type={template} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{t(`tagBuilder.types.${template}`)}</span>
                      <span className={`block text-sm ${textSubtle}`}>{t(`tagBuilder.hints.${template}`)}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-[#4ade80]">
                      {existing ? <Pencil className="size-4" /> : <Plus className="size-4" />}
                      {t(existing ? 'common.edit' : 'common.create')}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <section className={`${cardClass} overflow-hidden`}>
            <div className="flex flex-wrap items-center gap-3 border-b border-[#2a3040] p-4 sm:px-5">
              <h2 className="mr-auto flex items-center gap-2 font-semibold">
                {t('payTags.manage')}
                <span className="rounded-full bg-[#16a34a]/15 px-2 py-0.5 text-xs text-[#4ade80]">{filtered.length}</span>
              </h2>
              <div className="relative min-w-0 flex-[1_1_16rem] xl:max-w-sm">
                <Search className="absolute left-3 top-2.5 size-4 text-[#9aa3b5]" aria-hidden="true" />
                <Input type="search" className="pl-9" value={query} aria-label={t('tagBuilder.search')}
                  placeholder={t('tagBuilder.search')} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
              </div>
              <Select className="min-w-0 flex-[1_1_10rem] xl:max-w-48" aria-label={t('tagBuilder.group')}
                value={group} onChange={(e) => { setGroup(e.target.value); setPage(1); }}>
                <option value="">{t('tagBuilder.allGroups')}</option>
                {groups.map((id) => <option key={id} value={id}>{t(`payTags.group_${id}`)}</option>)}
              </Select>
              <Select className="min-w-0 flex-[1_1_12rem] xl:max-w-56" aria-label={t('tagBuilder.choose')}
                value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
                <option value="">{t('tagBuilder.allTypes')}</option>
                {types.map((id) => <option key={id} value={id}>{t(`tagBuilder.types.${id}`)}</option>)}
              </Select>
              {hasFilters && <Button variant="ghost" size="sm" onClick={resetFilters}>{t('common.reset')}</Button>}
            </div>
            {tags.isError && (
              <div role="alert" className="flex flex-wrap items-center justify-center gap-3 p-5 text-sm text-[#f87171]">
                {getApiErrorMessage(tags.error)}
                <Button variant="outline" size="sm" onClick={() => void tags.refetch()}>{t('tagBuilder.retry')}</Button>
              </div>
            )}
            {!visible.length && !tags.isError && (
              <p role="status" className={`p-10 text-center text-sm ${textSubtle}`}>
                {t(tags.isLoading ? 'common.loading' : hasFilters ? 'tagBuilder.noResults' : 'common.noData')}
              </p>
            )}
            <ul className="divide-y divide-[#2a3040]">
              {visible.map((tag) => (
                <li key={tag.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 hover:bg-[#1c2030] sm:px-5">
                  <div className="flex min-w-0 flex-[2_1_20rem] items-start gap-3">
                    <TagTypeIcon type={tagType(tag)} />
                    <div className="min-w-0 space-y-1 break-words">
                      <h3 className="text-sm font-semibold">
                        {tag.name} {!tag.enabled && <span className="text-xs text-[#fbbf24]">{t('tagBuilder.disabled')}</span>}
                      </h3>
                      <p className={`text-xs ${textSubtle}`}>
                        {tag.code && `${tag.code} · `}
                        {t(`payTags.group_${tag.group || 'OTHER'}`, { defaultValue: tag.group || '' })}
                        {' · '}{isYearEndType(tagType(tag)) ? t('tagRows.period', { period: '12/2026' })
                          : t(`tagBuilder.anchors.${anchorType(tag)}`)}
                      </p>
                      {tag.description && <p className={`text-sm ${textBody}`}>{tag.description}</p>}
                    </div>
                  </div>
                  <CatalogTerms tag={tag} />
                  {canUpdate && (
                    <div className="ml-auto flex items-center gap-1">
                      <IconActionButton label={t('common.edit')} tone="primary" onClick={() => setEditor({ mode: 'edit', tag })}>
                        <Pencil className="size-4" />
                      </IconActionButton>
                      {!isYearEndType(tagType(tag)) && (
                        <IconActionButton label={t('tagBuilder.duplicate')} onClick={() => setEditor({ mode: 'duplicate', tag })}>
                          <Copy className="size-4" />
                        </IconActionButton>
                      )}
                      <IconActionButton label={t('common.delete')} tone="danger" onClick={() => setDeleting(tag)}>
                        <Trash2 className="size-4" />
                      </IconActionButton>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {filtered.length > pageSize && (
              <TablePagination page={current} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />
            )}
          </section>
        </>
      )}
      {canUpdate && deleting && (
        <ConfirmDialog open destructive title={t('tagBuilder.deleteTitle')}
          description={t('tagBuilder.deleteHint', { name: deleting.name })} confirmLabel={t('common.delete')}
          loading={write.isPending || !!retry}
          onClose={() => { if (!write.isPending) { setRetry(null); setDeleting(null); } }}
          onConfirm={() => write.mutate({ action: 'delete', id: deleting.id })} />
      )}
      <StepUpDialog open={canUpdate && !!retry} action="pay-tag:write" onClose={() => setRetry(null)}
        onVerified={() => { if (canUpdate && retry) write.mutate(retry); setRetry(null); }} />
    </PageContainer>
  );
}

function CatalogTerms({ tag }: { tag: PayTag }) {
  const { t } = useTranslation();
  const type = tagType(tag);
  const money = (value: string | null) => value == null ? '—' : `${moneyText(value)} ${tag.currency}`;
  return (
    <div className="min-w-0 flex-[1_1_14rem] space-y-1 break-words text-sm">
      <p className={`text-xs ${textSubtle}`}>
        {t(`tagBuilder.types.${type}`)}
        {type === 'raise' && ` · ${t(`tagBuilder.repeatOptions.${tag.cadence}`)}`}
      </p>
      {isYearEndType(type) && <p>{t(`tagBuilder.hints.${type}`)}</p>}
      {type === 'steps' && tag.installments?.length ? (
        <details>
          <summary className="cursor-pointer">{t('tagBuilder.payments', { count: tag.installments.length })}</summary>
          {tag.installments.map((row, i) => (
            <p key={i} className={textBody}>{t('tagBuilder.offset', { n: row.monthsAfterAnchor })} · {money(row.amount)}</p>
          ))}
        </details>
      ) : tag.rates?.length ? (
        <details>
          <summary className="cursor-pointer">{t('tagBuilder.rates', { count: tag.rates.length })}</summary>
          {tag.rates.map((row) => <p key={row.key} className={textBody}>
            {type === 'redEnvelope' ? t('tagBuilder.yearEnd.year', { n: row.key.slice(5) }) : row.label} · {money(row.amount)}
          </p>)}
        </details>
      ) : !isYearEndType(type) && <p className="font-medium tabular-nums">{money(tag.amount)}</p>}
    </div>
  );
}
