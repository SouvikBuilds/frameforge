import type { ComponentProps } from 'react'
// shadcn/ui button pattern with compact editor variants and a native button.
export function Button({
  className = '',
  variant = 'ghost',
  size = 'icon',
  type = 'button',
  ...props
}: ComponentProps<'button'> & {
  variant?: 'ghost' | 'default' | 'outline' | 'subtle'
  size?: 'icon' | 'sm' | 'md'
}) {
  return (
    <button
      data-slot="button"
      data-variant={variant}
      data-size={size}
      type={type}
      aria-label={props['aria-label'] ?? props.title}
      className={
        'inline-flex items-center justify-center shrink-0 gap-2 whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-35 ' +
        className
      }
      {...props}
    />
  )
}
