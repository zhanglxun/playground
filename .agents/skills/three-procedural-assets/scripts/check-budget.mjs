import console from 'node:console'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const budgetPath = resolve(here, '../resources/asset-budgets.json')
const { budgets } = JSON.parse(readFileSync(budgetPath, 'utf8'))

const args = process.argv.slice(2)

function getFlag(name) {
  const index = args.indexOf(name)
  if (index === -1 || index + 1 >= args.length) return undefined
  return args[index + 1]
}

if (args.includes('--list') || args.length === 0) {
  console.log('Available asset budget categories:')
  for (const [key, item] of Object.entries(budgets)) {
    console.log(`- ${key}: <= ${item.maxTriangles} tris, <= ${item.maxDrawCalls} drawCalls (${item.label})`)
  }
  process.exit(0)
}

const category = getFlag('--category')
const trianglesRaw = getFlag('--triangles')
const drawcallsRaw = getFlag('--drawcalls')

if (!category || trianglesRaw === undefined || drawcallsRaw === undefined) {
  console.error('Usage: node check-budget.mjs --category <key> --triangles <n> --drawcalls <m>')
  process.exit(2)
}

const rule = budgets[category]
if (!rule) {
  console.error(`Unknown category "${category}". Run with --list to see valid keys.`)
  process.exit(2)
}

const triangles = Number(trianglesRaw)
const drawCalls = Number(drawcallsRaw)
if (!Number.isFinite(triangles) || !Number.isFinite(drawCalls) || triangles < 0 || drawCalls < 0) {
  console.error('Invalid numeric arguments for --triangles or --drawcalls.')
  process.exit(2)
}

const violations = []
if (triangles > rule.maxTriangles) {
  violations.push(`triangles ${triangles} > budget ${rule.maxTriangles}`)
}
if (drawCalls > rule.maxDrawCalls) {
  violations.push(`drawCalls ${drawCalls} > budget ${rule.maxDrawCalls}`)
}

if (violations.length > 0) {
  console.error(`[FAIL] ${category} (${rule.label}): ${violations.join('; ')}`)
  console.error(`Notes: ${rule.notes}`)
  process.exit(1)
}

console.log(
  `[PASS] ${category} (${rule.label}): ${triangles}/${rule.maxTriangles} tris, ${drawCalls}/${rule.maxDrawCalls} drawCalls`,
)
