import { Banknote, CalendarDays, CalendarRange, Gift, ListOrdered, TrendingUp, Utensils, Wallet } from 'lucide-react';
import type { TagType } from './tag-builder-model';

const icons = {
  thirteenth: Wallet, redEnvelope: Gift,
  monthly: CalendarDays, meal: Utensils, once: Banknote, six: CalendarRange, steps: ListOrdered, raise: TrendingUp,
};

export function TagTypeIcon({ type }: { type: TagType }) {
  const Icon = icons[type];
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#16a34a]/10 text-[#4ade80]">
      <Icon className="size-5" aria-hidden="true" />
    </span>
  );
}
