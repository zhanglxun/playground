/**
 * 图鉴条目（卡牌类收集内容）：每个乐园存档槽一本，按条目单独存，不进 `GameSave`。
 * 首版只有珊瑚群岛的钓鱼图鉴（`collectionId = 'fish'`，`entryId` = 鱼种 id）。
 *
 * 云端表 `collection_entries`（`supabase/migrations/20261028120000_create_collection_entries.sql`）
 * 的列一一对应；两边都按 `mergeCollectionEntries` 的规则合并。
 */
export interface CollectionEntry {
  ownerScope: string
  slotId: string
  collectionId: string
  entryId: string
  catchCount: number
  bestSizeCm: number
  firstCaughtAt: string
  lastCaughtAt: string
  /** 本表自己的记录版本，与游戏存档版本无关。 */
  schemaVersion: number
  /** 本机有云端还没合并进去的改动。 */
  dirty: boolean
  /** 每次本机改动 +1：同步回写时，比上传那一刻新的改动不能被清掉 `dirty`。 */
  localRevision: number
}

export const COLLECTION_ENTRY_SCHEMA_VERSION = 1

/** 一次钓获（或其他收集）落到图鉴里的结果，渔获卡片据此标「新物种」「尺寸纪录」。 */
export interface CollectionRecordResult {
  entry: CollectionEntry
  isNew: boolean
  isRecord: boolean
  /** 记这一条之前的最大尺寸；第一次记时没有。 */
  previousBestCm?: number
}

export interface CollectionCatch {
  ownerScope: string
  slotId: string
  collectionId: string
  entryId: string
  sizeCm: number
  at: string
}

/** 把一次钓获记进已有条目（没有就新建）。尺寸只有严格变大才算纪录，第一条不算纪录。 */
export function recordCollectionCatch(
  existing: CollectionEntry | null,
  caught: CollectionCatch,
): CollectionRecordResult {
  const sizeCm = Math.round(caught.sizeCm * 10) / 10
  if (!existing) {
    return {
      entry: {
        ownerScope: caught.ownerScope,
        slotId: caught.slotId,
        collectionId: caught.collectionId,
        entryId: caught.entryId,
        catchCount: 1,
        bestSizeCm: sizeCm,
        firstCaughtAt: caught.at,
        lastCaughtAt: caught.at,
        schemaVersion: COLLECTION_ENTRY_SCHEMA_VERSION,
        dirty: true,
        localRevision: 1,
      },
      isNew: true,
      isRecord: false,
    }
  }
  const isRecord = sizeCm > existing.bestSizeCm
  return {
    entry: {
      ...existing,
      catchCount: existing.catchCount + 1,
      bestSizeCm: Math.max(existing.bestSizeCm, sizeCm),
      firstCaughtAt: earlier(existing.firstCaughtAt, caught.at),
      lastCaughtAt: later(existing.lastCaughtAt, caught.at),
      dirty: true,
      localRevision: existing.localRevision + 1,
    },
    isNew: false,
    isRecord,
    previousBestCm: existing.bestSizeCm,
  }
}

/**
 * 两份同一条目的合并（本机 + 云端，或两台设备）：次数和最大尺寸取较大——不相加，
 * 同一条鱼不会因为同步两次被算两次；首次取较早、最近取较晚。和云端
 * `merge_collection_entries` 的规则一致。身份字段、`dirty`、`localRevision` 取 `local`。
 */
export function mergeCollectionEntries(
  local: CollectionEntry,
  remote: Pick<
    CollectionEntry,
    'catchCount' | 'bestSizeCm' | 'firstCaughtAt' | 'lastCaughtAt' | 'schemaVersion'
  >,
): CollectionEntry {
  return {
    ...local,
    catchCount: Math.max(local.catchCount, remote.catchCount),
    bestSizeCm: Math.max(local.bestSizeCm, remote.bestSizeCm),
    firstCaughtAt: earlier(local.firstCaughtAt, remote.firstCaughtAt),
    lastCaughtAt: later(local.lastCaughtAt, remote.lastCaughtAt),
    schemaVersion: Math.max(local.schemaVersion, remote.schemaVersion),
  }
}

/** 两份条目的内容是否一样（不看 `dirty` / `localRevision`）。 */
export function sameCollectionContent(
  left: Pick<CollectionEntry, 'catchCount' | 'bestSizeCm' | 'firstCaughtAt' | 'lastCaughtAt'>,
  right: Pick<CollectionEntry, 'catchCount' | 'bestSizeCm' | 'firstCaughtAt' | 'lastCaughtAt'>,
): boolean {
  return (
    left.catchCount === right.catchCount &&
    left.bestSizeCm === right.bestSizeCm &&
    Date.parse(left.firstCaughtAt) === Date.parse(right.firstCaughtAt) &&
    Date.parse(left.lastCaughtAt) === Date.parse(right.lastCaughtAt)
  )
}

const earlier = (a: string, b: string) => (Date.parse(b) < Date.parse(a) ? b : a)
const later = (a: string, b: string) => (Date.parse(b) > Date.parse(a) ? b : a)
