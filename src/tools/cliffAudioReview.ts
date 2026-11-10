import { AudioManager } from '../audio/AudioManager'
import { createDefenseSfx, type DefenseSfx } from '../themes/cliffFortress/defense/audio/defenseSfx'
import { loadSample } from '../themes/cliffFortress/defense/audio/defenseSounds'
import { ALL_SAMPLES } from '../themes/cliffFortress/defense/audio/defenseVoices'
import { reviewFrame, reviewSections, stepItem, type ReviewItem } from './cliffAudioReviewItems'
import metrics from './cliffAudioReviewMetrics.json'

/**
 * 崖岛海防战斗音效复审台。
 *
 * 发声路径与游戏完全相同：真实的 AudioManager（偏好存在内存里，不改动游戏里保存的音量）→
 * 真实的 createDefenseSfx 总线 → defenseVoices.ts 的设计表。听者固定在原点、正对屏幕，
 * 所以这里听到的是"近距离、居中、无其他声音"的版本；游戏里还要叠加距离衰减与变闷、左右声像、
 * 同类 80 ms 节流、16 声并发上限、以及海浪等环境声。
 */

type Metric = { peak: number; rms: number; dur: number; centroid: number }
const METRICS = metrics as Record<string, Metric>
type Review = { status: '' | '通过' | '不通过'; score: string; note: string }
const STORAGE = 'cliff-audio-review-v2'

const memory = new Map<string, string>()
const memoryStorage: Storage = {
  get length() {
    return memory.size
  },
  clear: () => memory.clear(),
  getItem: (k) => memory.get(k) ?? null,
  key: (i) => [...memory.keys()][i] ?? null,
  removeItem: (k) => void memory.delete(k),
  setItem: (k, v) => void memory.set(k, v),
}
const manager = new AudioManager({ storage: memoryStorage })
manager.setPreferences({ musicEnabled: false, effectsEnabled: true })

const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel)!
const volume = $<HTMLInputElement>('#volume')
const statusLine = $<HTMLElement>('#audio-status')
const coreOnly = $<HTMLInputElement>('#core-only')
const retestOnly = $<HTMLInputElement>('#retest-only')

let ready: Promise<void> | null = null
/** 首次点击：激活音频并把录音素材解码进 AudioManager 的上下文，避免第一次试听漏掉录音层。 */
function ensureReady(): Promise<void> {
  ready ??= (async () => {
    await manager.activate()
    let ctx: BaseAudioContext | null = null
    manager.playSynth((c) => {
      ctx = c
      for (const s of ALL_SAMPLES) loadSample(c, s)
    }, 0, { compress: false })
    for (let i = 0; i < 100; i++) {
      if (ctx && ALL_SAMPLES.every((s) => loadSample(ctx!, s))) return
      await new Promise((r) => setTimeout(r, 50))
    }
    statusLine.textContent = '部分录音素材未能加载，录音层会缺失（检查网络面板）'
  })()
  return ready
}

let current: { bus: DefenseSfx; raf: number } | null = null
function stop(): void {
  if (!current) return
  cancelAnimationFrame(current.raf)
  current.bus.dispose()
  current = null
}
async function play(item: ReviewItem, button: HTMLButtonElement): Promise<void> {
  stop()
  try {
    await ensureReady()
    manager.setPreferences({ effectsVolume: Number(volume.value) })
    const bus = createDefenseSfx(manager)
    const frame = reviewFrame(item)
    const t0 = performance.now()
    let prev = -1
    statusLine.textContent = `正在播放：${item.title}`
    document.querySelectorAll('.playing').forEach((b) => b.classList.remove('playing'))
    button.classList.add('playing')
    const tick = () => {
      const t = (performance.now() - t0) / 1000
      stepItem(bus, item, frame, prev, t)
      prev = t
      if (t < item.seconds + 0.3) current!.raf = requestAnimationFrame(tick)
      else {
        button.classList.remove('playing')
        statusLine.textContent = `播放完毕：${item.title}`
        stop()
      }
    }
    current = { bus, raf: requestAnimationFrame(tick) }
  } catch (error) {
    statusLine.textContent = `音频启动失败：${String(error)}`
  }
}

let reviews: Record<string, Review> = {}
try {
  reviews = JSON.parse(localStorage.getItem(STORAGE) || '{}') as Record<string, Review>
} catch {
  /* 本地数据损坏或不可用：从空开始 */
}
const sections = reviewSections()
const all = sections.flatMap((s) => s.items)
function save(): void {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(reviews))
  } catch {
    /* 隐私模式等：只在本页有效，导出仍可用 */
  }
  const done = all.filter((i) => reviews[i.id]?.status || reviews[i.id]?.score).length
  const pass = all.filter((i) => reviews[i.id]?.status === '通过').length
  $('#count').textContent = `已评 ${done} / ${all.length} · 通过 ${pass}`
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}
function describeMetric(id: string): string {
  const m = METRICS[id]
  if (!m) return '无离线测量（文件素材经 HTMLAudio 播放，离线渲染不覆盖）'
  return `离线测量（默认音量、正中；4 个随机变体之间峰值约差 ±2 dB）：峰值 ${m.peak.toFixed(1)} dBFS · RMS ${m.rms.toFixed(1)} dBFS · 有声时长 ${m.dur.toFixed(2)} s · 频谱重心 ${m.centroid} Hz`
}

const list = $<HTMLDivElement>('#list')
function render(): void {
  list.textContent = ''
  for (const section of sections) {
    const items = section.items.filter(
      (i) =>
        (!coreOnly.checked || i.core) &&
        // 待复听：上一轮不通过或没评的（改过的条目要重新听）
        (!retestOnly.checked || reviews[i.id]?.status !== '通过'),
    )
    if (!items.length) continue
    list.append(el('h2', '', section.title))
    for (const item of items) {
      const row = el('article', 'item')
      const info = el('div', 'info')
      info.append(el('h3', '', item.title))
      const ideal = el('p', 'ideal')
      ideal.append(el('b', '', '理想：'), item.ideal)
      const method = el('p', 'method')
      method.append(el('b', '', '做法：'), item.method)
      const ai = el('p', 'ai')
      ai.append(el('span', 'badge', 'Claude 听评：未听（无法听音）'), ` ${describeMetric(item.id)}`)
      info.append(ideal, method, ai)

      const controls = el('div', 'controls')
      const button = el('button', 'play', '▶ 试听')
      button.onclick = () => void play(item, button)
      const r = (reviews[item.id] ??= { status: '', score: '', note: '' })
      const score = el('select')
      for (const v of ['', '1', '2', '3', '4', '5']) {
        const o = el('option', '', v ? `${v} 分` : '我的评分')
        o.value = v
        score.append(o)
      }
      score.value = r.score
      const verdict = el('select')
      for (const [v, label] of [['', '待定'], ['通过', '通过 ✓'], ['不通过', '不通过 ✗']] as const) {
        const o = el('option', '', label)
        o.value = v
        verdict.append(o)
      }
      verdict.value = r.status
      const note = el('textarea')
      note.rows = 2
      note.placeholder = '听感 / 修改意见'
      note.value = r.note
      const update = () => {
        reviews[item.id] = { status: verdict.value as Review['status'], score: score.value, note: note.value }
        row.dataset.status = verdict.value
        save()
      }
      row.dataset.status = r.status
      score.onchange = update
      verdict.onchange = update
      note.oninput = update
      controls.append(button, score, verdict)
      row.append(info, controls, note)
      list.append(row)
    }
  }
  save()
}
coreOnly.onchange = render
retestOnly.onchange = render
render()

$<HTMLButtonElement>('#stop').onclick = stop
$<HTMLButtonElement>('#export').onclick = () => {
  const data = all.map((i) => ({ id: i.id, title: i.title, method: i.method, ...(reviews[i.id] ?? { status: '', score: '', note: '' }) }))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.download = `崖岛要塞音效评审-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(a.href)
}
$<HTMLInputElement>('#import').onchange = async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const rows = JSON.parse(await file.text()) as ({ id: string } & Review)[]
    for (const row of rows) reviews[row.id] = { status: row.status, score: row.score, note: row.note }
    render()
  } catch {
    statusLine.textContent = '导入失败：不是本页导出的 JSON'
  }
}
$<HTMLButtonElement>('#reset').onclick = () => {
  if (!window.confirm('清空本浏览器保存的全部评分和备注？')) return
  reviews = {}
  render()
}
