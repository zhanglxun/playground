import { describe, expect, it } from 'vitest'

import { getThemeMusicSource, getThemeMusicTitle } from './themeAudioCatalog'

describe('theme audio catalog', () => {
  it('publishes the arranged Sydney candidate', () => {
    expect(getThemeMusicSource('sydney')).toBe('/audio/themes/sydney/day.mp3')
    expect(getThemeMusicTitle('sydney')).toContain('海风启航')
  })

  it('publishes a distinct arranged track for every playable theme', () => {
    for (const themeId of [
      'guangzhou',
      'paris',
      'egypt',
      'new-zealand',
      'atoll-lagoon',
      'coral-cove',
      'coral-archipelago',
      'glacier-aurora',
      'jade-peak',
      'red-rock-canyon',
    ]) {
      expect(getThemeMusicSource(themeId)).toBe(`/audio/themes/${themeId}/day.mp3`)
      expect(getThemeMusicTitle(themeId)).toBeTruthy()
    }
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
