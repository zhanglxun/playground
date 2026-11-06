import { createRoot } from 'react-dom/client'
import { FishBookView } from '../../src/ui/FishBook'
import { FISH_CATALOG } from '../../src/themes/coralArchipelago/fishing/fishingRules'
import { TOY_BOOK } from '../../src/themes/coralArchipelago/blindBox/toyBook'
import type { CollectionEntry } from '../../src/save'
import '../../src/styles/global.css'

export function mountToyBookFixture(allDinosaurs = false) {
  document.body.innerHTML = '<div id="toy-book-fixture"></div>'
  const ids = ['car-01', 'mecha-1-head', 'egg-crab', ...(allDinosaurs ? TOY_BOOK.shelves.find((shelf) => shelf.id === 'dino')!.entries.map((item) => item.id) : [])]
  const entries = new Map(ids.map((id) => [id, {
    entryId: id, ownerScope: 'fixture', slotId: 'fixture', collectionId: id.startsWith('egg-') ? 'boxeggs' : 'toys',
    catchCount: 1, bestSizeCm: 1, firstCaughtAt: '2026-11-06T00:00:00Z', lastCaughtAt: '2026-11-06T00:00:00Z',
    schemaVersion: 1, dirty: false, localRevision: 1,
  } satisfies CollectionEntry]))
  createRoot(document.getElementById('toy-book-fixture')!).render(
    <FishBookView catalog={{ ...FISH_CATALOG, toys: TOY_BOOK }} entries={entries} page={-1} onPage={() => {}} onClose={() => {}} />,
  )
}
