// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { expect, it } from 'vitest'

it('configures shadcn/ui and builds its primary colors for bg-primary and text-primary-foreground', async () => {
  const config = existsSync('components.json')
    ? JSON.parse(readFileSync('components.json', 'utf8'))
    : null

  expect.soft(config, 'Expected shadcn/ui configuration in components.json').toMatchObject({
    tailwind: { css: 'src/index.css', cssVariables: true },
    aliases: { ui: '@/components/ui', utils: '@/lib/utils' },
  })

  const result = await build({ build: { write: false }, logLevel: 'error' })
  const bundles = Array.isArray(result) ? result : [result]
  const css = bundles.flatMap(bundle => 'output' in bundle ? bundle.output : [])
    .filter(file => file.type === 'asset' && file.fileName.endsWith('.css'))
    .map(file => file.type === 'asset' ? String(file.source) : '')
    .join('\n')

  expect.soft(css.includes('--primary:'), 'Missing primary color').toBe(true)
  expect.soft(css.includes('--primary-foreground:'), 'Missing primary foreground color').toBe(true)
  expect.soft(/\.bg-primary\s*\{[^}]*background-color:/.test(css), 'Missing bg-primary').toBe(true)
  expect.soft(/\.text-primary-foreground\s*\{[^}]*color:/.test(css), 'Missing text-primary-foreground').toBe(true)
}, 30_000)
