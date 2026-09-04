/**
 * The one number the model gallery measures everything against: how tall a
 * visitor is, top of head, in world units.
 *
 * This file used to also mirror the visitor's full geometry (head radius,
 * body length, leg offsets…) so the gallery could rebuild the figure from
 * constants. That mirror is gone: the gallery now calls
 * `rendering/visitors/visitorFigure.ts` — the same builder the game's crowd
 * uses — so there is no second copy left to drift. It drifted exactly once,
 * on 2026-09-01, when visitors gained arms, hair and accessories and the
 * gallery's ruler silently stayed the old head-and-torso.
 *
 * What remains is the *contract*: the head top sits at 1.34, and
 * `visitorScaleReference.test.ts` locks that to the live renderer. Head and
 * torso dimensions may not move without updating this number, because every
 * "约为游客身高 N 倍" reading in the gallery divides by it. Accessories are
 * free to sit above it — a hat is allowed to be taller than its wearer.
 *
 * See docs/planning/milestones/建模与场景审核工作台-实施计划.md §3.3.
 */

/** Head sphere centre height in `visitorFigure.ts`. */
const VISITOR_HEAD_Y = 1.12
/** Head sphere radius in `visitorFigure.ts`. */
const VISITOR_HEAD_RADIUS = 0.22

/** Top-of-head height — the scale reference every gallery cell is judged against. */
export const VISITOR_REFERENCE_HEIGHT = VISITOR_HEAD_Y + VISITOR_HEAD_RADIUS
