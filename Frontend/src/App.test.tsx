import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { expect, it } from 'vitest'
import App from './App'

it('renders a visible top-level heading with an accessible name', () => {
  render(<App />)

  expect(screen.getByRole('heading', { level: 1, name: /\S/ })).toBeVisible()
})
