import { describe, expect, it } from 'vitest'

import {
  BALLOON_ENVELOPE_GORE_COUNT,
  BALLOON_PALETTES,
  balloonEnvelopeColor,
  balloonPaletteIndexForSeed,
  pickBalloonPalette,
} from './balloonPalettes'

describe('BALLOON_PALETTES', () => {
  it('offers the agreed spread of Cappadocia-style schemes, rainbow included', () => {
    expect(BALLOON_PALETTES.length).toBeGreaterThanOrEqual(6)
    expect(BALLOON_PALETTES.length).toBeLessThanOrEqual(8)
    expect(new Set(BALLOON_PALETTES.map((palette) => palette.id)).size).toBe(
      BALLOON_PALETTES.length,
    )
    expect(BALLOON_PALETTES.some((palette) => palette.patternKind === 'rainbow-gradient')).toBe(
      true,
    )
    for (const palette of BALLOON_PALETTES) expect(palette.colors.length).toBeGreaterThan(0)
  })
})

describe('pickBalloonPalette', () => {
  it('is deterministic, so a balloon keeps its colours across a save reload', () => {
    expect(pickBalloonPalette('balloon-7').id).toBe(pickBalloonPalette('balloon-7').id)
    expect(balloonPaletteIndexForSeed('')).toBeGreaterThanOrEqual(0)
  })

  it('spreads different facility ids across several schemes', () => {
    const picked = new Set<string>()
    for (let index = 0; index < 40; index += 1)
      picked.add(pickBalloonPalette(`balloon-${index}`).id)
    expect(picked.size).toBeGreaterThan(3)
  })

  it('always returns an index inside the palette list', () => {
    for (let index = 0; index < 200; index += 1) {
      const resolved = balloonPaletteIndexForSeed(`f-${index}`)
      expect(resolved).toBeGreaterThanOrEqual(0)
      expect(resolved).toBeLessThan(BALLOON_PALETTES.length)
    }
  })
})

describe('balloonEnvelopeColor', () => {
  it('varies by gore for the gore patterns and by height for the band patterns', () => {
    const gores = BALLOON_PALETTES.find((palette) => palette.patternKind === 'vertical-gores-duo')!
    expect(balloonEnvelopeColor(gores, 0.5, 0).getHex()).not.toBe(
      balloonEnvelopeColor(gores, 0.5, 1).getHex(),
    )
    expect(balloonEnvelopeColor(gores, 0.1, 0).getHex()).toBe(
      balloonEnvelopeColor(gores, 0.9, 0).getHex(),
    )

    const bands = BALLOON_PALETTES.find((palette) => palette.patternKind === 'horizontal-bands')!
    expect(balloonEnvelopeColor(bands, 0.05, 0).getHex()).not.toBe(
      balloonEnvelopeColor(bands, 0.95, 0).getHex(),
    )
    expect(balloonEnvelopeColor(bands, 0.5, 0).getHex()).toBe(
      balloonEnvelopeColor(bands, 0.5, 3).getHex(),
    )
  })

  it('blends the rainbow smoothly instead of stepping between stops', () => {
    const rainbow = BALLOON_PALETTES.find((palette) => palette.patternKind === 'rainbow-gradient')!
    const shades = new Set<number>()
    for (let height = 0; height <= 1.0001; height += 0.02) {
      shades.add(balloonEnvelopeColor(rainbow, height, 0).getHex())
    }
    expect(shades.size).toBeGreaterThan(rainbow.colors.length)
  })

  it('clamps out-of-range inputs rather than producing an undefined colour', () => {
    for (const palette of BALLOON_PALETTES) {
      for (const height of [-1, 0, 1, 2]) {
        for (const gore of [-3, 0, BALLOON_ENVELOPE_GORE_COUNT, 99]) {
          const color = balloonEnvelopeColor(palette, height, gore)
          expect(Number.isFinite(color.r + color.g + color.b)).toBe(true)
        }
      }
    }
  })
})
