import { forwardRef, type ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'sun' | 'dark';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-white hover:bg-lagoon-800',
  secondary: 'bg-mist text-ink hover:bg-mist-dark',
  ghost: 'text-ink-soft hover:bg-mist hover:text-ink',
  danger: 'bg-coral-dark text-white hover:brightness-110',
  sun: 'bg-sun text-ink shadow-[0_6px_18px_-8px_rgba(232,172,18,.8)] hover:bg-sun-light',
  dark: 'bg-white/15 text-white ring-1 ring-inset ring-white/25 hover:bg-white/25',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** Square icon-only button. Needs an aria-label. */
  icon?: boolean;
  /** Tighter padding for toolbars. The 44px tap target stays. */
  size?: 'md' | 'sm';
}

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'secondary', icon = false, size = 'md', className = '', type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-bold transition active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${
        icon ? 'h-11 w-11' : size === 'sm' ? 'gap-1.5 px-3' : 'px-4'
      } ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
});
