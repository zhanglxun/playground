import { describe, expect, it } from 'vitest'

import {
  getParkMusic,
  getThemeMusicSource,
  getThemeMusicTitle,
  STORY_SOUNDS,
  THEME_AUDIO_SCENES,
} from './themeAudioCatalog'

describe('theme audio catalog', () => {
  it('publishes the arranged Sydney candidate', () => {
    expect(getThemeMusicSource('sydney')).toBe('/audio/themes/sydney/day.mp3')
    expect(getThemeMusicTitle('sydney')).toContain('海风启航')
  })

  it('每个可玩主题都有自己的曲子，文件在、大小在预算内，没有谁借谁的', async () => {
    const { statSync } = await import('node:fs')
    const { THEME_CATALOG } = await import('../themes/themeCatalog')
    const ids = THEME_CATALOG.filter((entry) => entry.availability === 'playable').map((e) => e.id)
    const sources = ids.map((id) => getThemeMusicSource(id))
    expect(new Set(sources).size).toBe(ids.length)
    ids.forEach((id, index) => {
      expect(sources[index], id).toContain(`/audio/themes/${id}/`)
      expect(getThemeMusicTitle(id), id).not.toContain('暂借')
      const { size } = statSync(`public${sources[index]}`)
      expect(size, id).toBeGreaterThan(1_000_000)
      expect(size, id).toBeLessThan(2_200_000)
    })
  })

  it('does not invent a fallback track for unknown themes', () => {
    expect(getThemeMusicSource('unknown')).toBeNull()
    expect(getThemeMusicTitle('unknown')).toBeNull()
  })
})

it('uses parade music for motion and performances, restores the selected theme after stopping', async () => {
  const { getParkMusic, PARADE_MUSIC } = await import('./themeAudioCatalog')
  for (const status of ['running', 'performing']) {
    expect(getParkMusic('paris', status)).toEqual(PARADE_MUSIC)
  }
  for (const status of ['idle', 'cooldown']) {
    expect(getParkMusic('paris', status).source).toBe('/audio/themes/paris/day.mp3')
    expect(getParkMusic('sydney', status).source).toBe('/audio/themes/sydney/day.mp3')
    expect(getParkMusic('jade-peak', status)).toEqual({
      source: '/audio/themes/jade-peak/day.mp3',
      title: '翡翠孤峰 · 山岚碧潮',
    })
  }
})

it('gives the coral archipelago its own score instead of borrowing the cove one', async () => {
  const { existsSync, statSync } = await import('node:fs')
  expect(getThemeMusicSource('coral-archipelago')).toBe('/audio/themes/coral-archipelago/day.mp3')
  expect(getThemeMusicSource('coral-archipelago')).not.toBe(getThemeMusicSource('coral-cove'))
  expect(getThemeMusicTitle('coral-archipelago')).toBe('珊瑚群岛 · 扬帆潮声')
  // The runtime file must really ship, and stay in the 1–2 MB budget of the other theme tracks.
  const file = 'public/audio/themes/coral-archipelago/day.mp3'
  expect(existsSync(file)).toBe(true)
  expect(statSync(file).size).toBeGreaterThan(1_000_000)
  expect(statSync(file).size).toBeLessThan(2_200_000)
})

describe('鲸屿的六个版本', () => {
  const variants = THEME_AUDIO_SCENES['whale-isle']!.music.variants!

  it('文件都在，长度一致（同码率 = 同大小），否则换版本时会错拍', async () => {
    const { statSync } = await import('node:fs')
    const sizes = Object.values(variants).map(({ src }) => statSync(`public${src}`).size)
    expect(sizes).toHaveLength(6)
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(2_000)
    for (const { src } of Object.values(STORY_SOUNDS)) {
      expect(statSync(`public${src}`).size, src).toBeGreaterThan(1_000)
    }
  })

  it('按剧情给的名字取版本，同属一组；没有或不认识时回到沉睡版，巡游照旧盖过它', () => {
    expect(getParkMusic('whale-isle', 'idle', 'star')).toEqual({
      source: variants.star!.src,
      title: variants.star!.title,
      group: 'whale-isle',
    })
    for (const name of [null, 'nope']) {
      expect(getParkMusic('whale-isle', 'idle', name).source).toBe(variants.sleep!.src)
    }
    expect(getParkMusic('whale-isle', 'running', 'star').source).toContain('/parade/')
    expect(getParkMusic('sydney', 'idle').group).toBeUndefined()
  })
})
