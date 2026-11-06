import './FishBook.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CollectionEntry } from '../save'
import { useGameStore } from '../store/gameStore'
import {
  SHINY_COLLECTION,
  type FishCatalog,
  type FishCatalogEntry,
} from '../themes/shared/boatFishing'
import { FishIcon } from './FishIcon'
import { FishPreview } from './FishPreview'
import { ToyShelfView } from './ToyShelf'
import { shelfProgress, toyProgress } from './toyProgress'

interface FishBookProps {
  loadEntries: () => Promise<CollectionEntry[]>
}
const RARITY_LABELS = { common: '普通', uncommon: '少见', rare: '稀有' } as const
const EMPTY_SET: ReadonlySet<string> = new Set()

/** 宝物和海图是「找到」的，不是「钓到」的：没有尺寸和次数，只记哪天找到。 */
const isFindKind = (kind: FishCatalogEntry['kind']) => kind === 'treasure' || kind === 'chart'

// 盲盒的玩具（`toys`）、空箱彩蛋（`boxeggs`）的 id 和鱼、怪东西都不重复（规划 1.15.0）。
const BOOK_COLLECTIONS = new Set(['fish', 'oddities', 'keepsakes', 'treasures', 'charts', 'toys', 'boxeggs'])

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
  const [shiny, setShiny] = useState<ReadonlySet<string>>(() => new Set())
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [page, setPage] = useState(-1)
  useEffect(() => {
    let cancelled = false
    loadEntries()
      .then((list) => {
        if (cancelled) return
        // 异色版记在自己那本里（id 和鱼一样），单独一张表，不和鱼的条目混。
        setShiny(
          new Set(
            list
              .filter((entry) => entry.collectionId === SHINY_COLLECTION)
              .map((entry) => entry.entryId),
          ),
        )
        setEntries(
          new Map(
            // 鱼、怪东西、小收藏、宝物、海图几本收集的 id 互不重复，放进同一张表。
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
      shiny={shiny}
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
  shiny = EMPTY_SET,
  page,
  onPage,
  onClose,
  initialSelection = null,
  failed = false,
  onRetry,
}: {
  catalog: FishCatalog
  entries: ReadonlyMap<string, CollectionEntry> | null
  /** 钓到过异色版的鱼种 id（`shiny` 那本收集）。 */
  shiny?: ReadonlySet<string>
  page: number
  onPage: (page: number) => void
  onClose: () => void
  initialSelection?: string | null
  failed?: boolean
  onRetry?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const toys = catalog.toys
  // 从开箱卡片点「打开图鉴」进来：直接翻到那件玩具所在的架子。
  const initialShelf =
    (initialSelection &&
      toys?.shelves.find(
        (shelf) =>
          shelf.entries.some((entry) => entry.id === initialSelection) ||
          (shelf.id === 'mecha' && toys.robots.some((robot) => robot.id === initialSelection)),
      )?.id) ||
    null
  // 盲盒的架子（规划 1.15.0 B3）：选中一个架子时右边是玩具，不是鱼。
  const [shelfId, setShelfId] = useState<string | null>(initialShelf)
  const [toySelected, setToySelected] = useState<string | null>(() => {
    if (!initialShelf || !initialSelection) return null
    const robot = toys?.robots.find((one) => one.parts.includes(initialSelection))
    return robot?.id ?? initialSelection
  })
  const shelf = toys?.shelves.find((one) => one.id === shelfId) ?? null
  const [selected, setSelected] = useState<string | null>(initialShelf ? null : initialSelection)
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
  const extraPages = [catalog.extras, catalog.charts, catalog.keepsakes].filter(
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
  const shinyCount = all.filter((item) => shiny.has(item.id)).length
  const caught = (list: readonly FishCatalogEntry[]) =>
    entries ? list.filter((fish) => entries.has(fish.id)).length : 0
  const visible = (current?.entries ?? all).filter(
    (fish) =>
      filter === 'all' || (filter === 'caught' ? entries?.has(fish.id) : !entries?.has(fish.id)),
  )
  // 目录按 `group` 分组（水域 / 钓场），保持原来的先后顺序。
  const groups: { group?: string; items: { item: (typeof pages)[number]; index: number }[] }[] = []
  pages.forEach((item, index) => {
    const last = groups[groups.length - 1]
    if (last && last.group === item.group) last.items.push({ item, index })
    else groups.push({ group: item.group, items: [{ item, index }] })
  })
  const fish = everything.find((item) => item.id === selected)
  // 抽屉里的上一条 / 下一条：走当前页（含筛选）的顺序，没钓到的也能翻到（看线索）。
  // 从别处直接点开、不在当前列表里的（比如钓到怪东西后打开），就走它所在那一本。
  const sequence =
    fish && visible.includes(fish)
      ? visible
      : (extraPages.find((extra) => fish && extra.entries.includes(fish))?.entries ?? all)
  const position = fish ? sequence.indexOf(fish) : -1
  const step = (direction: number) => {
    const next = sequence[position + direction]
    if (next) setSelected(next.id)
  }
  const closeDetail = () => {
    const id = selected
    setSelected(null)
    // 回到卡片墙时落在刚才那张卡上（翻页翻到哪张就落在哪张），焦点也给它。
    requestAnimationFrame(() => {
      const card = dialog.current?.querySelector<HTMLElement>(`[data-entry="${id}"]`)
      card?.scrollIntoView?.({ block: 'center' })
      card?.querySelector<HTMLElement>('.fish-book-card-button')?.focus({ preventScroll: true })
    })
  }
  const openPage = (index: number) => {
    setSelected(null)
    setShelfId(null)
    setToySelected(null)
    onPage(index)
  }
  const openShelf = (id: string) => {
    setSelected(null)
    setToySelected(null)
    setShelfId(id)
  }
  return (
    <dialog
      ref={dialog}
      className="fish-book"
      aria-label="钓鱼图鉴"
      onCancel={(event) => {
        event.preventDefault()
        if (toySelected) setToySelected(null)
        else if (fish) closeDetail()
        else onClose()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        // Esc 先从详情页回到卡片墙，再按一次才合上图鉴。
        if (event.key === 'Escape') {
          event.preventDefault()
          if (toySelected) setToySelected(null)
          else if (fish) closeDetail()
          else onClose()
          return
        }
        if (!fish) return
        if (
          event.target instanceof HTMLElement &&
          ['INPUT', 'TEXTAREA'].includes(event.target.tagName)
        )
          return
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          step(event.key === 'ArrowLeft' ? -1 : 1)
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
          {entries && !failed && (
            <i className="fish-book-meter" aria-hidden="true">
              <b style={{ width: `${(caught(all) / Math.max(1, all.length)) * 100}%` }} />
            </i>
          )}
          {failed
            ? '暂未读取记录'
            : entries === null
              ? '读取中…'
              : `已收集 ${caught(all)} / ${all.length}`}
          {entries && !failed && shinyCount > 0 && (
            <small className="fish-book-shiny-count">✨ 异色 {shinyCount}</small>
          )}
          {entries && !failed && toys && toyProgress(toys, entries)[0] > 0 && (
            <small className="fish-book-shiny-count">
              🎁 盲盒 {toyProgress(toys, entries)[0]}/{toys.total}
            </small>
          )}
        </span>
        <button type="button" className="fishing-cancel" onClick={onClose} aria-label="关闭图鉴">
          关闭 <kbd>Esc</kbd>
        </button>
      </header>
      <div className="fish-book-body">
        <nav className="fish-book-nav" aria-label="分类">
          <NavButton
            label="全部"
            active={!current && !shelf}
            progress={[caught(all), all.length]}
            onClick={() => openPage(-1)}
          />
          {groups.map(({ group, items }) => (
            <section key={group ?? ''} className="fish-book-nav-group">
              {group && <h3>{group}</h3>}
              {items.map(({ item, index }) => (
                <NavButton
                  key={item.label}
                  label={item.label}
                  icon={item.icon}
                  active={item === current && !shelf}
                  progress={[caught(item.entries), item.entries.length]}
                  onClick={() => openPage(index)}
                />
              ))}
            </section>
          ))}
          {extraPages.length > 0 && (
            <section className="fish-book-nav-group">
              <h3>收藏</h3>
              {extraPages.map((extra, index) => (
                <NavButton
                  key={extra.label}
                  label={extra.label}
                  icon={extra === catalog.charts ? '🗺️' : extra === catalog.keepsakes ? '🐚' : '🧭'}
                  active={current === extra && !shelf}
                  progress={[caught(extra.entries), extra.entries.length]}
                  onClick={() => openPage(pages.length + index)}
                />
              ))}
            </section>
          )}
          {toys && (
            <section className="fish-book-nav-group">
              <h3>{toys.label}</h3>
              {toys.shelves.map((item) => (
                <NavButton
                  key={item.id}
                  label={item.label}
                  icon={item.icon}
                  active={shelfId === item.id}
                  progress={entries ? shelfProgress(item, entries) : [0, item.entries.length]}
                  onClick={() => openShelf(item.id)}
                />
              ))}
            </section>
          )}
        </nav>
        <section
          className="fish-book-main"
          aria-label={shelf ? shelf.label : fish ? fish.name : (current?.label ?? '全部')}
        >
          {shelf && toys ? (
            entries ? (
              <ToyShelfView
                catalog={toys}
                shelf={shelf}
                entries={entries}
                selected={toySelected}
                onSelect={setToySelected}
              />
            ) : (
              <p className="fish-book-empty">{failed ? '图鉴暂时未能加载。' : '翻开图鉴……'}</p>
            )
          ) : fish && entries ? (
            // 翻到这一条的详情页：占满整块卡片区，不再另起一层（2026-11-05 方案 B）。
            <FishDetail
              fish={fish}
              entry={entries.get(fish.id)}
              shiny={shiny.has(fish.id)}
              shinyChance={catalog.shinyChance}
              zoneGuides={catalog.zoneGuides}
              backLabel={current?.label ?? '全部'}
              position={[position + 1, sequence.length]}
              onClose={closeDetail}
              onPrevious={position > 0 ? () => step(-1) : undefined}
              onNext={position >= 0 && position < sequence.length - 1 ? () => step(1) : undefined}
            />
          ) : (
            <>
              <div className="fish-book-toolbar">
                <h3>
                  {current?.label ?? '全部'}
                  {entries && (
                    <small>
                      {caught(current?.entries ?? all)} / {(current?.entries ?? all).length}
                    </small>
                  )}
                </h3>
                <div className="fish-book-filter" role="group" aria-label="收集状态">
                  {(['all', 'caught', 'unknown'] as const).map((value, index) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={filter === value}
                      onClick={() => setFilter(value)}
                    >
                      {['全部', '已收集', '未发现'][index]}
                    </button>
                  ))}
                </div>
              </div>
              {current && current === catalog.keepsakes && entries && (
                // 小收藏有自己的集齐进度：一排小格子，捞到一件亮一格。
                <KeepsakeProgress got={caught(current.entries)} total={current.entries.length} />
              )}
              {current && !isExtra(current) && catalog.zoneGuides?.[current.label] && (
                // 这片水在海上长什么样：照着水的颜色去找。
                <p className="fish-book-zone-guide">📍 {catalog.zoneGuides[current.label]}</p>
              )}
              {failed ? (
                <div className="fish-book-empty" role="alert">
                  图鉴暂时未能加载。<button onClick={onRetry}>重试</button>
                </div>
              ) : entries === null ? (
                <p className="fish-book-empty">翻开图鉴……</p>
              ) : (
                <ul className="fish-book-grid">
                  {visible.map((item) => (
                    <FishCard
                      key={item.id}
                      fish={item}
                      entry={entries.get(item.id)}
                      shiny={shiny.has(item.id)}
                      selected={item.id === selected}
                      onSelect={() => setSelected(item.id)}
                    />
                  ))}
                  {visible.length === 0 && (
                    <li className="fish-book-empty">这里还没有符合条件的条目。</li>
                  )}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </dialog>
  )
}

function NavButton({
  label,
  icon,
  active,
  progress: [got, total],
  onClick,
}: {
  label: string
  icon?: string
  active: boolean
  progress: readonly [number, number]
  onClick: () => void
}) {
  const done = total > 0 && got === total
  return (
    <button
      type="button"
      className={active ? 'active' : undefined}
      aria-pressed={active}
      onClick={onClick}
    >
      {icon && (
        <i className="fish-book-nav-icon" aria-hidden="true">
          {icon}
        </i>
      )}
      {label}
      <small className={done ? 'done' : undefined}>
        {done ? `✓ ${got}/${total}` : `${got}/${total}`}
      </small>
    </button>
  )
}

function FishCard({
  fish,
  entry,
  shiny = false,
  selected = false,
  onSelect,
}: {
  fish: FishCatalogEntry
  entry?: CollectionEntry
  shiny?: boolean
  selected?: boolean
  onSelect: () => void
}) {
  return (
    <li
      className={`fish-book-card${entry ? '' : ' unknown'}${entry && shiny && fish.shinyLook ? ' is-shiny' : ''}${selected ? ' selected' : ''}`}
      data-entry={fish.id}
    >
      <button
        type="button"
        className="fish-book-card-button"
        aria-current={selected || undefined}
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
          {fish.shinyLook && <ShinySlot fish={fish} got={shiny} />}
        </div>
        {entry && shiny && fish.shinyLook && <span className="fish-shiny-ribbon">👑 已收藏异色</span>}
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
              {entry.catchCount}{' '}
              {fish.kind === 'oddity' ? '次' : fish.kind === 'keepsake' ? '件' : '条'}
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

/** 详情页：点卡片后整块卡片区换成这一条——左边大预览，右边文字，顶上返回和翻页。 */
function FishDetail({
  fish,
  entry,
  shiny = false,
  shinyChance,
  zoneGuides,
  backLabel,
  position: [index, total],
  onClose,
  onPrevious,
  onNext,
}: {
  fish: FishCatalogEntry
  entry?: CollectionEntry
  shiny?: boolean
  shinyChance?: number
  zoneGuides?: Readonly<Record<string, string>>
  backLabel: string
  position: readonly [number, number]
  onClose: () => void
  onPrevious?: () => void
  onNext?: () => void
}) {
  const page = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [shinySelectedId, setShinySelectedId] = useState<string | null>(null)
  const showShiny = Boolean(entry && shiny && fish.shinyLook && shinySelectedId === fish.id)
  // 第一次打开把焦点给详情页（方向键马上能翻）；翻到下一条时滚回顶上。
  useEffect(() => {
    page.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    scroller.current?.scrollTo?.({ top: 0 })
  }, [fish.id])
  return (
    <div
      ref={page}
      className="fish-detail"
      tabIndex={-1}
      aria-label={entry ? `${fish.name} · 3D观赏` : '未发现鱼的线索'}
    >
      <div className="fish-detail-bar">
        <button type="button" className="fish-detail-back" onClick={onClose}>
          ← 返回{backLabel}
        </button>
        {total > 1 && (
          <div className="fish-detail-pager">
            <button type="button" onClick={onPrevious} disabled={!onPrevious}>
              ← 上一条
            </button>
            <span>
              {index} / {total}
            </span>
            <button type="button" onClick={onNext} disabled={!onNext}>
              下一条 →
            </button>
          </div>
        )}
      </div>
      <div className="fish-detail-scroll" ref={scroller}>
        <div className={`fish-detail-stage${showShiny ? ' is-shiny-view' : ''}`}>
          {entry && fish.emoji ? (
            // 宝物没有 3D 模型：大大的 emoji。
            <div className="fish-unknown-preview fish-treasure-preview">
              <b className="fish-book-emoji" aria-hidden="true">
                {fish.emoji}
              </b>
            </div>
          ) : entry ? (
            <>
              {shiny && fish.shinyLook && (
                <div className="fish-shiny-switch" role="group" aria-label="选择展示版本">
                  <button type="button" aria-pressed={!showShiny} onClick={() => setShinySelectedId(null)}>普通版</button>
                  <button type="button" aria-pressed={showShiny} onClick={() => setShinySelectedId(fish.id)}>👑 异色版</button>
                </div>
              )}
              <FishPreview key={fish.id} fish={fish} sizeCm={entry.bestSizeCm} shiny={showShiny} />
              {showShiny && <span className="fish-shiny-view-label">👑 异色珍藏</span>}
            </>
          ) : (
            <div className="fish-unknown-preview">
              <EntryIcon fish={fish} />
              <span>？？？</span>
            </div>
          )}
        </div>
        <div className="fish-observation-details">
          <small className="fish-book-eyebrow">海洋观察 · {entry ? '已收集' : '等待发现'}</small>
          <h2 className="fish-detail-name">
            {entry ? fish.name : '神秘的海中邻居'}
            <span className={`fishing-rarity ${fish.rarity}`}>{RARITY_LABELS[fish.rarity]}</span>
          </h2>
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
            </dl>
          )}
          {fish.shinyLook && (
            // 异色那一格：钓到过就画异色版的样子，没钓到是灰色空位。
            <div className={`fish-observation-shiny${shiny ? ' got' : ''}`}>
              <ShinySlot fish={fish} got={shiny} />
              <span>
                {shiny
                  ? '异色版：钓到过！金闪闪的，好难得。'
                  : `异色版：还没钓到。${shinyChance ? `每钓到一条，大约有 ${Math.round(shinyChance * 100)}% 的机会是异色的。` : ''}`}
              </span>
            </div>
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
      </div>
    </div>
  )
}

/** 「异色」小格：钓到过画异色版的小图标，没钓到是灰色空位。 */
function ShinySlot({ fish, got }: { fish: FishCatalogEntry; got: boolean }) {
  return (
    <i
      className={`fish-book-shiny${got ? ' got' : ''}`}
      title={got ? '异色：已获得' : '异色：还没有'}
      aria-label={got ? '异色：已获得' : '异色：还没有'}
    >
      {got && fish.shinyLook ? '👑' : '✨'}
    </i>
  )
}

/** 小收藏的集齐进度：一排小格子，捞到一件亮一格，集齐了说一声。 */
function KeepsakeProgress({ got, total }: { got: number; total: number }) {
  return (
    <p className="fish-book-keepsake-progress" aria-label={`小收藏集齐 ${got} / ${total}`}>
      <span aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <i key={index} className={index < got ? 'got' : undefined} />
        ))}
      </span>
      {got >= total ? `🎉 全部集齐了！${got} / ${total}` : `集齐进度 ${got} / ${total}`}
    </p>
  )
}
