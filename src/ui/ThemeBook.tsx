import './FishBook.css'
import './ThemeBook.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CollectionEntry } from '../save'
import { useGameStore } from '../store/gameStore'
import type { ThemeBookEntry, ThemeBookGroup } from '../themes/shared/themeInteractable'

const RARITY_LABELS = { common: '常见', uncommon: '少见', rare: '稀有' } as const

/** 图鉴里一条的收集记录：找到几次、哪天第一次找到。 */
export interface ThemeBookRecord {
  count: number
  firstFoundAt?: string
}

interface ThemeBookProps {
  loadEntries: () => Promise<CollectionEntry[]>
}

/**
 * 主题自己的小图鉴（第一个用户是潮汐滩涂的「赶海图鉴」）。
 *
 * 版式和珊瑚群岛的「海洋观察册」（`FishBook`）一样，直接用它的样式：左边分类目录（全部 + 主题
 * 给的分类，各带进度），右边筛选 + 卡片墙，点卡片翻到详情页（上一条 / 下一条、Esc 先回卡片墙）。
 * 找到过的是彩色图标、次数和小知识；没找到的是黑剪影加一句「去哪儿找」。数据就是收集记录
 * （`collection_entries`，按主题的 `collectionId` 过滤），和钓鱼图鉴同一套存储。
 */
export function ThemeBook({ loadEntries }: ThemeBookProps) {
  const book = useGameStore((state) => state.themeBook)
  const open = useGameStore((state) => state.themeBookOpen)
  const setOpen = useGameStore((state) => state.setThemeBookOpen)
  if (!book) return null
  return (
    <>
      <div className="boat-hud theme-book-hud">
        <button type="button" onClick={() => setOpen(true)}>
          📖 {book.title}
        </button>
      </div>
      {open && (
        <OpenThemeBook
          title={book.title}
          eyebrow={book.eyebrow}
          hint={book.hint}
          groups={book.groups}
          collectionId={book.collectionId}
          entries={book.entries}
          loadEntries={loadEntries}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function OpenThemeBook({
  collectionId,
  loadEntries,
  ...view
}: {
  title: string
  eyebrow?: string
  hint?: string
  groups?: readonly ThemeBookGroup[]
  collectionId: string
  entries: readonly ThemeBookEntry[]
  loadEntries: () => Promise<CollectionEntry[]>
  onClose: () => void
}) {
  const [records, setRecords] = useState<ReadonlyMap<string, ThemeBookRecord> | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    loadEntries()
      .then((list) => {
        if (cancelled) return
        setRecords(
          new Map(
            list
              .filter((entry) => entry.collectionId === collectionId)
              .map((entry) => [
                entry.entryId,
                { count: entry.catchCount, firstFoundAt: entry.firstCaughtAt },
              ]),
          ),
        )
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [loadEntries, collectionId, attempt])
  return (
    <ThemeBookView
      {...view}
      records={records}
      failed={failed}
      onRetry={() => {
        setFailed(false)
        setAttempt((value) => value + 1)
      }}
    />
  )
}

/** 图鉴本身（纯展示，测试直接渲染它）。`records` 为 null 表示还在读取。 */
export function ThemeBookView({
  title,
  eyebrow,
  hint,
  groups = [],
  entries,
  records,
  failed,
  onClose,
  onRetry,
  initialGroup = null,
  initialSelection = null,
}: {
  title: string
  eyebrow?: string
  hint?: string
  groups?: readonly ThemeBookGroup[]
  entries: readonly ThemeBookEntry[]
  records: ReadonlyMap<string, ThemeBookRecord> | null
  failed: boolean
  onClose: () => void
  onRetry?: () => void
  /** 测试用：一打开就在哪个分类、哪一条的详情页。 */
  initialGroup?: string | null
  initialSelection?: string | null
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [groupLabel, setGroupLabel] = useState<string | null>(initialGroup)
  const [selected, setSelected] = useState<string | null>(initialSelection)
  const [filter, setFilter] = useState<'all' | 'found' | 'unknown'>('all')
  useLayoutEffect(() => {
    const node = dialog.current!,
      previous = document.activeElement
    // jsdom 没有 showModal。
    node.showModal?.()
    return () => {
      node.close?.()
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true })
    }
  }, [])
  const isFound = (entry: ThemeBookEntry) => (records?.get(entry.id)?.count ?? 0) > 0
  const found = (list: readonly ThemeBookEntry[]) => (records ? list.filter(isFound).length : 0)
  const group = groups.find((item) => item.label === groupLabel) ?? null
  const inGroup = group ? entries.filter((entry) => entry.group === group.label) : entries
  const visible = inGroup.filter(
    (entry) => filter === 'all' || (filter === 'found' ? isFound(entry) : !isFound(entry)),
  )
  const entry = entries.find((item) => item.id === selected)
  // 详情页的上一条 / 下一条：走当前卡片墙（含筛选）的顺序；不在里面就走全部。
  const sequence = entry && visible.includes(entry) ? visible : entries
  const position = entry ? sequence.indexOf(entry) : -1
  const step = (direction: number) => {
    const next = sequence[position + direction]
    if (next) setSelected(next.id)
  }
  const closeDetail = () => {
    const id = selected
    setSelected(null)
    requestAnimationFrame(() => {
      const card = dialog.current?.querySelector<HTMLElement>(`[data-entry="${id}"]`)
      card?.scrollIntoView?.({ block: 'center' })
      card?.querySelector<HTMLElement>('.fish-book-card-button')?.focus({ preventScroll: true })
    })
  }
  const back = () => (entry ? closeDetail() : onClose())
  const openGroup = (label: string | null) => {
    setSelected(null)
    setGroupLabel(label)
  }
  const total = entries.length
  return (
    <dialog
      ref={dialog}
      className="fish-book theme-book"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        back()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        // Esc 先从详情页回到卡片墙，再按一次才合上图鉴。
        if (event.key === 'Escape') {
          event.preventDefault()
          back()
          return
        }
        if (entry && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault()
          step(event.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
      onKeyUp={(event) => event.stopPropagation()}
    >
      <header className="fish-book-heading">
        <div>
          {eyebrow && <small className="fish-book-eyebrow">{eyebrow}</small>}
          <strong>{title}</strong>
          {hint && <span className="theme-book-hint">{hint}</span>}
        </div>
        <span className="fish-book-progress">
          {records && !failed && (
            <i className="fish-book-meter" aria-hidden="true">
              <b style={{ width: `${(found(entries) / Math.max(1, total)) * 100}%` }} />
            </i>
          )}
          {failed
            ? '暂未读取记录'
            : records === null
              ? '读取中…'
              : `已找到 ${found(entries)} / ${total} 种`}
        </span>
        <button type="button" className="fishing-cancel" onClick={onClose} aria-label="关闭图鉴">
          关闭 <kbd>Esc</kbd>
        </button>
      </header>
      <div className="fish-book-body">
        <nav className="fish-book-nav" aria-label="分类">
          <NavButton
            label="全部"
            active={!group}
            progress={[found(entries), total]}
            onClick={() => openGroup(null)}
          />
          {groups.length > 0 && (
            <section className="fish-book-nav-group">
              <h3>去哪儿找</h3>
              {groups.map((item) => {
                const list = entries.filter((one) => one.group === item.label)
                return (
                  <NavButton
                    key={item.label}
                    label={item.label}
                    icon={item.icon}
                    active={group === item}
                    progress={[found(list), list.length]}
                    onClick={() => openGroup(item.label)}
                  />
                )
              })}
            </section>
          )}
        </nav>
        <section
          className="fish-book-main"
          aria-label={entry ? entry.name : (group?.label ?? '全部')}
        >
          {entry && records ? (
            <ThemeBookDetail
              entry={entry}
              record={records.get(entry.id)}
              group={groups.find((item) => item.label === entry.group)}
              backLabel={group?.label ?? '全部'}
              position={[position + 1, sequence.length]}
              onClose={closeDetail}
              onPrevious={position > 0 ? () => step(-1) : undefined}
              onNext={position >= 0 && position < sequence.length - 1 ? () => step(1) : undefined}
            />
          ) : (
            <>
              <div className="fish-book-toolbar">
                <h3>
                  {group?.label ?? '全部'}
                  {records && (
                    <small>
                      {found(inGroup)} / {inGroup.length}
                    </small>
                  )}
                </h3>
                <div className="fish-book-filter" role="group" aria-label="收集状态">
                  {(['all', 'found', 'unknown'] as const).map((value, index) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={filter === value}
                      onClick={() => setFilter(value)}
                    >
                      {['全部', '已找到', '未发现'][index]}
                    </button>
                  ))}
                </div>
              </div>
              {group?.guide && <p className="fish-book-zone-guide">📍 {group.guide}</p>}
              {failed ? (
                <div className="fish-book-empty" role="alert">
                  图鉴读取失败。{onRetry && <button onClick={onRetry}>重试</button>}
                </div>
              ) : records === null ? (
                <p className="fish-book-empty">正在翻开图鉴……</p>
              ) : (
                <ul className="fish-book-grid">
                  {visible.map((item) => (
                    <ThemeBookCard
                      key={item.id}
                      entry={item}
                      record={records.get(item.id)}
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

function ThemeBookCard({
  entry,
  record,
  onSelect,
}: {
  entry: ThemeBookEntry
  record?: ThemeBookRecord
  onSelect: () => void
}) {
  const found = (record?.count ?? 0) > 0
  return (
    <li className={`fish-book-card${found ? '' : ' unknown'}`} data-entry={entry.id}>
      <button
        type="button"
        className="fish-book-card-button"
        onClick={onSelect}
        aria-label={found ? `观察${entry.name}` : `查看线索：${entry.whereToFind}`}
      >
        <div className="fish-book-image">
          {/* 用 <b> 不用 <span>：`.fish-book-image > span` 是角落里那行小字的样式。 */}
          <b className="fish-book-emoji" aria-hidden="true">
            {entry.emoji}
          </b>
          {!found && (
            <i className="fish-book-unknown-mark" aria-hidden="true">
              ?
            </i>
          )}
          <span>{found ? '观察 ↗' : '未发现'}</span>
        </div>
        <div className="fish-book-name">
          <strong>{found ? entry.name : '？？？'}</strong>
          <span className={`fishing-rarity ${entry.rarity}`}>{RARITY_LABELS[entry.rarity]}</span>
        </div>
        <p className="fish-book-where">📍 {entry.whereToFind}</p>
        {found && (
          <span className="fish-book-card-record">
            找到 {record!.count} 次
            {record!.firstFoundAt && (
              <span>{new Date(record!.firstFoundAt).toLocaleDateString('zh-CN')}</span>
            )}
          </span>
        )}
      </button>
    </li>
  )
}

/** 详情页：点卡片后整块卡片区换成这一条——左边大图标，右边文字，顶上返回和翻页。 */
function ThemeBookDetail({
  entry,
  record,
  group,
  backLabel,
  position: [index, total],
  onClose,
  onPrevious,
  onNext,
}: {
  entry: ThemeBookEntry
  record?: ThemeBookRecord
  group?: ThemeBookGroup
  backLabel: string
  position: readonly [number, number]
  onClose: () => void
  onPrevious?: () => void
  onNext?: () => void
}) {
  const page = useRef<HTMLDivElement>(null)
  const found = (record?.count ?? 0) > 0
  useEffect(() => {
    page.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div
      ref={page}
      className="fish-detail"
      tabIndex={-1}
      aria-label={found ? entry.name : '未发现的线索'}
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
      <div className="fish-detail-scroll">
        <div className="fish-detail-stage">
          <div className={`fish-unknown-preview${found ? ' fish-treasure-preview' : ''}`}>
            <b className="fish-book-emoji" aria-hidden="true">
              {entry.emoji}
            </b>
            {!found && <span>？？？</span>}
          </div>
        </div>
        <div className="fish-observation-details">
          <small className="fish-book-eyebrow">赶海观察 · {found ? '已找到' : '等待发现'}</small>
          <h2 className="fish-detail-name">
            {found ? entry.name : '还没找到它'}
            <span className={`fishing-rarity ${entry.rarity}`}>{RARITY_LABELS[entry.rarity]}</span>
          </h2>
          {found && (
            <dl className="fish-observation-stats">
              <div>
                <dt>找到次数</dt>
                <dd>
                  {record!.count}
                  <small> 次</small>
                </dd>
              </div>
              {record!.firstFoundAt && (
                <div>
                  <dt>第一次找到</dt>
                  <dd>{new Date(record!.firstFoundAt).toLocaleDateString('zh-CN')}</dd>
                </div>
              )}
            </dl>
          )}
          {found ? <p>{entry.fact}</p> : <p>找到以后，这里会写一句关于它的小知识。</p>}
          <div className="fish-observation-where">
            <strong>📍 去哪里找：{entry.whereToFind}</strong>
            {group?.guide && (
              <ul>
                <li>
                  <b>{group.label}</b>：{group.guide}
                </li>
              </ul>
            )}
          </div>
          {group && (
            <div className="fish-observation-tags">
              <span>
                {group.icon} {group.label}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
