import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Button({ className, type = 'button', ...props }: ComponentProps<'button'>) {
  return <button data-slot="button" type={type}
    className={cn('inline-flex items-center justify-center gap-2 rounded-lg bg-primary text-primary-foreground font-bold disabled:opacity-50', className)}
    {...props} />
}
