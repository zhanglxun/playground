import './FishBook.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CollectionEntry } from '../save'
import { useGameStore } from '../store/gameStore'
import type { FishCatalog, FishCatalogEntry } from '../themes/shared/boatFishing'
import { FishIcon } from './FishIcon'
import { FishPreview } from './FishPreview'

interface FishBookProps {
  loadEntries: () => Promise<CollectionEntry[]>
}
const RARITY_LABELS = { common: '普通', uncommon: '少见', rare: '稀有' } as const

/** 宝物和海图是「找到」的，不是「钓到」的：没有尺寸和次数，只记哪天找到。 */
const isFindKind = (kind: FishCatalogEntry['kind']) => kind === 'treasure' || kind === 'chart'

const BOOK_COLLECTIONS = new Set(['fish', 'oddities', 'treasures', 'charts'])

/** 卡片上的图：鱼和怪东西画侧面图标，宝物画 emoji。 */
function EntryIcon({ fish, className }: { fish: FishCatalogEntry; className?: string }) {
  if (fish.emoji)
    return (
      // 用 <b> 不用 <span>：`.fish-book-image > span` 是角落里「未发现」那行小字的样式。
      <b className={`fish-book-emoji ${className ?? ''}`} aria-hidden="true">
        {fish.emoji}
      </b>
    )
  return <FishIcon look={fish.look} className={className} />
}

export function FishBook({ loadEntries }: FishBookProps) {
  const catalog = useGameStore((state) => state.fishCatalog)
  const open = useGameStore((state) => state.fishBookOpen)
  const setOpen = useGameStore((state) => state.setFishBookOpen)
  const selection = useGameStore((state) => state.fishBookSelection)
  if (!catalog || !open) return null
  return (
    <OpenFishBook
      catalog={catalog}
      loadEntries={loadEntries}
      initialSelection={selection}
      onClose={() => setOpen(false)}
    />
  )
}

function OpenFishBook({
  catalog,
  loadEntries,
  onClose,
  initialSelection,
}: FishBookProps & {
  catalog: FishCatalog
  onClose: () => void
  initialSelection: string | null
}) {
  const [entries, setEntries] = useState<ReadonlyMap<string, CollectionEntry> | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [page, setPage] = useState(-1)
  useEffect(() => {
    let cancelled = false
    loadEntries()
      .then((list) => {
        if (!cancelled)
          setEntries(
            new Map(
              // 鱼、怪东西、宝物三本收集的 id 互不重复，放进同一张表。
              list
                .filter((entry) => BOOK_COLLECTIONS.has(entry.collectionId))
                .map((entry) => [entry.entryId, entry]),
            ),
          )
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [loadEntries, attempt])
  return (
    <FishBookView
      catalog={catalog}
      entries={entries}
      page={page}
      onPage={setPage}
      onClose={onClose}
      initialSelection={initialSelection}
      failed={failed}
      onRetry={() => {
        setFailed(false)
        setAttempt((value) => value + 1)
      }}
    />
  )
}

export function FishBookView({
  catalog,
  entries,
  page,
  onPage,
  onClose,
  initialSelection = null,
  failed = false,
  onRetry,
}: {
  catalog: FishCatalog
  entries: ReadonlyMap<string, CollectionEntry> | null
  page: number
  onPage: (page: number) => void
  onClose: () => void
  initialSelection?: string | null
  failed?: boolean
  onRetry?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState<string | null>(initialSelection)
  const [filter, setFilter] = useState<'all' | 'caught' | 'unknown'>('all')
  useLayoutEffect(() => {
    const node = dialog.current!,
      previous = document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true })
    }
  }, [])
  const pages = catalog.pages
  const all = pages.flatMap((item) => item.entries)
  // 「怪东西」「海图」是排在最后的标签页，不算进鱼的收集进度（`all` 里没有它们）。
  const extraPages = [catalog.extras, catalog.charts].filter(
    (item): item is NonNullable<typeof item> => Boolean(item),
  )
  const everything = [...all, ...extraPages.flatMap((item) => item.entries)]
  const current =
    page < 0
      ? null
      : page >= pages.length
        ? (extraPages[page - pages.length] ?? null)
        : pages[Math.min(page, pages.length - 1)]
  const isExtra = (item: unknown) => extraPages.some((extra) => extra === item)
  const caught = (list: readonly FishCatalogEntry[]) =>
    entries ? list.filter((fish) => entries.has(fish.id)).length : 0
  const visible = (current?.entries ?? all).filter(
    (fish) =>
      filter === 'all' || (filter === 'caught' ? entries?.has(fish.id) : !entries?.has(fish.id)),
  )
  const fish = everything.find((item) => item.id === selected)
  const unlocked = (
    extraPages.find((extra) => fish && extra.entries.includes(fish))?.entries ?? all
  ).filter((item) => entries?.has(item.id))
  const switchFish = (direction: number) => {
    const index = unlocked.findIndex((item) => item.id === selected)
    setSelected(unlocked[(index + direction + unlocked.length) % unlocked.length]?.id ?? null)
  }
  return (
    <dialog
      ref={dialog}
      className="fish-book"
      aria-label="钓鱼图鉴"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }}
      onKeyUp={(event) => event.stopPropagation()}
    >
      <header className="fish-book-heading">
        <div>
          <small className="fish-book-eyebrow">CORAL ARCHIPELAGO</small>
          <strong>海洋观察册</strong>
        </div>
        <span className="fish-book-progress">
          {failed
            ? '暂未读取记录'
            : entries === null
              ? '读取中…'
              : `已收集 ${caught(all)} / ${all.length}`}
        </span>
        <button type="button" className="fishing-cancel" onClick={onClose} aria-label="关闭图鉴">
          关闭 <kbd>Esc</kbd>
        </button>
      </header>
      <nav className="fish-book-tabs" aria-label="水域">
        <button
          type="button"
          className={!current ? 'active' : undefined}
          aria-pressed={!current}
          onClick={() => onPage(-1)}
        >
          全部
          <small>
            {caught(all)}/{all.length}
          </small>
        </button>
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
        {extraPages.map((extra, index) => (
          <button
            key={extra.label}
            type="button"
            className={current === extra ? 'active is-extras' : 'is-extras'}
            aria-pressed={current === extra}
            onClick={() => onPage(pages.length + index)}
          >
            {extra === catalog.charts ? '🗺️' : '🧭'} {extra.label}
            <small>
              {caught(extra.entries)}/{extra.entries.length}
            </small>
          </button>
        ))}
      </nav>
      {current && !isExtra(current) && catalog.zoneGuides?.[current.label] && (
        // 这片水在海上长什么样：照着水的颜色去找。
        <p className="fish-book-zone-guide">
          📍 <b>{current.label}</b>：{catalog.zoneGuides[current.label]}
        </p>
      )}
      <div className="fish-book-filter" aria-label="收集状态">
        {(['all', 'caught', 'unknown'] as const).map((value, index) => (
          <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {['全部', '已收集', '未发现'][index]}
          </button>
        ))}
        <small>点击鱼卡，近距离观察</small>
      </div>
      {failed ? (
        <div className="fish-book-empty" role="alert">
          图鉴暂时未能加载。<button onClick={onRetry}>重试</button>
        </div>
      ) : entries === null ? (
        <p className="fishing-hint">翻开图鉴……</p>
      ) : (
        <ul className="fish-book-grid">
          {visible.map((item) => (
            <FishCard
              key={item.id}
              fish={item}
              entry={entries.get(item.id)}
              onSelect={() => setSelected(item.id)}
            />
          ))}
          {visible.length === 0 && <li className="fish-book-empty">这里还没有符合条件的鱼。</li>}
        </ul>
      )}
      {fish && entries && (
        <FishObservation
          key={fish.id}
          fish={fish}
          entry={entries.get(fish.id)}
          zoneGuides={catalog.zoneGuides}
          onClose={() => setSelected(null)}
          onPrevious={
            unlocked.length > 1 && entries.has(fish.id) ? () => switchFish(-1) : undefined
          }
          onNext={unlocked.length > 1 && entries.has(fish.id) ? () => switchFish(1) : undefined}
        />
      )}
    </dialog>
  )
}

function FishCard({
  fish,
  entry,
  onSelect,
}: {
  fish: FishCatalogEntry
  entry?: CollectionEntry
  onSelect: () => void
}) {
  return (
    <li className={entry ? 'fish-book-card' : 'fish-book-card unknown'}>
      <button
        className="fish-book-card-button"
        onClick={onSelect}
        aria-label={entry ? `观察${fish.name}` : `查看未发现鱼的线索：${fish.hint}`}
      >
        <div className="fish-book-image">
          <EntryIcon fish={fish} className="fish-book-fish" />
          {!entry && fish.kind && (
            // 「怪东西」页没找到的：剪影上再挂一个小问号，一看就知道「还没找到」。
            <i className="fish-book-unknown-mark" aria-hidden="true">
              ?
            </i>
          )}
          <span>{entry ? '观察 ↗' : '未发现'}</span>
        </div>
        <div className="fish-book-name">
          <strong>{entry ? fish.name : '？？？'}</strong>
          <span className={`fishing-rarity ${fish.rarity}`}>{RARITY_LABELS[fish.rarity]}</span>
        </div>
        <p className="fish-book-hint">
          {fish.hint}
          {fish.conditionLabel && !fish.whereToFind ? `（${fish.conditionLabel}）` : ''}
        </p>
        {fish.whereToFind && <p className="fish-book-where">📍 {fish.whereToFind}</p>}
        {entry && !isFindKind(fish.kind) && (
          <span className="fish-book-card-record">
            最大 {entry.bestSizeCm} cm
            <span>
              {entry.catchCount} {fish.kind === 'oddity' ? '次' : '条'}
            </span>
          </span>
        )}
        {entry && isFindKind(fish.kind) && (
          <span className="fish-book-card-record">
            找到于 {new Date(entry.firstCaughtAt).toLocaleDateString('zh-CN')}
          </span>
        )}
      </button>
    </li>
  )
}

function FishObservation({
  fish,
  entry,
  zoneGuides,
  onClose,
  onPrevious,
  onNext,
}: {
  fish: FishCatalogEntry
  entry?: CollectionEntry
  zoneGuides?: Readonly<Record<string, string>>
  onClose: () => void
  onPrevious?: () => void
  onNext?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!,
      previous = document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      className="fish-observation"
      aria-label={entry ? `${fish.name} · 3D观赏` : '未发现鱼的线索'}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
          return
        }
        if (
          event.target instanceof HTMLElement &&
          ['INPUT', 'TEXTAREA'].includes(event.target.tagName)
        )
          return
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          onPrevious?.()
        }
        if (event.key === 'ArrowRight') {
          event.preventDefault()
          onNext?.()
        }
      }}
      onKeyUp={(event) => event.stopPropagation()}
    >
      <header className="fish-observation-heading">
        <div>
          <small className="fish-book-eyebrow">海洋观察 · {entry ? '已收集' : '等待发现'}</small>
          <h2>{entry ? fish.name : '神秘的海中邻居'}</h2>
        </div>
        <button className="fishing-cancel" onClick={onClose} aria-label="返回图鉴">
          返回图鉴 ×
        </button>
      </header>
      {entry && fish.emoji ? (
        // 宝物没有 3D 模型：大大的 emoji。
        <div className="fish-unknown-preview fish-treasure-preview">
          <b className="fish-book-emoji" aria-hidden="true">
            {fish.emoji}
          </b>
        </div>
      ) : entry ? (
        <FishPreview fish={fish} sizeCm={entry.bestSizeCm} />
      ) : (
        <div className="fish-unknown-preview">
          <EntryIcon fish={fish} />
          <span>？？？</span>
        </div>
      )}
      <div className="fish-observation-details">
        {entry && !isFindKind(fish.kind) && (
          <dl className="fish-observation-stats">
            <div>
              <dt>最大尺寸</dt>
              <dd>
                {entry.bestSizeCm}
                <small> cm</small>
              </dd>
            </div>
            <div>
              <dt>钓获次数</dt>
              <dd>
                {entry.catchCount}
                <small> 次</small>
              </dd>
            </div>
            <div>
              <dt>稀有度</dt>
              <dd className="fish-stat-rarity">{RARITY_LABELS[fish.rarity]}</dd>
            </div>
          </dl>
        )}
        <p>{fish.hint}</p>
        {fish.whereToFind && (
          // 去哪里找：没钓到也给——知道去哪片水、那片水长什么样。
          <div className="fish-observation-where">
            <strong>📍 去哪里找：{fish.whereToFind}</strong>
            {zoneGuides && (
              <ul>
                {fish.habitats.slice(0, 3).map((habitat) => (
                  <li key={habitat}>
                    <b>{habitat}</b>：{zoneGuides[habitat]}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="fish-observation-tags">
          {fish.habitats.map((habitat) => (
            <span key={habitat}>{habitat}</span>
          ))}
          {fish.conditionLabel && <span>{fish.conditionLabel}</span>}
        </div>
        {entry && fish.tip && (
          // 钓法小贴士：钓到过才解锁，算收集的一份奖励（规划 1.13.0 T2）。
          <p className="fish-observation-tip">
            <strong>钓法小贴士</strong>
            {fish.tip}
          </p>
        )}
        {entry && (
          <details>
            <summary>观察笔记</summary>
            <p>
              {fish.observation ?? `${fish.hint} 在${fish.habitats.join('、')}留心寻找它的身影。`}
            </p>
            <p>
              首次记录：{new Date(entry.firstCaughtAt).toLocaleDateString('zh-CN')} · 最近钓获：
              {new Date(entry.lastCaughtAt).toLocaleDateString('zh-CN')}
            </p>
          </details>
        )}
      </div>
      {onNext && (
        <footer className="fish-observation-navigation">
          <button onClick={onPrevious}>← 上一条</button>
          <span>拖动观察每一处细节</span>
          <button onClick={onNext}>下一条 →</button>
        </footer>
      )}
    </dialog>
  )
}
