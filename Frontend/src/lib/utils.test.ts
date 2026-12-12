import { expect, it } from 'vitest'
import { cn } from '@/lib/utils'

it('overrides padding conditionally and preserves unrelated classes', () => {
  const classes = cn('rounded-md px-2', { 'px-4': true, hidden: false })

  expect(classes.split(' ').sort()).toEqual(['px-4', 'rounded-md'])
})
