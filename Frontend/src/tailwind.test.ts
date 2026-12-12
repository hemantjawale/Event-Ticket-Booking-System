// @vitest-environment node
import { build } from 'vite'
import { expect, it } from 'vitest'

it('generates the Tailwind flex utility in the production CSS', async () => {
  const result = await build({ build: { write: false }, logLevel: 'error' })
  const bundles = Array.isArray(result) ? result : [result]
  const files = bundles.flatMap(bundle => 'output' in bundle ? bundle.output : [])
  const flexRule = /\.flex\s*\{\s*display:\s*flex\s*;?\s*\}/

  const hasFlexUtility = files.some(file =>
    file.type === 'asset' && file.fileName.endsWith('.css') && flexRule.test(String(file.source))
  )
  expect(hasFlexUtility, 'Expected .flex { display: flex } in the production CSS').toBe(true)
}, 30_000)
