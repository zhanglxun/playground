import { readFileSync, existsSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('..', import.meta.url))

function resolveModule(from: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null
  const base = resolve(dirname(from), specifier)
  const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`]
  return candidates.find((path) => existsSync(path) && statSync(path).isFile()) ?? null
}

/** 从入口出发，只沿静态 import 走（`import type` 与动态 `import()` 不算）。 */
function staticGraph(entry: string): { files: string[]; packages: Set<string> } {
  const seen = new Set<string>()
  const packages = new Set<string>()
  const queue = [entry]
  while (queue.length > 0) {
    const file = queue.pop()!
    if (seen.has(file)) continue
    seen.add(file)
    if (!/\.tsx?$/.test(file)) continue
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(
      /^(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?'([^']+)'/gm,
    )) {
      const specifier = match[1]!
      const target = resolveModule(file, specifier)
      if (target) queue.push(target)
      else if (!specifier.startsWith('.')) packages.add(specifier)
    }
  }
  return { files: [...seen].map((file) => relative(SRC, file)), packages }
}

describe('首屏静态依赖', () => {
  const graph = staticGraph(resolve(SRC, 'main.tsx'))

  it('走得到登录页和书架（守卫本身没失效）', () => {
    expect(graph.files).toContain('ui/LoginScreen.tsx')
    expect(graph.files).toContain('ui/ThemeSelectionScreen.tsx')
  })

  it('不带游戏本体、主题包和 three：一条静态 import 就会让首屏退回 5 MB', () => {
    const heavy = graph.files.filter((file) =>
      /^game\/Game\.ts$|^app\/ParkScreen\.tsx$|^themes\/index\.ts$|^themes\/.*Theme\.ts$|^rendering\//.test(
        file,
      ),
    )
    expect(heavy).toEqual([])
    expect([...graph.packages].filter((name) => name.startsWith('three'))).toEqual([])
  })
})
