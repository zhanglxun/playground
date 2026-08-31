/**
 * Mirrors the real visitor figure geometry from
 * `VisitorRenderer.createModel()` exactly, so the model gallery's reference
 * figure — and every height judgement made against it — transfers to the
 * actual game. If `VisitorRenderer` ever changes these numbers, this file
 * (and `visitorScaleReference.test.ts`, which locks it to the live renderer)
 * must change with it.
 *
 * See docs/planning/建模与场景审核工作台-实施计划.md §3.3.
 */
export const VISITOR_FIGURE_GEOMETRY = {
  headRadius: 0.22,
  headY: 1.12,
  bodyRadius: 0.2,
  bodyLength: 0.34,
  bodyY: 0.72,
  legWidth: 0.12,
  legHeight: 0.34,
  legDepth: 0.13,
  legY: 0.25,
  legOffsetX: 0.1,
} as const

/** Top-of-head height — the scale-reference every gallery cell is judged against. */
export const VISITOR_REFERENCE_HEIGHT =
  VISITOR_FIGURE_GEOMETRY.headY + VISITOR_FIGURE_GEOMETRY.headRadius
