import './ThemeBook.css'
import { useEffect, useState } from 'react'
import type { CollectionEntry } from '../save'
import { useGameStore } from '../store/gameStore'
import type { ThemeBookEntry } from '../themes/shared/themeInteractable'

const RARITY_LABELS = { common: '常见', uncommon: '少见', rare: '稀有' } as const

interface ThemeBookProps {
  loadEntries: () => Promise<CollectionEntry[]>
}

/**
 * 主题自己的小图鉴（第一个用户是潮汐滩涂的「赶海图鉴」）。
 *
 * 左下角一个按钮打开；一页卡片：找到过的显示彩色图标、次数和一句小知识，没找到的是灰色剪影
 * 加一句「去哪儿找」——孩子照着提示去找，不用读长说明。数据就是收集记录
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
  title,
  collectionId,
  entries,
  loadEntries,
  onClose,
}: {
  title: string
  collectionId: string
  entries: readonly ThemeBookEntry[]
  loadEntries: () => Promise<CollectionEntry[]>
  onClose: () => void
}) {
  const [counts, setCounts] = useState<ReadonlyMap<string, number> | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    loadEntries()
      .then((list) => {
        if (cancelled) return
        setCounts(
          new Map(
            list
              .filter((entry) => entry.collectionId === collectionId)
              .map((entry) => [entry.entryId, entry.catchCount]),
          ),
        )
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [loadEntries, collectionId])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <ThemeBookView
      title={title}
      entries={entries}
      counts={counts}
      failed={failed}
      onClose={onClose}
    />
  )
}

/** 图鉴本身（纯展示，测试直接渲染它）。`counts` 为 null 表示还在读取。 */
export function ThemeBookView({
  title,
  entries,
  counts,
  failed,
  onClose,
}: {
  title: string
  entries: readonly ThemeBookEntry[]
  counts: ReadonlyMap<string, number> | null
  failed: boolean
  onClose: () => void
}) {
  const found = counts ? entries.filter((entry) => (counts.get(entry.id) ?? 0) > 0).length : 0
  return (
    <div className="theme-book-backdrop" onClick={onClose}>
      <section
        className="theme-book"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="theme-book-heading">
          <div>
            <strong>{title}</strong>
            <span>
              已找到 {found} / {entries.length} 种 · 退潮后点泥滩上发光的小圈
            </span>
          </div>
          <button type="button" className="theme-book-close" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </header>
        {failed ? (
          <p className="theme-book-status">图鉴读取失败，请关掉再打开一次。</p>
        ) : !counts ? (
          <p className="theme-book-status">正在翻开图鉴……</p>
        ) : (
          <ul className="theme-book-grid">
            {entries.map((entry) => {
              const count = counts.get(entry.id) ?? 0
              return (
                <li
                  key={entry.id}
                  className={`theme-book-card ${count > 0 ? 'is-found' : 'is-missing'} rarity-${entry.rarity}`}
                >
                  <b className="theme-book-emoji" aria-hidden="true">
                    {entry.emoji}
                  </b>
                  <strong>{count > 0 ? entry.name : '？？？'}</strong>
                  <span className="theme-book-rarity">{RARITY_LABELS[entry.rarity]}</span>
                  {count > 0 ? (
                    <>
                      <span className="theme-book-count">找到 {count} 次</span>
                      <p>{entry.fact}</p>
                    </>
                  ) : (
                    <p>📍 {entry.whereToFind}</p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
