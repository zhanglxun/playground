import { describe, expect, it } from 'vitest'

describe('theme architecture boundaries', () => {
  it('keeps domain and simulation systems independent from themes and UI/rendering libraries', () => {
    const sources = import.meta.glob<string>(['/src/domain/**/*.ts', '/src/systems/**/*.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    })

    for (const [path, source] of Object.entries(sources)) {
      if (path.endsWith('.test.ts')) continue
      expect(source, path).not.toMatch(/from\s+['"][^'"]*themes(?:\/|['"])/)
      expect(source, path).not.toMatch(/from\s+['"](?:three|react|react-dom|zustand)(?:\/|['"])/)
    }
  })
})
