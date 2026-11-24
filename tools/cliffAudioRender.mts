// 离线渲染崖岛海防复审台的每一条声音：走真实的 createDefenseSfx 总线，宿主照搬 AudioManager 的
// 合成通道（总音量 ×1.6 → 可选逐声压缩器 → 共享限幅器 → 软削波）。用于客观测量（电平、时长、频谱、
// 削波），不能代替人耳听评。
//
// 依赖不进项目：在任意临时目录 `npm i node-web-audio-api@1.0.4 tsx@4.19.2`，然后在该目录里运行
//   ./node_modules/.bin/tsx <仓库>/tools/cliffAudioRender.mts <输出目录> [音效音量=0.5] [只渲染某个 id]
//   python3 -I <仓库>/tools/cliffAudioAnalyze.py <输出目录>
import { createRequire } from 'node:module'
// node-web-audio-api 不是项目依赖：从当前工作目录（装了它的临时目录）解析。
const { OfflineAudioContext } = createRequire(`${process.cwd()}/`)('node-web-audio-api')
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const P = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const { createDefenseSfx } = await import(`${P}/src/themes/cliffFortress/defense/audio/defenseSfx.ts`)
const { loadSample } = await import(`${P}/src/themes/cliffFortress/defense/audio/defenseSounds.ts`)
const { ALL_SAMPLES } = await import(`${P}/src/themes/cliffFortress/defense/audio/defenseVoices.ts`)
const { softClipCurve } = await import(`${P}/src/audio/AudioManager.ts`)
const { reviewSections, reviewFrame, stepItem } = await import(`${P}/src/tools/cliffAudioReviewItems.ts`)

globalThis.fetch = (async (src: string) => {
  const buf = readFileSync(join(P, 'public', src))
  return { ok: true, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }
}) as unknown as typeof fetch

const out = process.argv[2] ?? 'out'
const vol = Number(process.argv[3] ?? 0.5)
const only = process.argv[4]
mkdirSync(out, { recursive: true })
const SR = 48000

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 离线工具，条目结构来自 cliffAudioReviewItems
async function renderItem(item: any) {
  const seconds = item.seconds + 0.5
  const ctx = new OfflineAudioContext(2, Math.ceil(SR * seconds), SR)
  // 素材先解码进这个上下文
  for (const s of ALL_SAMPLES) loadSample(ctx, s)
  for (let i = 0; i < 500 && ALL_SAMPLES.some((s: string) => !loadSample(ctx, s)); i++) await new Promise((r) => setTimeout(r, 10))
  const missing = ALL_SAMPLES.filter((s: string) => !loadSample(ctx, s)); if (missing.length) console.log("MISSING", item.id, missing)
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -2; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.12
  const shaper = ctx.createWaveShaper(); shaper.curve = softClipCurve(); shaper.oversample = '2x'
  limiter.connect(shaper).connect(ctx.destination)
  let voices = 0
  const host = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 同上
    playSynth(effect: any, gain = 1, options: { compress?: boolean } = {}) {
      const master = ctx.createGain()
      master.gain.value = Math.max(0, vol * gain) * 1.6
      if (options.compress === false) master.connect(limiter)
      else { const c = ctx.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 6; master.connect(c).connect(limiter) }
      effect(ctx, master)
      voices++
      return true
    },
    playEffect() { return false },
    effectsLevel: () => vol,
  }
  const bus = createDefenseSfx(host)
  const frame = reviewFrame(item)
  const step = 1 / 30
  let prev = -1
  for (let t = 0; t < item.seconds; t += step) {
    const tt = t
    ctx.suspend(tt).then(() => { stepItem(bus, item, frame, prev, tt); prev = tt; ctx.resume() })
  }
  const buf = await ctx.startRendering()
  bus.dispose()
  writeWav(join(out, `${item.id}.wav`), [buf.getChannelData(0), buf.getChannelData(1)])
  return voices
}
function writeWav(path: string, ch: Float32Array[]) {
  const n = ch[0]!.length, b = Buffer.alloc(44 + n * 8)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 8, 28)
  b.writeUInt16LE(8, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(n * 8, 40)
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeFloatLE(ch[c]![i]!, 44 + i * 8 + c * 4)
  writeFileSync(path, b)
}
// node-web-audio-api 在同一进程里连续开很多个 OfflineAudioContext 时偶发内部 panic：
// 不指定 id 时，每条在独立子进程里渲染。
if (only) {
  for (const section of reviewSections()) for (const item of section.items) if (item.id === only) console.log(item.id, await renderItem(item))
} else {
  const { execFileSync } = await import('node:child_process')
  const script = new URL(import.meta.url).pathname
  for (const section of reviewSections())
    for (const item of section.items)
      process.stdout.write(execFileSync(process.execPath, [...process.execArgv, script, out, String(vol), item.id], { encoding: 'utf8' }))
}
process.exit(0)
