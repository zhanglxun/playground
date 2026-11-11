import { getDefenseAudioSink } from './audio/defenseAudioBus'
import type { SfxContext, SfxFrame, SfxUnit, SfxUnitKind } from './audio/defenseSfx'
import * as THREE from 'three'

import {
  ACTS,
  ACT_NAMES,
  ACT_TITLES,
  ARMOR_CLASSES,
  actPhrase,
  counterText,
  materialText,
  CATEGORIES,
  CHAINS,
  CHAIN_LIST,
  ECONOMY,
  ENEMIES,
  MOTHERSHIP,
  OBSTACLE_CHAIN,
  OBSTACLES,
  TACTICS,
  chainFirst,
  chainFirstName,
  TIERS,
  eraOf,
  isChainId,
  type ActId,
  type BuildCategory,
  type ChainId,
  type EnemyKind,
  type Era,
  type SiteKind,
  type TierDef,
  type TacticId,
  type TierId,
} from './defenseData'
import { clearRuns, exportFileName, exportPayload, loadRuns, reportCount, saveRun } from './defenseReportStore'
import {
  PERMANENT_ERRORS,
  loadPending,
  savePending,
  uploadable,
  type ReportUpload,
} from './defenseReportCloud'
import {
  isClimax,
  mothershipPosition,
  prongCount,
  ringAhead,
  type CommanderPhase,
  type ScoutState,
} from './pirateCommander'
import { passiveRate, type LogisticsState } from './defenseLogistics'
import { PADS, groundPadAt } from './defensePads'
import { createDefenseRenderer } from './defenseRender'
import { DefenseSim, enemyPose, type CommandResult, type DefenseEvent } from './defenseSim'
import {
  compareSync,
  newRunMeta,
  type DefenseCloudPort,
  type DefenseCloudRaw,
  type DefenseCloudRecord,
  type DefenseSyncMeta,
} from './defenseCloud'
import { defenseStorageKey } from './defenseSave'
import { GROUND_Y } from '../cliffFortressLand'

/** 给 HUD 看的精简视图：只含 UI 需要的字段，值不变时不重复发布。 */
export interface DefenseView {
  phase: 'play' | 'over' | 'victory'
  act: ActId
  actName: string
  era: Era
  /** 本幕第几次进攻（从 1 数）与本幕常规进攻总数；`climax` 时是幕末高潮。 */
  assault: number
  assaults: number
  climax: boolean
  /** 海盗指挥官此刻在做什么，以及剩余秒数（巡航/集结/撤退时有意义）。 */
  commander: CommanderPhase
  commanderSeconds: number
  /** 母船要去打的登陆口名字（主攻）。 */
  targetGate: string | null
  /** 这次进攻的所有登陆口（多路时不止一个，主攻在前）。 */
  targetGates: string[]
  /** 侦察船：没放 / 在外面 / 回去报信了 / 被击沉。 */
  scout: ScoutState
  /** 这次进攻的战术名（「火船」「掩护突击」「佯攻」，两种混用时用「 + 」连接；蜂群也算）。
   * 侦察船回来报信之后、集结与出击时才显示，其余时候为 null。 */
  tactic: string | null
  /** 护卫舰数量。 */
  escorts: number
  /** 一句话讲清这一幕怎么推进（测试台与引导用）。 */
  mechanism: string
  /** 测试台状态。 */
  test: {
    speed: number
    invincible: boolean
    reports: number
    runs: number
    /** 战报上云：未登录 / 没配云端时为 null。`sent` 是本次打开以来传成功的份数。 */
    upload: { pending: number; sent: number; error: string | null } | null
  }
  /** 一句话战况（HUD 直接显示）。 */
  status: string
  mothershipStock: number
  mothershipStockMax: number
  /**
   * 1.18.3 R4：母船船体（百分比 0–100）与帆的完好度（0–100）；只在受过伤或决战时给，没有就不显示。
   * `floor`：决战前船体打不到这个百分比以下（保底）。
   */
  mothershipHull: { hull: number; sails: number; floor: number; decisive: boolean } | null
  /** 现在迎战能拿多少金币；0 表示不能迎战。 */
  hurryBonus: number
  canHurry: boolean
  nextUnlock: string
  /** 整备期（开局与过幕之后）：没有倒计时，等玩家「启航」；可以建造/升级/拆除/重建/修理，但被动收入、刷包、打捞暂停。 */
  prep: boolean
  /** 能不能点「启航」（= 整备期且还在进行中）与按钮文案，如「启航 · 开始第二幕」。 */
  canStart: boolean
  startLabel: string
  /** 左侧「母船动向」块：阶段名、目标登陆口名、离集结点的距离（5 一档，整备期与非巡航为 0）、倒计时秒数。 */
  fleet: { phaseName: string; gate: string | null; distance: number; seconds: number }
  /** 后勤概况（都是低频变化的整数 / 两位小数，位置类的东西在 `getLogistics()` 里逐帧取）。 */
  logistics: {
    depots: number
    passivePerSec: number
    cars: number
    boats: number
    packs: number
    crates: number
    /** 此刻挂着的沉船打捞点数。 */
    wrecks: number
    /** 本局各来源累计进账（金币）。 */
    income: Record<string, number>
  }
  tutorial: string | null
  repairCost: number
  coins: number
  coreHp: number
  coreMax: number
  /** 打到过的最远进度文字，如「第二幕 · 第 3 次进攻」。 */
  bestLabel: string
  enemiesLeft: number
  /** 建造栏：按分类分组的升级链（每条链显示它的一级，升级在选中炮位后进行）。 */
  categories: {
    id: BuildCategory
    label: string
    icon: string
    items: {
      chain: ChainId
      name: string
      chainName: string
      icon: string
      blurb: string
      /** 克制说明（开火的链才有）：「🏹 穿刺 · 克 🪶 轻型 · 弱 🛡 木盾 ⚙️ 铁甲」。 */
      combat: string
      /** 没解锁时的说明：「第二幕（火药）解锁」。 */
      unlockLabel: string
      cost: number
      range: number
      unlockAct: ActId
      locked: boolean
      /** 能建在哪类位上，如「塔位 / 高地位」。 */
      sites: string
      /** 这条链最高第几级，如「箭塔 → 连弩楼 → 火枪塔 → 机枪阵地」。 */
      path: string
    }[]
  }[]
  /** 已在建造栏里选中、等着点炮位落地的链。 */
  armed: ChainId | null
  armedName: string
  armedCost: number
  rebuildCost: number
  sellRefund: number
  /** 这一幕开放的登陆口。 */
  gateNames: string[]
  /** 这一幕会出现的海盗船。 */
  enemyNames: string[]
  selected: null | {
    padId: string
    label: string
    /** 位类型的中文名（塔位 / 高地位 / 拦截位）。 */
    site: string
    status: 'empty' | 'ok' | 'ruin'
    hp: number
    maxHp: number
    /** 当前这一级的名字与链名、第几级、这条链最高第几级（空位为空字符串 / 0）。 */
    kindName: string
    chainName: string
    blurb: string
    /** 这一级的克制说明与材质：「🏹 穿刺 · 克 🪶 轻型」「🪵 木构 · 怕 🔥 火焰」；空位为空字符串。 */
    combat: string
    material: string
    tier: number
    tiers: number
    /** 升到下一级：名字、价格、是否还没到幕数；链顶为 null。 */
    upgrade: null | { name: string; cost: number; locked: boolean; reason: string; gain: string }
  }
  message: string | null
}

export type DefenseCommand =
  | { type: 'build' }
  | { type: 'rebuild' }
  | { type: 'upgrade' }
  | { type: 'repair' }
  | { type: 'retry' }
  | { type: 'dismissTutorial' }
  | { type: 'sell' }
  | { type: 'hurry' }
  /** 整备期启航：开始本幕的第一次巡航。 */
  | { type: 'startAct' }
  /** 点收补给包（任何时候、没有补给站也能收）。 */
  | { type: 'collectPack'; id: number }
  /** 点收海上的战利品箱（只在非战斗阶段）。 */
  | { type: 'collectCrate'; id: number }
  | { type: 'restart' }
  | { type: 'deselect' }
  | { type: 'arm'; chain: ChainId | null }
  | { type: 'test'; action: TestAction }

/** 测试台指令（开发版或网址带 `?defenseTest=1` 时 HUD 才显示）。 */
export type TestAction =
  | { kind: 'jump'; act: ActId; climax?: boolean }
  | { kind: 'assaultNow' }
  | { kind: 'coins'; amount: number }
  | { kind: 'invincible' }
  | { kind: 'speed'; speed: number }
  /** 战报（1.18.3 战报 v1）：把本地攒的战报下载成 JSON；清空本地战报。 */
  | { kind: 'exportReports' }
  | { kind: 'clearReports' }

export interface DefenseController {
  readonly root: THREE.Group
  readonly sim: DefenseSim
  /** 世界每个逻辑步调用一次（`dt` = 游戏秒数，暂停时为 0）。 */
  step(dt: number): void
  /**
   * 每个渲染帧调用一次（`dt` = 本帧游戏秒数，暂停时为 0）。`camera` 给音效当听者：
   * 镜头焦点决定远近，镜头朝向决定左右声像。
   */
  frame(dt: number, camera?: THREE.Camera): void
  /** 屏幕射线最近的炮位（按各炮位自己的台面高度求交），没有则 null。 */
  pickPad(ray: THREE.Ray): string | null
  /** 屏幕射线最近的补给包 id（半径 `ECONOMY.pack.pickRadius`），没有则 null。 */
  pickPack(ray: THREE.Ray): number | null
  /** 屏幕射线（水面）最近的战利品箱 id，没有则 null。 */
  pickCrate(ray: THREE.Ray): number | null
  /** 现在点箱子能不能收（非战斗阶段）：光标变手型、箱子上显示提示圈。 */
  canCollectCrates(): boolean
  /** 补给包 / 巡逻车 / 巡逻艇 / 战利品箱 / 沉船点：渲染逐帧读（不进 `getView` 的发布比较，免得每帧发布）。 */
  getLogistics(): Readonly<LogisticsState>
  select(padId: string | null): void
  command(command: DefenseCommand): void
  flushSave(): void
  configurePersistence(storage: Pick<Storage, 'getItem' | 'setItem'>, saveSlotId: string): void
  /**
   * 接上云同步（登录账号才有）：先拉云端，按「谁更新」决定用云端还是本机，之后每次存档变化节流推送。
   * 必须在 `configurePersistence` 之后调用；失败只重试，不影响游戏。
   */
  configureCloud(port: DefenseCloudPort | null, saveId: string): void
  getView(): DefenseView
  subscribe(listener: (view: DefenseView) => void): () => void
  dispose(): void
}

/** 升级前后的数值对比，如「射程 24→30 · 伤害 12→20 · 耐久 100→140」；没变的项不列。 */
function upgradeGain(from: TierDef, to: TierDef): string {
  const rows: [string, number, number][] = [
    ['射程', from.range, to.range],
    ['伤害', from.damage, to.damage],
    ['耐久', from.hp, to.hp],
  ]
  return rows
    .filter(([, a, b]) => b > 0 && a !== b)
    .map(([label, a, b]) => `${label} ${a}→${b}`)
    .join(' · ')
}

const SITE_NAMES: Record<SiteKind, string> = {
  tower: '角楼位',
  ground: '空地',
  dock: '码头位',
  sea: '海位',
}
const PHASE_NAMES: Record<CommanderPhase, string> = {
  prep: '待命',
  cruise: '巡航',
  muster: '集结',
  assault: '来袭',
  retreat: '撤退补给',
  decisive: '决战',
}
const PICK_RADIUS = 3.4
/** 1.18.3 R3：海位在水面上，点中的容差比地面位宽一些（海面没有台面参照）。 */
const SEA_PICK_RADIUS = 5
const MESSAGE_SECONDS = 2.4
const KEY = 'cliffDefense'

export function getDefense(root: THREE.Object3D): DefenseController | undefined {
  return root.userData[KEY] as DefenseController | undefined
}

export function createDefenseController(): DefenseController {
  const sim = new DefenseSim(PADS, undefined, { starterShed: true })
  const renderer = createDefenseRenderer()
  // 战报（1.18.3 战报 v1）：每写完一份就存进浏览器本地（localStorage 不可用就只留在内存里）。
  const reportStorage = (() => {
    try {
      return globalThis.localStorage ?? null
    } catch {
      return null
    }
  })()
  let storedRuns = reportStorage ? loadRuns(reportStorage) : []
  // 战报上云（`defense_battle_reports`）：登录后写完的每一份进本机待传队列，按存档位批量传；
  // 游客的、本次打开前就写好的不补传。失败安静地留着下次再传；约束 / 权限拒绝的直接丢掉。
  let reportQueue: ReportUpload[] = loadPending(reportStorage)
  const reportSeen = new Set<string>([
    ...storedRuns.flatMap((r) => r.reports.map((x) => x.id)),
    ...reportQueue.map((u) => u.report.id),
  ])
  let reportBusy = false
  let reportWait = 0
  let reportsUploaded = 0
  let reportError: string | null = null
  sim.recorder.onChange = (run) => {
    if (reportStorage) {
      saveRun(reportStorage, run)
      storedRuns = loadRuns(reportStorage)
    } else storedRuns = [...storedRuns.filter((r) => r.runId !== run.runId), structuredClone(run)]
    let queued = false
    for (const report of run.reports) {
      if (reportSeen.has(report.id)) continue
      reportSeen.add(report.id)
      if (!cloud?.port.insertReports || !uploadable(run, report)) continue
      reportQueue.push({
        saveId: cloud.saveId,
        reportedAt: new Date().toISOString(),
        resumed: run.resumed,
        testTools: [...run.testTools],
        report: structuredClone(report),
      })
      queued = true
    }
    if (queued) {
      savePending(reportStorage, reportQueue)
      reportWait = 0
    }
  }
  /** 把当前存档位攒下的战报传上去（一次最多 20 份）。 */
  const flushReports = () => {
    const insert = cloud?.port.insertReports
    if (!cloud || !insert || reportBusy || reportWait > 0) return
    const saveId = cloud.saveId
    const batch = reportQueue.filter((u) => u.saveId === saveId).slice(0, 20)
    if (!batch.length) return
    reportBusy = true
    const ids = new Set(batch.map((u) => u.report.id))
    const drop = () => {
      reportQueue = reportQueue.filter((u) => !ids.has(u.report.id))
      savePending(reportStorage, reportQueue)
    }
    insert
      .call(cloud.port, saveId, batch)
      .then(() => {
        drop()
        reportsUploaded += batch.length
        reportError = null
      })
      .catch((err: unknown) => {
        const text = err instanceof Error ? err.message : String(err)
        reportError = text.slice(0, 80)
        if (PERMANENT_ERRORS.has(text.split(':')[0]!.trim())) drop()
        reportWait = CLOUD_RETRY
      })
      .finally(() => {
        reportBusy = false
      })
  }
  const listeners = new Set<(view: DefenseView) => void>()
  let selected: string | null = null
  let armed: ChainId | null = null
  let message: string | null = null
  let messageLeft = 0
  let extra = 0
  let lastKey = ''
  let publishAccum = 0
  let saveAccum = 0
  let tutorialDone = false
  /** 本次会话里第一次见到战利品箱时提示过没有（不存档，每次打开提示一次就够）。 */
  let lootHinted = false
  let testSpeed = 1
  let persistence: { storage: Pick<Storage, 'getItem' | 'setItem'>; key: string } | null = null
  // ---- 存档与云同步 ----
  /** 本局的同步元数据：每次存档内容变化 seq+1；「重新开始」换新一局。 */
  let sync: DefenseSyncMeta = newRunMeta()
  /** 上一次落盘的存档内容（不含元数据），用来判断有没有变化。 */
  let lastBody = ''
  let localFailed = false
  /** 本机启动时有没有存档（或玩家主动重新开始过）：没有就以云端为准，免得新设备的空局盖掉云端进度。 */
  let hadLocal = false
  let lastRecord: DefenseCloudRecord | null = null
  let cloud: { port: DefenseCloudPort; saveId: string } | null = null
  let cloudReady = false
  let cloudDirty = false
  let cloudBusy = false
  /** 距离下一次允许推送 / 重试拉取还有多少秒。 */
  let cloudWait = 0
  let loadRetry = false
  /** 云端更新、但此刻正在打仗，等到两次进攻之间再套用。 */
  let pendingRemote: DefenseCloudRaw | null = null
  const CLOUD_PUSH_INTERVAL = 8
  const CLOUD_RETRY = 30
  const betweenAttacks = () => {
    const phase = sim.state.commander.phase
    return sim.state.phase === 'play' && phase !== 'muster' && phase !== 'assault'
  }
  const persist = () => {
    if (!persistence && !cloud) return
    const checkpoint = sim.save()
    const body = JSON.stringify({ ...checkpoint, tutorialDone })
    if (body === lastBody && !localFailed) return
    if (body !== lastBody) {
      sync = { ...sync, seq: sync.seq + 1, updatedAt: new Date().toISOString() }
      lastBody = body
      cloudDirty = true
    }
    lastRecord = { checkpoint, tutorialDone, sync }
    if (!persistence) return
    try {
      persistence.storage.setItem(
        persistence.key,
        JSON.stringify({ ...checkpoint, tutorialDone, sync }),
      )
      localFailed = false
    } catch {
      localFailed = true
      say('本机存档写入失败，请检查浏览器存储空间')
    }
  }
  const pushCloud = (force = false) => {
    if (!cloud || !cloudReady || cloudBusy || pendingRemote || !lastRecord) return
    if (!cloudDirty || (!force && cloudWait > 0)) return
    const port = cloud
    const record = lastRecord
    cloudBusy = true
    port.port
      .push(port.saveId, record)
      .then(({ remote, applied }) => {
        cloudBusy = false
        cloudWait = CLOUD_PUSH_INTERVAL
        if (applied || compareSync(remote.sync, record.sync) <= 0) {
          // 写进去了（或云端与我们一样新）：本机在这之后又变过就保持 dirty，下一轮再推。
          if (lastRecord?.sync.seq === record.sync.seq) cloudDirty = false
          return
        }
        cloudDirty = false
        adoptRemote(remote)
      })
      .catch((error: unknown) => {
        // 离线 / 乐园存档还没传上云端：稍后重试，本机存档不受影响。
        cloudBusy = false
        cloudWait = CLOUD_RETRY
        console.warn('[海防云存档] 推送失败，30 秒后重试：', error)
      })
  }
  /** 套用云端的海防存档。只在两次进攻之间做；打仗中先放着。 */
  function adoptRemote(remote: DefenseCloudRaw): boolean {
    if (!betweenAttacks()) {
      pendingRemote = remote
      return false
    }
    pendingRemote = null
    if (!sim.restore(remote.checkpoint)) {
      cloudReady = false
      say('云端海防存档不兼容，继续使用本机进度')
      return false
    }
    tutorialDone = remote.tutorialDone
    sync = remote.sync
    selected = null
    armed = null
    lastBody = JSON.stringify({ ...sim.save(), tutorialDone })
    lastRecord = { checkpoint: sim.save(), tutorialDone, sync }
    cloudDirty = false
    localFailed = true // 强制把套用后的状态写回本机
    persistLocalOnly()
    say('已同步云端海防进度')
    publish(true)
    return true
  }
  const persistLocalOnly = () => {
    if (!persistence || !lastRecord) return
    try {
      persistence.storage.setItem(
        persistence.key,
        JSON.stringify({ ...lastRecord.checkpoint, tutorialDone, sync }),
      )
      localFailed = false
    } catch {
      localFailed = true
    }
  }
  const loadCloud = () => {
    if (!cloud) return
    const { port, saveId } = cloud
    loadRetry = false
    port
      .load(saveId)
      .then((remote) => {
        console.info(
          '[海防云存档] 已连接云端：',
          remote ? `云端有存档（第 ${remote.sync.seq} 次写入）` : '云端还没有存档',
        )
        if (!remote) {
          // 云端还没有：本机有进度就推上去。
          cloudReady = true
          if (hadLocal) cloudDirty = true
          return
        }
        cloudReady = true
        if (!hadLocal || compareSync(remote.sync, sync) > 0) adoptRemote(remote)
        else if (compareSync(remote.sync, sync) < 0) cloudDirty = true
      })
      .catch((error: unknown) => {
        loadRetry = true
        cloudWait = CLOUD_RETRY
        console.warn('[海防云存档] 读取云端失败（未读成功前不会推送），30 秒后重试：', error)
      })
  }

  const say = (text: string) => {
    message = text
    messageLeft = MESSAGE_SECONDS
  }

  const gateName = (id: string | null) => sim.map.gates.find((g) => g.id === id)?.name ?? null
  const progressLabel = (code: number) => {
    const act = Math.min(3, Math.max(1, Math.floor(code / 10))) as ActId
    const n = code % 10
    return n >= ACTS[act].assaults
      ? `${ACT_NAMES[act]} · 幕末高潮`
      : `${ACT_NAMES[act]} · 第 ${n + 1} 次进攻`
  }

  /** 战术对玩家揭晓了没有：侦察船回来报信，或者已经集结/出击。 */
  const tacticRevealed = () => {
    const c = sim.state.commander
    // 出击后看得见；集结时或侦察船回报后要有信号塔以上的侦察设施才知道战术（1.18.3 §7.3）。
    return (
      c.phase === 'assault' ||
      (sim.intelLevel() >= 2 &&
        (c.phase === 'muster' || (c.phase === 'cruise' && c.scout === 'back')))
    )
  }
  /**
   * 1.18.3 R5：指挥官这次为什么这么打（按缺口加分选的主战术）。出击时一律显示（船已经开过来了，看得见）；
   * 集结时有信号塔才显示（与战术本身的情报分级一致）。
   */
  const REASONS: Partial<Record<TacticId, string>> = {
    airRaid: '海盗看出主攻口对空火力薄弱',
    bombard: '海盗看出主攻口缺打铁甲的重炮',
    smoke: '海盗看出主攻口没有能看穿烟幕的侦察',
    breach: '海盗看见主攻口外布了海障，派撞角船来撞',
  }
  const reasonText = (assault: boolean): string | null => {
    const c = sim.state.commander
    if (!c.reason || (!assault && !tacticRevealed())) return null
    return REASONS[c.reason] ?? null
  }
  const tacticName = (): string | null => {
    const c = sim.state.commander
    return tacticRevealed() && c.prongs.length
      ? c.tactics.map((t) => TACTICS[t].name).join(' + ')
      : null
  }
  /** 佯攻的说明：护卫舰在哪里佯攻，主攻在哪里。 */
  const feintText = (): string | null => {
    const c = sim.state.commander
    if (!c.tactics.includes('feint')) return null
    const decoys = c.prongs.filter((p) => p.decoy).map((p) => gateName(p.gate) ?? p.gate)
    const main = c.prongs.find((p) => !p.decoy)
    return decoys.length && main
      ? `护卫舰在${decoys.join('、')}佯攻，主攻在${gateName(main.gate) ?? main.gate}`
      : null
  }

  /** 进攻方向：没有侦察设施时，出击之前看不到（空数组）。 */
  const targetGates = () =>
    sim.targetKnown() ? sim.state.commander.prongs.map((p) => gateName(p.gate) ?? p.gate) : []
  /** 雷达站才有：这次来袭的构成（护甲图标 + 名字 × 数量），集结时显示。 */
  const composition = (): string | null => {
    if (sim.intelLevel() < 3) return null
    const counts = new Map<EnemyKind, number>()
    const add = (k: EnemyKind) => counts.set(k, (counts.get(k) ?? 0) + 1)
    for (const p of sim.state.commander.prongs) p.queue.forEach(add)
    for (const e of sim.state.enemies) if (e.alive && e.role === 'assault' && !e.landed) add(e.kind)
    // 登陆兵（含 R5 的变种）不是船，不进来袭构成。
    for (const k of [...counts.keys()]) if (ENEMIES[k].ground) counts.delete(k)
    if (!counts.size) return null
    return [...counts]
      .map(([k, n]) => `${ARMOR_CLASSES[ENEMIES[k].armorClass].icon}${ENEMIES[k].name}×${n}`)
      .join(' ')
  }

  const statusLine = (): string => {
    const s = sim.state
    const c = s.commander
    if (s.phase === 'victory') return '海盗母船败退，崖岛守住了！'
    if (s.phase === 'over') return '总部失守'
    const gates = targetGates()
    const gate = gates[0] ?? '海岸'
    const others = gates.slice(1)
    const split = others.length ? `，护卫舰分兵去${others.join('、')}` : ''
    const sec = Math.max(0, Math.ceil(c.timer))
    switch (c.phase) {
      case 'prep':
        return `整备中 · 母船在海上待命 · 布好防线点「启航」开始${ACT_TITLES[c.act]}`
      case 'cruise':
        // 没有侦察设施：看不出母船要打哪边，只能自己盯着它往哪开。
        if (!gates.length)
          return c.scout === 'out'
            ? '侦察船出动了——击沉它，海盗就摸不清你的布防'
            : c.timer > 0
              ? `母船巡航中 · ${sec} 秒后集结 · 造烽火台才能提前知道它打哪边`
              : '母船正在赶往集结点 · 造烽火台才能提前知道它打哪边'
        if (c.scout === 'out') return `侦察船正摸向${gate}——击沉它，海盗就摸不清你的布防`
        return c.timer > 0
          ? `母船巡航中，主攻${gate}${split} · ${sec} 秒后集结`
          : `母船正赶往${gate}外海${split}`
      case 'muster': {
        if (!gates.length) return `⚠ 海盗正在集结放船！${sec} 秒后进攻 · 看母船停在哪一侧`
        const tactic = tacticName()
        const feint = tactic ? feintText() : null
        const force = composition()
        return `⚠ 海盗在${gates.join('、')}外集结，正放船下水！${sec} 秒后进攻${
          tactic && c.act >= 2 ? ` · 战术：${tactic}${reasonText(false) ? `（${reasonText(false)}）` : ''}` : ''
        }${feint ? `（${feint}）` : ''}${force ? ` · 来袭：${force}` : ''}`
      }
      case 'assault': {
        const feint = feintText()
        if (feint) return `佯攻！${feint} · 战术：${tacticName()}`
        const why = reasonText(true)
        if (c.act >= 2 && c.tactics[0] !== 'swarm')
          return `${isClimax(c) ? '幕末总攻' : '海盗来袭'}：${gates.join('、')} · 战术：${
            c.tactics.map((t) => TACTICS[t].name).join(' + ')
          }${why ? `（${why}）` : ''}`
        if (isClimax(c))
          return gates.length >= 2
            ? `全面总攻！${gates.join('、')}同时来袭，登陆兵直扑总部`
            : `幕末总攻！${gates.join('、')}`
        return `海盗来袭：${gates.join('、')}`
      }
      case 'retreat':
        return '母船撤退补给中 · 抓紧修补工事'
      case 'decisive': {
        // 1.18.3 R4.4：决战——母船轮流开进各登陆口的泊位，船体打到零才通关。
        const m = s.mothership
        const hull = Math.round((m.hp / m.maxHp) * 100)
        return `决战！母船逼近海岸 · 船体 ${hull}% · 用重炮和反舰导弹击沉它${
          m.decisive?.stage === 'hold' ? ' · 舷炮与导弹正在压制登陆口' : ''
        }`
      }
    }
  }

  const mechanism = (): string => {
    const c = sim.state.commander
    const def = ACTS[c.act]
    const n = prongCount(c)
    return `${ACT_TITLES[c.act]}：${def.assaults} 次常规进攻 + 幕末总攻，打退总攻进入${
      c.act < 3 ? ACT_TITLES[(c.act + 1) as ActId] : '胜利'
    } · 这次 ${n} 路${n > 1 ? '（护卫舰分兵）' : ''}`
  }

  /** 母船离主攻走廊入口的距离（只在巡航里有意义，5 一档）。 */
  const fleetDistance = (): number => {
    const c = sim.state.commander
    const main = sim.map.corridors.find((k) => k.id === c.targetCorridor)
    if (c.phase !== 'cruise' || !main) return 0
    return Math.round(ringAhead(sim.map, sim.state.mothership.s, main.ringS) / 5) * 5
  }
  const fleetSeconds = (): number => {
    const c = sim.state.commander
    if (c.phase === 'prep' || c.phase === 'assault') return 0
    return Math.max(0, Math.ceil(c.phase === 'cruise' ? sim.musterEta() : c.timer))
  }

  const getView = (): DefenseView => {
    const s = sim.state
    const c = s.commander
    // 教程只数“有武器的工事”：开局送的补给棚不算布防。
    const guns = [...s.towers.values()].filter((t) => TIERS[t.kind].weapon).length
    const pad = selected ? sim.getPad(selected) : undefined
    const tower = selected ? s.towers.get(selected) : undefined
    const def = tower ? TIERS[tower.kind] : undefined
    // 1.18.3 R3：海障不是炮，它有自己的一级与升级路径。
    const obstacle = selected ? s.obstacles.get(selected) : undefined
    const obstacleDef = obstacle ? OBSTACLES[obstacle.kind] : undefined
    const next = CHAIN_LIST.flatMap((ch) => ch.tiers).find((t) => t.unlockAct === c.act + 1)
    const upgrade = (() => {
      if (obstacle && !obstacle.broken) {
        const n = sim.obstacleUpgradeTarget(obstacle.padId)
        return n
          ? {
              name: n.name,
              cost: n.cost,
              locked: c.act < n.unlockAct,
              reason: c.act < n.unlockAct ? `${actPhrase(n.unlockAct)}解锁` : '',
              gain: '',
            }
          : null
      }
      if (!tower || tower.state !== 'ok') return null
      const n = sim.upgradeTarget(tower.padId)
      return n
        ? {
            name: n.name,
            cost: n.cost,
            locked: c.act < n.unlockAct,
            reason: c.act < n.unlockAct ? `${actPhrase(n.unlockAct)}解锁` : '',
            gain: def ? upgradeGain(def, n) : '',
          }
        : null
    })()
    const actDef = ACTS[c.act]
    const bonus = sim.hurryBonus()
    return {
      phase: s.phase,
      act: c.act,
      actName: ACT_TITLES[c.act],
      era: eraOf(c.act),
      assault: Math.min(c.assault + 1, actDef.assaults),
      assaults: actDef.assaults,
      climax: isClimax(c),
      commander: c.phase,
      commanderSeconds: Math.max(0, Math.ceil(c.timer)),
      targetGate: sim.targetKnown() ? gateName(c.targetGate) : null,
      targetGates: targetGates(),
      scout: c.scout,
      tactic: tacticName(),
      escorts: s.mothership.escorts.filter((e) => !e.sunk).length,
      mechanism: mechanism(),
      test: {
        speed: testSpeed,
        invincible: sim.debugInvincible,
        reports: reportCount(storedRuns),
        runs: storedRuns.length,
        upload: cloud?.port.insertReports
          ? {
              pending: reportQueue.filter((u) => u.saveId === cloud!.saveId).length,
              sent: reportsUploaded,
              error: reportError,
            }
          : null,
      },
      status: statusLine(),
      mothershipStock: s.mothership.stock,
      mothershipStockMax: s.mothership.stockMax,
      mothershipHull:
        c.phase === 'decisive' || s.mothership.hp < s.mothership.maxHp || s.mothership.sails < 1
          ? {
              hull: Math.round((s.mothership.hp / s.mothership.maxHp) * 100),
              sails: Math.round(s.mothership.sails * 100),
              floor: Math.round(MOTHERSHIP.floor * 100),
              decisive: c.phase === 'decisive',
            }
          : null,
      hurryBonus: bonus,
      canHurry: s.phase === 'play' && (c.phase === 'cruise' || c.phase === 'muster') && c.timer > 0,
      prep: c.phase === 'prep',
      canStart: s.phase === 'play' && c.phase === 'prep',
      startLabel: `启航 · 开始${ACT_TITLES[c.act]}`,
      fleet: {
        phaseName: PHASE_NAMES[c.phase],
        gate: sim.targetKnown() ? gateName(c.targetGate) : null,
        distance: fleetDistance(),
        seconds: fleetSeconds(),
      },
      logistics: (() => {
        const l = s.logistics
        const supply = [...s.towers.values()].filter(
          (t) => t.state === 'ok' && TIERS[t.kind].chain === 'supply',
        )
        return {
          depots: supply.length,
          passivePerSec:
            Math.round(
              passiveRate(supply.map((t) => ({ pad: sim.getPad(t.padId)!, def: TIERS[t.kind] }))) *
                100,
            ) / 100,
          cars: l.cars.length,
          boats: l.boats.length,
          packs: l.packs.length,
          crates: l.crates.length,
          wrecks: l.wrecks.filter((w) => w.active && !w.done).length,
          income: { ...s.income },
        }
      })(),
      nextUnlock: next ? `${actPhrase(next.unlockAct)}解锁${next.name}` : '全部工事已解锁',
      tutorial:
        tutorialDone || c.totalAssaults > 0
          ? null
          : !guns
            ? '① 岛上已经送你一座补给棚（会自动产金币、派车收集装箱）。右下角打开建造，选箭塔，再点发亮的工位。'
            : guns < 2
              ? '② 看母船往哪开：船在滩头抢金币，放出的登陆兵沿陆路直扑总部，要在路上截住它们。'
              : c.phase === 'prep'
                ? '③ 布好了就点「启航」，母船才会出发。'
                : '③ 布好了就点「迎战」，不用干等母船。',
      repairCost: selected ? sim.repairCost(selected) : 0,
      coins: s.coins,
      coreHp: s.coreHp,
      coreMax: s.coreMax,
      bestLabel: progressLabel(Math.max(s.best, sim.progress())),
      enemiesLeft: s.enemies.filter((e) => e.alive && e.role === 'assault').length,
      categories: CATEGORIES.map((cat) => ({
        ...cat,
        items: CHAIN_LIST.filter((ch) => ch.category === cat.id).map((ch) => {
          // 1.18.3 R3：海障链不是炮（不开火），它的"一级"是暗桩，单独取自 OBSTACLES。
          if (ch.id === 'obstacle') {
            const o1 = OBSTACLES.stakes
            return {
              chain: ch.id,
              name: o1.name,
              chainName: ch.name,
              icon: o1.icon,
              blurb: o1.blurb,
              combat: '',
              unlockLabel: `${actPhrase(o1.unlockAct)}解锁`,
              cost: o1.cost,
              range: 0,
              unlockAct: o1.unlockAct,
              locked: c.act < o1.unlockAct,
              sites: ch.sites.map((x) => SITE_NAMES[x]).join(' / '),
              path: OBSTACLE_CHAIN.map((k) => OBSTACLES[k].name).join(' → '),
            }
          }
          const t1 = ch.tiers[0]!
          return {
            chain: ch.id,
            name: t1.name,
            chainName: ch.name,
            icon: t1.icon,
            blurb: t1.blurb,
            combat: t1.damageType ? counterText(t1.damageType) : '',
            unlockLabel: `${actPhrase(t1.unlockAct)}解锁`,
            cost: t1.cost,
            range: t1.range,
            unlockAct: t1.unlockAct,
            locked: c.act < t1.unlockAct,
            sites: ch.sites.map((x) => SITE_NAMES[x]).join(' / '),
            path: ch.tiers.map((t) => t.name).join(' → '),
          }
        }),
      })).filter((cat) => cat.items.length > 0 && c.act >= cat.fromAct),
      armed,
      armedName: armed ? chainFirst(armed).name : '',
      armedCost: armed ? chainFirst(armed).cost : 0,
      rebuildCost: sim.rebuildCost(selected ?? undefined),
      sellRefund: sim.sellRefund(selected ?? undefined),
      gateNames: sim.map.gates.filter((g) => g.act <= c.act).map((g) => g.name),
      // 护甲图标在前：一眼看出这一幕该用哪种伤害（1.18.3「看图标就懂」）。
      enemyNames: [...actDef.enemies, ...actDef.raiders].map(
        (k) => `${ARMOR_CLASSES[ENEMIES[k].armorClass].icon} ${ENEMIES[k].name}`,
      ),
      selected:
        pad && selected
          ? obstacle
            ? {
                padId: selected,
                label: pad.label,
                site: SITE_NAMES[pad.site],
                status: obstacle.broken ? ('ruin' as const) : ('ok' as const),
                hp: Math.round(obstacle.hp),
                maxHp: Math.round(obstacle.maxHp),
                kindName: obstacleDef?.name ?? '',
                chainName: '海障链',
                blurb: obstacleDef?.blurb ?? '',
                combat: '',
                material: '',
                tier: obstacleDef?.tier ?? 0,
                tiers: 4,
                upgrade,
              }
            : {
                padId: selected,
                label: pad.label,
                site: SITE_NAMES[pad.site],
                status: tower ? tower.state : 'empty',
                hp: Math.round(tower?.hp ?? 0),
                maxHp: Math.round(tower?.maxHp ?? 0),
                kindName: def?.name ?? '',
                chainName: def ? CHAINS[def.chain].name : '',
                blurb: def?.blurb ?? '',
                combat: def?.damageType ? counterText(def.damageType) : '',
                material: def ? materialText(def.material) : '',
                tier: def?.tier ?? 0,
                tiers: def ? CHAINS[def.chain].tiers.at(-1)!.tier : 0,
                upgrade,
              }
          : null,
      message,
    }
  }

  const publish = (force = false) => {
    const view = getView()
    const key = JSON.stringify(view)
    if (!force && key === lastKey) return
    lastKey = key
    listeners.forEach((l) => l(view))
  }

  // ---- 音效桥（AudioControls 登记了出口才有；见 audio/defenseAudioBus.ts） ----
  /** 听者：镜头视线与海面的交点、屏幕向右在世界里的方向、听觉半径（约 0.8 个屏宽）。 */
  const listener = { x: 14, z: 14, rx: 1, rz: 0, range: 160 }
  const SFX_UNIT: Readonly<Record<EnemyKind, SfxUnitKind>> = {
    skiff: 'rowboat',
    longboat: 'rowboat',
    fireship: 'rowboat',
    raider: 'motorboat',
    transport: 'steamship',
    gunboat: 'steamship',
    marine: 'marine',
    // 1.18.3 R2：没有专门的空中单位声，暂按帆船类处理（待听评）。
    kite: 'rowboat',
    bomballoon: 'rowboat',
    bombketch: 'rowboat',
    // 1.18.3 R3：撞角船按铁壳机动艇，破障艇与烟幕船按小木艇。
    ram: 'motorboat',
    sapper: 'rowboat',
    smokeboat: 'rowboat',
    // 1.18.3 R5：登陆兵变种走登陆兵的脚步声。
    shieldman: 'marine',
    engineer: 'marine',
    heavy: 'marine',
    // 1.18.3 R6：直升机、轰炸机暂按机动艇的发动机声（待听评）。
    gunheli: 'motorboat',
    seabomber: 'motorboat',
    lander: 'motorboat',
    rocketboat: 'motorboat',
  }
  const camDir = new THREE.Vector3()
  const camRight = new THREE.Vector3()
  const updateListener = (camera: THREE.Camera): void => {
    camera.getWorldDirection(camDir)
    camRight.setFromMatrixColumn(camera.matrixWorld, 0)
    const p = camera.position
    if (camDir.y < -0.05) {
      const t = (GROUND_Y - p.y) / camDir.y
      listener.x = p.x + camDir.x * t
      listener.z = p.z + camDir.z * t
    }
    const len = Math.hypot(camRight.x, camRight.z)
    if (len > 1e-3) {
      listener.rx = camRight.x / len
      listener.rz = camRight.z / len
    }
    if (camera instanceof THREE.OrthographicCamera)
      listener.range = Math.max(
        40,
        ((camera.right - camera.left) / Math.max(camera.zoom, 0.01)) * 0.8,
      )
  }
  const sfxContext = (): SfxContext => {
    const towers: Record<string, { tier: TierId; x: number; z: number }> = {}
    for (const t of sim.state.towers.values()) {
      const pad = sim.getPad(t.padId)
      if (pad) towers[t.padId] = { tier: t.kind, x: pad.x, z: pad.z }
    }
    return {
      camera: { x: listener.x, z: listener.z },
      right: { x: listener.rx, z: listener.rz },
      range: listener.range,
      act: sim.act,
      towers,
    }
  }
  let sfxClock = performance.now()
  const boatCargo = new Map<string, number>()
  const sfxUpdate = (paused: boolean): void => {
    const sfx = getDefenseAudioSink()
    const now = performance.now()
    const realDt = Math.min(0.25, (now - sfxClock) / 1000)
    sfxClock = now
    if (!sfx) return
    const s = sim.state
    const units: SfxUnit[] = []
    for (const e of s.enemies) {
      if (!e.alive || e.landed) continue
      const def = ENEMIES[e.kind]
      if (def.ground && e.wait > 0) continue
      const p = enemyPose(e)
      units.push({ id: `e${e.id}`, kind: SFX_UNIT[e.kind], x: p.x, z: p.z, speed: e.speed })
    }
    const ring = mothershipPosition(sim.map, s.mothership)
    units.push({
      id: 'mothership',
      kind: 'mothership',
      x: ring.x,
      z: ring.z,
      speed: s.mothership.v,
    })
    s.mothership.escorts.forEach((e, k) => {
      if (e.sunk) return
      const p = sim.map.ringPoint(e.s)
      units.push({ id: `escort${k}`, kind: 'escort', x: p.x, z: p.z, speed: e.v })
    })
    // 巡逻艇在海上捞起战利品 / 沉船：模拟器没有事件，按货舱件数变多来判断。
    for (const b of s.logistics.boats) {
      const had = boatCargo.get(b.id) ?? 0
      if (b.cargo.length > had) sfx.onAction('boatCollect', sfxContext(), { x: b.x, z: b.z })
      boatCargo.set(b.id, b.cargo.length)
    }
    for (const b of s.logistics.boats)
      if (b.mode !== 'docked')
        units.push({
          id: b.id,
          kind: 'patrolboat',
          x: b.x,
          z: b.z,
          speed: b.mode === 'collect' ? 0 : 8,
        })
    for (const c of s.logistics.cars)
      if (c.mode !== 'home') units.push({ id: c.id, kind: 'patrolcar', x: c.x, z: c.z, speed: 3 })
    const frame: SfxFrame = {
      ...sfxContext(),
      units,
      combat: s.commander.phase === 'assault' || s.commander.phase === 'muster',
      paused,
    }
    sfx.update(frame, realDt)
  }
  const sfxAction = (
    action: Parameters<NonNullable<ReturnType<typeof getDefenseAudioSink>>['onAction']>[0],
    padId?: string | null,
  ): void => {
    const sfx = getDefenseAudioSink()
    if (!sfx) return
    const pad = padId ? sim.getPad(padId) : undefined
    sfx.onAction(action, sfxContext(), pad ? { x: pad.x, z: pad.z } : undefined)
  }

  const handleEvents = (events: readonly DefenseEvent[]) => {
    renderer.pushEvents(events)
    const sfx = getDefenseAudioSink()
    if (sfx && events.length) {
      const ctx = sfxContext()
      for (const e of events) sfx.onEvent(e, ctx)
    }
    for (const e of events) {
      if (e.type === 'assaultClear' && !e.climax) say(`打退了这次进攻！奖励 ${e.reward} 金币`)
      else if (e.type === 'actClear')
        say(
          e.act < 3
            ? `${ACT_TITLES[e.act]}守住了！奖励 ${e.reward} 金币，进入${ACT_TITLES[(e.act + 1) as ActId]}`
            : '海盗母船败退！',
        )
      else if (e.type === 'commander' && e.phase === 'muster')
        say(
          `海盗在${targetGates().join('、') || '外海'}集结！${
            sim.act >= 2 && tacticName() ? `战术：${tacticName()}` : ''
          }`,
        )
      else if (e.type === 'blast')
        say(e.bomb ? '空袭！炸弹落在工事上——防空链能把它们打下来' : '火船自爆了！检查受损的工事')
      else if (e.type === 'scout')
        say(
          e.result === 'lost'
            ? '击沉侦察船！海盗这次摸不清布防，兵力减弱'
            : `侦察船回到母船：海盗摸清了${gateName(e.gate) ?? '海岸'}的布防`,
        )
      else if (e.type === 'income' && e.source === 'salvage')
        say(`巡逻艇打捞回港，入账 ${e.amount} 金币`)
      else if (e.type === 'fled')
        say(
          e.looted > 0 ? `海盗船抢了 ${e.looted} 金币，掉头跑了！` : '海盗船什么也没抢到，掉头跑了',
        )
      else if (e.type === 'relief') {
        if (e.on) say('村民凑钱支援：先把防线立起来！')
      } else if (e.type === 'towerDown') say('有工事被打垮了，点它的废墟可以重建')
      else if (e.type === 'over') say('要塞失守了…')
    }
  }

  const result = (r: CommandResult, ok: string) => {
    say(r.ok ? ok : r.reason)
  }

  return {
    root: renderer.root,
    sim,
    step(dt) {
      sim.step(dt * testSpeed)
      extra = 0
      handleEvents(sim.drainEvents())
      if (!lootHinted && sim.state.logistics.crates.length > 0) {
        lootHinted = true
        say('海上漂来战利品箱：打退进攻后点它就能打捞，码头的巡逻艇也会去捞')
      }
      messageLeft -= dt
      if (messageLeft <= 0) message = null
      saveAccum += dt
      if (saveAccum >= 1) {
        saveAccum = 0
        persist()
      }
      if (cloud) {
        cloudWait = Math.max(0, cloudWait - dt)
        if (pendingRemote && betweenAttacks()) adoptRemote(pendingRemote)
        else if (loadRetry && cloudWait <= 0) loadCloud()
        else pushCloud()
        reportWait = Math.max(0, reportWait - dt)
        flushReports()
      }
      publishAccum += dt
      if (publishAccum >= 0.1) {
        publishAccum = 0
        publish()
      }
    },
    frame(dt, camera) {
      extra = Math.min(0.1, extra + dt)
      renderer.update(sim, extra, dt, selected, armed)
      if (camera) updateListener(camera)
      sfxUpdate(dt === 0)
    },
    pickPad(ray) {
      let best: string | null = null,
        bestDist = PICK_RADIUS
      const plane = new THREE.Plane()
      const hit = new THREE.Vector3()
      // 先认固定位（角楼、码头）与已经建了工事的地面位：工事有高度，按台面上方一点的平面求交。
      const known = [...PADS, ...[...sim.state.towers.keys()].flatMap((id) => sim.getPad(id) ?? [])]
      for (const pad of known) {
        plane.set(new THREE.Vector3(0, 1, 0), -(GROUND_Y + (pad.lift ?? 0) + 1))
        if (!ray.intersectPlane(plane, hit)) continue
        const d = Math.hypot(pad.x - hit.x, pad.z - hit.z)
        if (d < bestDist) {
          bestDist = d
          best = pad.id
        }
      }
      if (best) return best
      // 1.18.3 R3：海位在���面上（y = 0），用水平面求交找最近的一个。
      plane.set(new THREE.Vector3(0, 1, 0), 0)
      if (ray.intersectPlane(plane, hit)) {
        let seaBest: string | null = null
        let seaDist = SEA_PICK_RADIUS
        for (const pad of sim.seaPads) {
          const d = Math.hypot(pad.x - hit.x, pad.z - hit.z)
          if (d < seaDist) {
            seaDist = d
            seaBest = pad.id
          }
        }
        if (seaBest) return seaBest
      }
      // 没点中已有的：点的是地面上的哪一格（只认可建格）。
      plane.set(new THREE.Vector3(0, 1, 0), -GROUND_Y)
      if (!ray.intersectPlane(plane, hit)) return null
      return groundPadAt(hit.x, hit.z)?.id ?? null
    },
    pickPack(ray) {
      let best: number | null = null,
        bestDist = ECONOMY.pack.pickRadius
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(GROUND_Y + 0.5))
      const hit = new THREE.Vector3()
      if (!ray.intersectPlane(plane, hit)) return null
      for (const pack of sim.state.logistics.packs) {
        const d = Math.hypot(pack.x - hit.x, pack.z - hit.z)
        if (d < bestDist) {
          bestDist = d
          best = pack.id
        }
      }
      return best
    },
    pickCrate(ray) {
      let best: number | null = null,
        bestDist = ECONOMY.loot.pickRadius
      // 箱子漂在水面（y ≈ 0）：射线与水面求交，找最近的箱子。
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3)
      const hit = new THREE.Vector3()
      if (!ray.intersectPlane(plane, hit)) return null
      for (const crate of sim.state.logistics.crates) {
        const d = Math.hypot(crate.x - hit.x, crate.z - hit.z)
        if (d < bestDist) {
          bestDist = d
          best = crate.id
        }
      }
      return best
    },
    canCollectCrates: () => sim.canCollectCrates(),
    getLogistics: () => sim.state.logistics,
    select(padId) {
      // 建造栏里选中了工事：点空炮位直接落地，并保持选中方便连造。
      if (padId && armed && !sim.state.towers.has(padId) && !sim.state.obstacles.has(padId)) {
        selected = padId
        const built = sim.build(padId, armed)
        if (built.ok) sfxAction('build', padId)
        result(built, `建好了${chainFirstName(armed)}`)
        persist()
        publish(true)
        return
      }
      if (padId && padId !== selected) sfxAction('select', padId)
      selected = padId
      publish(true)
    },
    command(command) {
      switch (command.type) {
        case 'build':
          if (selected && armed) {
            const built = sim.build(selected, armed)
            if (built.ok) sfxAction('build', selected)
            result(built, `建好了${chainFirstName(armed)}`)
          }
          break
        case 'upgrade':
          if (selected) {
            const to = sim.upgradeTarget(selected)
            const up = sim.upgrade(selected)
            if (up.ok) sfxAction('upgrade', selected)
            result(up, `升级成${to?.name ?? ''}`)
          }
          break
        case 'repair':
          if (selected) {
            const r = sim.repair(selected)
            if (r.ok) sfxAction('repair', selected)
            result(r, '修理完成')
          }
          break
        case 'retry':
          result(sim.retry(), '回到这次进攻之前，重新布防吧')
          break
        case 'dismissTutorial':
          tutorialDone = true
          break
        case 'rebuild':
          if (selected) {
            const r = sim.rebuild(selected)
            if (r.ok) sfxAction('build', selected)
            result(r, '重建完成')
          }
          break
        case 'sell':
          if (selected) {
            const r = sim.sell(selected)
            if (r.ok) sfxAction('demolish', selected)
            result(r, '已拆除，退回部分金币')
          }
          break
        case 'startAct':
          tutorialDone = true
          {
            const r = sim.startAct()
            if (r.ok) sfxAction('sail')
            result(r, `启航！${ACT_TITLES[sim.act]}开始`)
          }
          break
        case 'collectPack':
          result(sim.collectPack(command.id), '补给包入账')
          break
        case 'collectCrate':
          result(sim.collectCrate(command.id), '战利品入账')
          break
        case 'hurry':
          tutorialDone = true
          result(sim.hurry(), '迎战！海盗马上就来')
          break
        case 'restart':
          sim.restart()
          // 新的一局：换运行标识，云端上它压过旧局（最远进度 best 仍保留）。
          sync = newRunMeta()
          lastBody = ''
          hadLocal = true
          pendingRemote = null
          selected = null
          armed = null
          say('重新开始，第一幕')
          break
        case 'deselect':
          selected = null
          armed = null
          break
        case 'arm':
          if (
            command.chain !== null &&
            // 海障链的一级不在 `tiers` 里（1.18.3 R3），用 `chainFirst` 取，直接取 `tiers[0]` 会抛异常、选不中。
            (!isChainId(command.chain) || chainFirst(command.chain).unlockAct > sim.act)
          ) {
            say('这个时代还没有解锁该工事')
            break
          }
          armed = command.chain
          if (armed) selected = null
          break
        case 'test': {
          const a = command.action
          tutorialDone = true
          // 战报：用了会改变局面的测试台功能，记在这一局上（分析时剔除）；倍速与导出不算。
          if (a.kind !== 'speed' && a.kind !== 'exportReports' && a.kind !== 'clearReports')
            sim.recorder.testTool(a.kind)
          if (a.kind === 'exportReports') {
            const text = exportPayload(storedRuns)
            if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
              const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
              const link = document.createElement('a')
              link.href = url
              link.download = exportFileName()
              link.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            }
            say(`已导出 ${storedRuns.length} 局、${reportCount(storedRuns)} 份战报`)
          } else if (a.kind === 'clearReports') {
            if (reportStorage) clearRuns(reportStorage)
            storedRuns = []
            say('本地战报已清空')
          } else if (a.kind === 'jump') {
            sim.debugJump(a.act, a.climax ? ACTS[a.act].assaults : 0)
            say(`测试：跳到${ACT_NAMES[a.act]}${a.climax ? '幕末总攻' : '开头'}`)
          } else if (a.kind === 'assaultNow') {
            sim.debugAssaultNow()
            say('测试：海盗马上集结出击')
          } else if (a.kind === 'coins') {
            sim.state.coins += a.amount
          } else if (a.kind === 'invincible') {
            sim.debugInvincible = !sim.debugInvincible
            say(sim.debugInvincible ? '测试：防线不会失守' : '测试：恢复正常耐久')
          } else if (a.kind === 'speed') testSpeed = Math.max(1, Math.min(10, a.speed))
          break
        }
      }
      persist()
      publish(true)
    },
    flushSave() {
      persist()
      pushCloud(true)
    },
    configurePersistence(storage, saveSlotId) {
      persistence = { storage, key: defenseStorageKey(saveSlotId) }
      try {
        const raw = storage.getItem(persistence.key)
        if (raw) {
          const save: unknown = JSON.parse(raw)
          if (sim.restore(save)) {
            tutorialDone = !!(save as { tutorialDone?: boolean }).tutorialDone
            const saved = (save as { sync?: Partial<DefenseSyncMeta> }).sync
            // 没有元数据的旧存档当作"很久以前开始的一局"：云端有存档时以云端为准，没有就推上去。
            sync =
              saved &&
              typeof saved.runId === 'string' &&
              typeof saved.runStartedAt === 'string' &&
              typeof saved.updatedAt === 'string' &&
              typeof saved.seq === 'number'
                ? (saved as DefenseSyncMeta)
                : newRunMeta(new Date(0))
            hadLocal = true
            lastBody = JSON.stringify({ ...sim.save(), tutorialDone })
            lastRecord = { checkpoint: sim.save(), tutorialDone, sync }
            say('已恢复海防进度')
          } else say('海防存档不兼容，开始新的防守')
        }
      } catch {
        say('本机存档暂不可用，本局仍可游玩')
      }
      publish(true)
    },
    configureCloud(port, saveId) {
      cloud = port ? { port, saveId } : null
      cloudReady = false
      if (cloud) loadCloud()
    },
    getView,
    subscribe(listener) {
      listeners.add(listener)
      listener(getView())
      return () => listeners.delete(listener)
    },
    dispose() {
      getDefenseAudioSink()?.silence()
      persist()
      pushCloud(true)
      listeners.clear()
      renderer.dispose()
    },
  }
}

/** 世界根节点挂上控制器，Game 用 `getDefense(root)` 找到它。 */
export function attachDefense(root: THREE.Object3D, controller: DefenseController): void {
  root.userData[KEY] = controller
}
