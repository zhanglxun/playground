import { useEffect, useState } from 'react'

import type { CollectionEntry } from '../save'
import { useGameStore } from '../store/gameStore'
import type { FishCatalog, FishCatalogEntry } from '../themes/shared/boatFishing'
import { FishIcon } from './FishIcon'

interface FishBookProps {
  /** 当前乐园这一本图鉴的条目（`collectionId = 'fish'` 的那些）。 */
  loadEntries: () => Promise<CollectionEntry[]>
}

const RARITY_LABELS = { common: '普通', uncommon: '少见', rare: '稀有' } as const

/**
 * 钓鱼图鉴（规划 §6.4）：按水域分页。钓到过的显示图标、最大尺寸、钓获次数和出没提示；
 * 没钓到的是剪影、名字打问号，只给出没提示。和钓鱼面板同一套白卡片。
 */
export function FishBook({ loadEntries }: FishBookProps) {
  const catalog = useGameStore((state) => state.fishCatalog)
  const open = useGameStore((state) => state.fishBookOpen)
  const setOpen = useGameStore((state) => state.setFishBookOpen)
  if (!catalog || !open) return null
  // 每次打开都重新挂载：从「还在读」开始，读到的是最新的这一本。
  return <OpenFishBook catalog={catalog} loadEntries={loadEntries} onClose={() => setOpen(false)} />
}

function OpenFishBook({
  catalog,
  loadEntries,
  onClose,
}: FishBookProps & { catalog: FishCatalog; onClose: () => void }) {
  const [entries, setEntries] = useState<ReadonlyMap<string, CollectionEntry> | null>(null)
  const [page, setPage] = useState(0)

  useEffect(() => {
    let cancelled = false
    loadEntries()
      .then((list) => {
        if (cancelled) return
        setEntries(
          new Map(
            list
              .filter((entry) => entry.collectionId === 'fish')
              .map((entry) => [entry.entryId, entry]),
          ),
        )
      })
      .catch(() => {
        if (!cancelled) setEntries(new Map())
      })
    return () => {
      cancelled = true
    }
  }, [loadEntries])

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])

  return (
    <FishBookView
      catalog={catalog}
      entries={entries}
      page={page}
      onPage={setPage}
      onClose={onClose}
    />
  )
}

/** 图鉴画面本身（不读状态、不加载）：`entries` 为 null 表示还在读。 */
export function FishBookView({
  catalog,
  entries,
  page,
  onPage,
  onClose,
}: {
  catalog: FishCatalog
  entries: ReadonlyMap<string, CollectionEntry> | null
  page: number
  onPage: (page: number) => void
  onClose: () => void
}) {
  const pages = catalog.pages
  const current = pages[Math.min(page, pages.length - 1)]!
  const total = pages.reduce((sum, item) => sum + item.entries.length, 0)
  const caught = (list: readonly FishCatalogEntry[]) =>
    entries ? list.filter((fish) => entries.has(fish.id)).length : 0
  const collected = caught(pages.flatMap((item) => item.entries))

  return (
    <section className="fish-book" role="dialog" aria-label="钓鱼图鉴">
      <header className="fish-book-heading">
        <strong>钓鱼图鉴</strong>
        <span className="fish-book-progress">
          已收集 {collected} / {total}
        </span>
        <button type="button" className="fishing-cancel" onClick={onClose}>
          关闭 <kbd>Esc</kbd>
        </button>
      </header>
      <nav className="fish-book-tabs" aria-label="水域">
        {pages.map((item, index) => (
          <button
            key={item.label}
            type="button"
            className={item === current ? 'active' : undefined}
            aria-pressed={item === current}
            onClick={() => onPage(index)}
          >
            {item.label}
            <small>
              {caught(item.entries)}/{item.entries.length}
            </small>
          </button>
        ))}
      </nav>
      {entries === null ? (
        <p className="fishing-hint">翻开图鉴……</p>
      ) : (
        <ul className="fish-book-grid">
          {current.entries.map((fish) => (
            <FishCard key={fish.id} fish={fish} entry={entries.get(fish.id)} />
          ))}
        </ul>
      )}
    </section>
  )
}

function FishCard({ fish, entry }: { fish: FishCatalogEntry; entry?: CollectionEntry }) {
  return (
    <li className={entry ? 'fish-book-card' : 'fish-book-card unknown'}>
      <FishIcon look={fish.look} className="fish-book-fish" />
      <div className="fish-book-name">
        <strong>{entry ? fish.name : '？？？'}</strong>
        <span className={`fishing-rarity ${fish.rarity}`}>{RARITY_LABELS[fish.rarity]}</span>
      </div>
      {entry ? (
        <dl className="fish-book-stats">
          <div>
            <dt>最大</dt>
            <dd>{entry.bestSizeCm} cm</dd>
          </div>
          <div>
            <dt>钓到</dt>
            <dd>{entry.catchCount} 条</dd>
          </div>
        </dl>
      ) : null}
      <p className="fish-book-hint">
        {fish.hint}
        {fish.conditionLabel ? `（${fish.conditionLabel}）` : ''}
      </p>
      {entry && <small className="fish-book-habitats">出没：{fish.habitats.join('、')}</small>}
    </li>
  )
}
