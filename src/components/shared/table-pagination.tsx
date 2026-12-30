import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { HoverTip } from '@/components/shared/icon-action';
import { Button } from '@/components/ui/button';
import { textSubtle } from '@/constants/theme';
import { cn } from '@/lib/utils';

interface TablePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  className?: string;
}

export function TablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  className,
}: TablePaginationProps) {
  const { t } = useTranslation();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const canPrev = page > 1;
  const canNext = page < totalPages;

  if (total === 0) return null;

  return (
    <div className={cn('flex items-center justify-between border-t border-[#2a3040] px-5 py-3', className)}>
      <span className={cn('text-xs', textSubtle)}>
        {t('pagination.summary', {
          from: (page - 1) * pageSize + 1,
          to: Math.min(page * pageSize, total),
          total,
        })}
      </span>
      <div className="flex items-center gap-1">
        <HoverTip label={t('pagination.previous')}>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label={t('pagination.previous')}
            disabled={!canPrev}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </HoverTip>
        <span className={cn('min-w-[4rem] text-center text-xs', textSubtle)}>
          {page} / {totalPages}
        </span>
        <HoverTip label={t('pagination.next')}>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label={t('pagination.next')}
            disabled={!canNext}
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </HoverTip>
      </div>
    </div>
  );
}
