import { useState } from 'react'
import type { CollectionEntry } from '../save'
import type { ToyCatalog, ToyCatalogEntry, ToyRobot } from '../themes/shared/boatFishing'
import { ToyPreview } from './ToyPreview'
import { shelfProgress, toyProgress } from './toyProgress'

/**
 * 图鉴「盲盒」大分类（规划 1.15.0 B3）：三个架子（变形金刚 / 赛车 / 恐龙）和空箱彩蛋页。
 *
 * - 每格右下角 `×N`（开到几次，`collection_entries.catch_count`）；隐藏款描金边（同鱼的异色）。
 * - 变形金刚一台一格，里面 4 个零件小格（头、身、臂、腿），拿到的亮、没拿到的灰；
 *   拼装台下一阶段做。
 * - 顶上总进度「已收集 32 / 46」（彩蛋不算）。
 */
type Shelf = ToyCatalog['shelves'][number]

const TIER_LABELS = { common: '普通', rare: '稀有', hidden: '隐藏款', empty: '彩蛋' } as const

export function ToyShelfView({
  catalog,
  shelf,
  entries,
  selected,
  onSelect,
}: {
  catalog: ToyCatalog
  shelf: Shelf
  entries: ReadonlyMap<string, CollectionEntry>
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  const [got, total] = toyProgress(catalog, entries)
  const [shelfGot, shelfTotal] = shelfProgress(shelf, entries)
  const robot = catalog.robots.find((one) => one.id === selected)
  const toy = shelf.entries.find((one) => one.id === selected)
  if (robot) return <RobotDetail robot={robot} shelf={shelf} entries={entries} onBack={() => onSelect(null)} />
  if (toy) return <ToyDetail toy={toy} entry={entries.get(toy.id)} onBack={() => onSelect(null)} />
  return (
    <div className="toy-shelf">
      <div className="fish-book-toolbar">
        <h3>
          {shelf.icon} {shelf.label}
          <small>
            {shelfGot} / {shelfTotal}
          </small>
        </h3>
        <span className="toy-shelf-total">
          🎁 盲盒已收集 {got} / {total}
        </span>
      </div>
      {shelf.id === 'mecha' ? (
        <ul className="toy-grid is-robots">
          {catalog.robots.map((one) => (
            <RobotCard key={one.id} robot={one} shelf={shelf} entries={entries} onSelect={() => onSelect(one.id)} />
          ))}
        </ul>
      ) : (
        <ul className="toy-grid">
          {shelf.entries.map((one) => (
            <ToyCard key={one.id} toy={one} entry={entries.get(one.id)} onSelect={() => onSelect(one.id)} />
          ))}
        </ul>
      )}
    </div>
  )
}

function Count({ entry }: { entry?: CollectionEntry }) {
  return entry ? <span className="toy-count">×{entry.catchCount}</span> : null
}

function ToyCard({
  toy,
  entry,
  onSelect,
}: {
  toy: ToyCatalogEntry
  entry?: CollectionEntry
  onSelect: () => void
}) {
  return (
    <li
      className={`toy-card is-${toy.tier}${entry ? '' : ' unknown'}`}
      data-entry={toy.id}
    >
      <button type="button" onClick={onSelect} aria-label={entry ? `看看${toy.name}` : `还没开到：${toy.hint}`}>
        <b className="toy-icon" style={entry ? { background: toy.color } : undefined} aria-hidden="true">
          {entry ? toy.emoji : '?'}
        </b>
        <strong>{entry ? toy.name : '？？？'}</strong>
        <span className={`toy-tier is-${toy.tier}`}>{TIER_LABELS[toy.tier]}</span>
        <Count entry={entry} />
      </button>
    </li>
  )
}

function RobotCard({
  robot,
  shelf,
  entries,
  onSelect,
}: {
  robot: ToyRobot
  shelf: Shelf
  entries: ReadonlyMap<string, CollectionEntry>
  onSelect: () => void
}) {
  const parts = robot.parts.map((id) => shelf.entries.find((one) => one.id === id)!)
  const owned = parts.filter((part) => entries.has(part.id)).length
  const known = owned > 0
  return (
    <li className={`toy-card toy-robot is-${robot.faction}${known ? '' : ' unknown'}`} data-entry={robot.id}>
      <button type="button" onClick={onSelect} aria-label={known ? `看看${robot.name}` : '还没开到这台的零件'}>
        <span className="toy-robot-head">
          <strong>{known ? robot.name : '？？？'}</strong>
          <span className={`toy-faction is-${robot.faction}`}>{robot.factionLabel}</span>
        </span>
        <span className="toy-parts">
          {parts.map((part) => {
            const entry = entries.get(part.id)
            return (
              <i
                key={part.id}
                className={entry ? 'got' : undefined}
                style={entry ? { background: part.color } : undefined}
                title={`${part.partLabel}${entry ? `：已拿到 ×${entry.catchCount}` : '：还没有'}`}
              >
                {part.partLabel}
                {entry && <small>×{entry.catchCount}</small>}
              </i>
            )
          })}
        </span>
        <small className="toy-robot-note">
          {owned === 4 ? '4 个零件都齐了！（拼装台下次开放）' : `零件 ${owned} / 4`}
          {known ? ` · 变形后：${robot.vehicleLabel}` : ''}
        </small>
      </button>
    </li>
  )
}

function RobotDetail({
  robot,
  shelf,
  entries,
  onBack,
}: {
  robot: ToyRobot
  shelf: Shelf
  entries: ReadonlyMap<string, CollectionEntry>
  onBack: () => void
}) {
  const [robotForm, setRobotForm] = useState<'robot' | 'vehicle'>('robot')
  const parts = robot.parts.map((id) => shelf.entries.find((one) => one.id === id)!)
  const known = parts.some((part) => entries.has(part.id))
  return (
    <div className="fish-detail toy-detail">
      <div className="fish-detail-bar">
        <button type="button" className="fish-detail-back" onClick={onBack}>
          ← 返回{shelf.label}
        </button>
      </div>
      <div className="fish-detail-scroll">
        <div className="fish-detail-stage">
          {known ? (
            <ToyPreview id={robot.id} label={`${robot.name}（${robotForm === 'robot' ? '机器人' : robot.vehicleLabel}）`} emoji="🤖" color={robot.color} robotForm={robotForm} />
          ) : (
            <div className="fish-unknown-preview">
              <b className="fish-book-emoji">🤖</b>
              <span>？？？</span>
            </div>
          )}
        </div>
        <div className="fish-observation-details">
          <small className="fish-book-eyebrow">盲盒 · {shelf.label}</small>
          <h2 className="fish-detail-name">
            {known ? robot.name : '一台神秘的机器人'}
            <span className={`toy-faction is-${robot.faction}`}>{robot.factionLabel}</span>
          </h2>
          {known && <>
            <div className="toy-form-switch" role="group" aria-label="选择展示形态">
              <button type="button" aria-pressed={robotForm === 'robot'} onClick={() => setRobotForm('robot')}>机器人形态</button>
              <button type="button" aria-pressed={robotForm === 'vehicle'} onClick={() => setRobotForm('vehicle')}>变形后：{robot.vehicleLabel}</button>
            </div>
            <p>这里可以预览两种形态。集齐 4 个零件后，还可以在未来的拼装台上把它拼起来。</p>
          </>}
          <ul className="toy-part-list">
            {parts.map((part) => {
              const entry = entries.get(part.id)
              return (
                <li key={part.id} className={entry ? 'got' : undefined}>
                  <b style={entry ? { background: part.color } : undefined}>{part.partLabel}</b>
                  {entry ? `已拿到 ×${entry.catchCount}` : '还没开到'}
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </div>
  )
}

function ToyDetail({
  toy,
  entry,
  onBack,
}: {
  toy: ToyCatalogEntry
  entry?: CollectionEntry
  onBack: () => void
}) {
  return (
    <div className="fish-detail toy-detail">
      <div className="fish-detail-bar">
        <button type="button" className="fish-detail-back" onClick={onBack}>
          ← 返回
        </button>
      </div>
      <div className="fish-detail-scroll">
        <div className={`fish-detail-stage is-${toy.tier}`}>
          {entry ? (
            <ToyPreview id={toy.id} label={toy.name} emoji={toy.emoji} color={toy.color} />
          ) : (
            <div className="fish-unknown-preview">
              <b className="fish-book-emoji">{toy.series === 'egg' ? '🎁' : '?'}</b>
              <span>？？？</span>
            </div>
          )}
        </div>
        <div className="fish-observation-details">
          <small className="fish-book-eyebrow">盲盒 · {entry ? '已收集' : '还没开到'}</small>
          <h2 className="fish-detail-name">
            {entry ? toy.name : '？？？'}
            <span className={`toy-tier is-${toy.tier}`}>{TIER_LABELS[toy.tier]}</span>
          </h2>
          {entry && (
            <dl className="fish-observation-stats">
              <div>
                <dt>开到次数</dt>
                <dd>
                  {entry.catchCount}
                  <small> 次</small>
                </dd>
              </div>
            </dl>
          )}
          <p>{entry ? toy.hint : toy.tier === 'hidden' ? '隐藏款：很难开到，开到就是金色的！' : '去大货轮边上开盲盒吧。'}</p>
          {entry && (
            <p className="fish-book-hint">
              第一次开到：{new Date(entry.firstCaughtAt).toLocaleDateString('zh-CN')}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
