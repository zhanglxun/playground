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
