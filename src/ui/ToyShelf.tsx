import { useState } from 'react'
import type { CollectionEntry } from '../save'
import type { ToyCatalog, ToyCatalogEntry, ToyRobot } from '../themes/shared/boatFishing'
import type { MechaPart } from '../themes/coralArchipelago/blindBox/toyCatalog'
import { ToyPreview } from './ToyPreview'
import { ToyIcon } from './ToyIcon'
import { shelfProgress } from './toyProgress'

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
  const [filter, setFilter] = useState<'all' | 'caught' | 'unknown'>('all')
  const [shelfGot, shelfTotal] = shelfProgress(shelf, entries)
  const robot = catalog.robots.find((one) => one.id === selected)
  const toy = shelf.entries.find((one) => one.id === selected)
  const candidates = shelf.id === 'mecha' ? catalog.robots : shelf.entries
  const filtered = candidates.filter((item) => {
    const has = 'parts' in item ? item.parts.some((id) => entries.has(id)) : entries.has(item.id)
    return filter === 'all' || (filter === 'caught' ? has : !has)
  })
  const sequence = filtered.some((item) => item.id === selected) ? filtered : candidates
  const position = sequence.findIndex((item) => item.id === selected)
  const navigation = {
    position: [position + 1, sequence.length] as const,
    onBack: () => onSelect(null),
    onPrevious: position > 0 ? () => onSelect(sequence[position - 1]!.id) : undefined,
    onNext: position >= 0 && position < sequence.length - 1 ? () => onSelect(sequence[position + 1]!.id) : undefined,
  }
  if (robot) return <RobotDetail key={robot.id} robot={robot} shelf={shelf} entries={entries} {...navigation} />
  if (toy) return <ToyDetail key={toy.id} toy={toy} shelf={shelf} entry={entries.get(toy.id)} {...navigation} />
  return (
    <div className="toy-shelf">
      <div className="fish-book-toolbar">
        <h3>
          {shelf.icon} {shelf.label}
          <small>
            {shelfGot} / {shelfTotal}
          </small>
        </h3>
        <div className="fish-book-filter" role="group" aria-label="收集状态">
          {(['all', 'caught', 'unknown'] as const).map((value, index) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {['全部', '已收集', '未发现'][index]}
            </button>
          ))}
        </div>
      </div>
      <ul className="fish-book-grid toy-book-grid">
        {shelf.id === 'mecha'
          ? catalog.robots.filter((one) => {
              const owned = one.parts.some((id) => entries.has(id))
              return filter === 'all' || (filter === 'caught' ? owned : !owned)
            }).map((one) => (
              <RobotCard key={one.id} robot={one} shelf={shelf} entries={entries} onSelect={() => onSelect(one.id)} />
            ))
          : shelf.entries.filter((one) => filter === 'all' || (filter === 'caught' ? entries.has(one.id) : !entries.has(one.id)))
              .map((one) => <ToyCard key={one.id} toy={one} entry={entries.get(one.id)} onSelect={() => onSelect(one.id)} />)}
        {(shelf.id === 'mecha' ? catalog.robots : shelf.entries).every((item) => {
          const has = 'parts' in item ? item.parts.some((id) => entries.has(id)) : entries.has(item.id)
          return filter !== 'all' && (filter === 'caught' ? !has : has)
        }) && <li className="fish-book-empty">这里还没有符合条件的条目。</li>}
      </ul>
    </div>
  )
}

type DetailNavigation = {
  position: readonly [number, number]
  onBack: () => void
  onPrevious?: () => void
  onNext?: () => void
}

function DetailBar({ label, position: [index, total], onBack, onPrevious, onNext }: DetailNavigation & { label: string }) {
  return <div className="fish-detail-bar">
    <button type="button" className="fish-detail-back" onClick={onBack}>← 返回{label}</button>
    {total > 1 && <div className="fish-detail-pager">
      <button type="button" onClick={onPrevious} disabled={!onPrevious}>← 上一条</button>
      <span>{index} / {total}</span>
      <button type="button" onClick={onNext} disabled={!onNext}>下一条 →</button>
    </div>}
  </div>
}

function ToyCard({ toy, entry, onSelect }: {
  toy: ToyCatalogEntry
  entry?: CollectionEntry
  onSelect: () => void
}) {
  const visible = Boolean(entry)
  return (
    <li className={`fish-book-card${entry ? '' : ' unknown'}${toy.tier === 'hidden' && entry ? ' toy-hidden' : ''}`} data-entry={toy.id}>
      <button type="button" className="fish-book-card-button" onClick={onSelect} aria-label={visible ? `观察${toy.name}` : '查看未收集盲盒线索'}>
        <div className="fish-book-image">
          {toy.series === 'egg' ? <b className="fish-book-emoji" aria-hidden="true">{toy.emoji}</b> : <ToyIcon id={toy.id} />}
          <span>{entry ? '观察 ↗' : '未发现'}</span>
        </div>
        <div className="fish-book-name">
          <strong>{visible ? toy.name : '？？？'}</strong>
          <span className={`toy-tier is-${toy.tier}`}>{TIER_LABELS[toy.tier]}</span>
        </div>
        <p className="fish-book-hint">{visible ? toy.hint : toy.series === 'space' ? '航天玩具只在发射回收舱里：去看火箭发射，再把落下来的回收舱捞起来。' : toy.tier === 'hidden' ? '隐藏款：开盲盒时可能遇见。' : '去大货轮边上开盲盒吧。'}</p>
        {entry && <span className="fish-book-card-record">开到 {entry.catchCount} 次<span>首次 {new Date(entry.firstCaughtAt).toLocaleDateString('zh-CN')}</span></span>}
      </button>
    </li>
  )
}

function RobotCard({ robot, shelf, entries, onSelect }: {
  robot: ToyRobot
  shelf: Shelf
  entries: ReadonlyMap<string, CollectionEntry>
  onSelect: () => void
}) {
  const parts = robot.parts.map((id) => shelf.entries.find((one) => one.id === id)!)
  const owned = parts.filter((part) => entries.has(part.id)).length
  const known = owned > 0
  return (
    <li className={`fish-book-card toy-robot${owned ? '' : ' unknown'}${owned > 0 && owned < 4 ? ' incomplete' : ''}`} data-entry={robot.id}>
      <button type="button" className="fish-book-card-button" onClick={onSelect} aria-label={known ? `观察${robot.name}，零件 ${owned} / 4` : '查看未收集的机器人'}>
        <div className="fish-book-image">
          <ToyIcon id={robot.id} />
          <span>{owned ? '观察 ↗' : '未发现'}</span>
        </div>
        <div className="fish-book-name">
          <strong>{known ? robot.name : '？？？'}</strong>
          {known && <span className={`toy-faction is-${robot.faction}`}>{robot.factionLabel}</span>}
        </div>
        <div className="toy-parts" aria-label={`已收集 ${owned} / 4 个零件`}>
          {parts.map((part) => {
            const entry = entries.get(part.id)
            return <i key={part.id} className={entry ? 'got' : undefined} title={`${part.partLabel}${entry ? `：已拿到 ×${entry.catchCount}` : '：还没有'}`}>
              {part.partLabel}{entry && <small>×{entry.catchCount}</small>}
            </i>
          })}
        </div>
        <span className="fish-book-card-record">零件 {owned} / 4<span>{owned === 4 ? '已集齐' : '收集零件'}</span></span>
      </button>
    </li>
  )
}

function RobotDetail({
  robot,
  shelf,
  entries,
  ...navigation
}: DetailNavigation & {
  robot: ToyRobot
  shelf: Shelf
  entries: ReadonlyMap<string, CollectionEntry>
}) {
  const [chosenForm, setRobotForm] = useState<'robot' | 'vehicle'>('robot')
  const parts = robot.parts.map((id) => shelf.entries.find((one) => one.id === id)!)
  const owned = parts.filter((part) => entries.has(part.id)).length
  const known = owned > 0
  const complete = owned === 4
  // 零件没集齐：只画蓝图（拿到的零件真颜色、没拿到的蓝色虚影），变形形态锁着，集齐才解锁。
  const robotForm = complete ? chosenForm : 'robot'
  const ownedParts = parts.filter((part) => entries.has(part.id)).map((part) => part.id.split('-').pop() as MechaPart)
  return (
    <div className="fish-detail toy-detail">
      <DetailBar label={shelf.label} {...navigation} />
      <div className="fish-detail-scroll">
        <div className="fish-detail-stage">
          {known ? (
            <ToyPreview key={robot.id} id={robot.id} label={`${robot.name}（${robotForm === 'robot' ? (complete ? '机器人' : '拼装蓝图') : robot.vehicleLabel}）`} emoji="🤖" color={robot.color} robotForm={robotForm} ownedParts={complete ? undefined : ownedParts} />
          ) : (
            <div className="fish-unknown-preview">
              <ToyIcon id={robot.id} />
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
              <button type="button" aria-pressed={robotForm === 'vehicle'} disabled={!complete} title={complete ? undefined : '集齐 4 个零件才能看变形后的样子'} onClick={() => setRobotForm('vehicle')}>
                {complete ? `变形后：${robot.vehicleLabel}` : '🔒 变形后：？？？'}
              </button>
            </div>
            <p>
              {complete
                ? '四个零件已集齐，可以查看两种形态；拼装台将在后续开放。'
                : `已收集 ${owned} / 4 个零件。蓝色虚影是还没开到的零件，集齐了才能看到完整的机器人和变形后的样子。`}
            </p>
          </>}
          <dl className="fish-observation-stats">
            <div><dt>收集进度</dt><dd>{owned}<small> / 4 个零件</small></dd></div>
            {known && <div><dt>变形形态</dt><dd className="fish-stat-rarity">{complete ? robot.vehicleLabel : '？？？'}</dd></div>}
          </dl>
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
  shelf,
  ...navigation
}: DetailNavigation & {
  toy: ToyCatalogEntry
  entry?: CollectionEntry
  shelf: Shelf
}) {
  const visible = Boolean(entry)
  return (
    <div className="fish-detail toy-detail">
      <DetailBar label={shelf.label} {...navigation} />
      <div className="fish-detail-scroll">
        <div className={`fish-detail-stage is-${toy.tier}`}>
          {visible ? (
            <ToyPreview key={toy.id} id={toy.id} label={toy.name} emoji={toy.emoji} color={toy.color} />
          ) : (
            <div className="fish-unknown-preview">
              {toy.series === 'egg' ? <b className="fish-book-emoji">{toy.emoji}</b> : <ToyIcon id={toy.id} />}
              <span>？？？</span>
            </div>
          )}
        </div>
        <div className="fish-observation-details">
          <small className="fish-book-eyebrow">盲盒 · {entry ? '已收集' : '还没开到'}</small>
          <h2 className="fish-detail-name">
            {visible ? toy.name : '？？？'}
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
          <p>{visible ? toy.hint : toy.tier === 'hidden' ? '隐藏款：很难开到，开到就是金色的！' : '去大货轮边上开盲盒吧。'}</p>
          {entry && (
            <details><summary>观察笔记</summary><p>{toy.hint}</p>
              <p>首次记录：{new Date(entry.firstCaughtAt).toLocaleDateString('zh-CN')} · 最近开到：{new Date(entry.lastCaughtAt).toLocaleDateString('zh-CN')}</p>
            </details>
          )}
        </div>
      </div>
    </div>
  )
}
