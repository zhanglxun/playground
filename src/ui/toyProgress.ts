import type { CollectionEntry } from '../save'
import type { ToyCatalog } from '../themes/shared/boatFishing'

/** 盲盒的总进度：玩具拿到几件 / 一共几件（空箱彩蛋不算，规划 1.15.0 B3）。 */
export function toyProgress(catalog: ToyCatalog, entries: ReadonlyMap<string, CollectionEntry>) {
  const toys = catalog.shelves.filter((shelf) => shelf.id !== 'egg').flatMap((shelf) => shelf.entries)
  return [toys.filter((toy) => entries.has(toy.id)).length, catalog.total] as const
}

/** 一个架子的进度。 */
export function shelfProgress(
  shelf: ToyCatalog['shelves'][number],
  entries: ReadonlyMap<string, CollectionEntry>,
) {
  return [shelf.entries.filter((toy) => entries.has(toy.id)).length, shelf.entries.length] as const
}
