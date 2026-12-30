import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, type LinkProps } from 'react-router-dom';
import { cn } from '@/lib/utils';

const toneClass = {
  default: 'text-[#9aa3b5] hover:bg-[#1c2030] hover:text-[#eef0f6]',
  primary: 'text-[#4ade80] hover:bg-[#16a34a]/15 hover:text-[#86efac]',
  danger: 'text-[#f87171] hover:bg-[#ef4444]/15 hover:text-[#fecaca]',
} as const;

type Tone = keyof typeof toneClass;

const baseClass =
  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-40';

const tipClass =
  'pointer-events-none fixed z-[80] -translate-x-1/2 whitespace-nowrap rounded-md border border-[#2a3040] bg-[#12151c] px-2 py-1 text-xs font-medium text-[#eef0f6] shadow-lg';

export function HoverTip({ label, children }: { label: string; children: ReactNode }) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ top: number; left: number; above: boolean } | null>(null);

  const show = () => {
    const node = anchorRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const above = rect.bottom + 36 > window.innerHeight;
    setBox({
      top: above ? rect.top - 6 : rect.bottom + 6,
      left: rect.left + rect.width / 2,
      above,
    });
  };

  const hide = () => setBox(null);

  useEffect(() => {
    if (!box) return;
    const close = () => setBox(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [box]);

  return (
    <span
      ref={anchorRef}
      className="inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {box
        ? createPortal(
            <span
              role="tooltip"
              style={{ top: box.top, left: box.left }}
              className={cn(tipClass, box.above && '-translate-y-full')}
            >
              {label}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

export function IconActionButton({
  label,
  tone = 'default',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  tone?: Tone;
  children: ReactNode;
}) {
  return (
    <HoverTip label={label}>
      <button
        type="button"
        aria-label={label}
        className={cn(baseClass, toneClass[tone], className)}
        {...props}
      >
        {children}
      </button>
    </HoverTip>
  );
}

export function IconActionLink({
  label,
  tone = 'default',
  className,
  children,
  ...props
}: Omit<LinkProps, 'children'> & {
  label: string;
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <HoverTip label={label}>
      <Link aria-label={label} className={cn(baseClass, toneClass[tone], className)} {...props}>
        {children}
      </Link>
    </HoverTip>
  );
}
