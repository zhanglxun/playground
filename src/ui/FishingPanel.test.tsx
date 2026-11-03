import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { FISH_SPECIES } from '../themes/coralArchipelago/fishing/fishingRules'
import type { FishingSnapshot } from '../themes/shared/boatFishing'
import { FishingPanelBody } from './FishingPanel'

const noop = () => undefined
const render = (fishing: Exclude<FishingSnapshot, { phase: 'ready' }>) =>
  renderToStaticMarkup(
    <FishingPanelBody
      fishing={fishing}
      catchNote={null}
      onPress={noop}
      onRelease={noop}
      onCancel={noop}
      onSteer={noop}
    />,
  )
const manta = FISH_SPECIES.find((s) => s.id === 'manta-ray')!

describe('钓鱼面板的软失败（规划 1.13.0 T1）', () => {
  it('says "so close" and shows the escaped silhouette without its name after a late snap', () => {
    const html = render({
      phase: 'result',
      outcome: 'snapped',
      catch: null,
      escaped: { look: manta.look, rarity: 'rare', nearMiss: true },
    })
    expect(html).toContain('差一点！')
    expect(html).toContain('fishing-escaped rare')
    expect(html).toContain('is-silhouette')
    expect(html).toContain('fishing-action is-encouraged')
    expect(html).not.toContain(manta.name)
  })

  it('keeps the plain snap title for an early snap, still showing who got away', () => {
    const html = render({
      phase: 'result',
      outcome: 'snapped',
      catch: null,
      escaped: { look: manta.look, rarity: 'rare', nearMiss: false },
    })
    expect(html).toContain('线断了')
    expect(html).not.toContain('差一点！')
    expect(html).toContain('fishing-escaped')
    expect(html).not.toContain('is-encouraged')
  })

  it('shows no silhouette when the fish was never hooked', () => {
    const html = render({ phase: 'result', outcome: 'missed', catch: null })
    expect(html).toContain('慢了一步')
    expect(html).not.toContain('fishing-escaped')
  })
})

describe('鱼的性格提示（规划 1.13.0 T2）', () => {
  const reeling = (extra: Partial<Extract<FishingSnapshot, { phase: 'reeling' }>>) =>
    render({
      phase: 'reeling',
      progress: 0.4,
      tension: 0.5,
      struggling: true,
      run: -1,
      countering: false,
      strike: 'normal',
      ...extra,
    })

  it('hangs the behaviour badge on the run cue, and none for an ordinary fish', () => {
    expect(reeling({ behavior: 'darter' })).toContain('fishing-behavior darter')
    expect(reeling({ behavior: 'default' })).not.toContain('fishing-behavior')
  })

  it('tells the player to let go when the octopus grabs the reef', () => {
    const html = reeling({ behavior: 'clinger', clamped: true, run: 0, struggling: false })
    expect(html).toContain('扒住礁石')
    expect(html).toContain('fishing-run clamped')
  })
})
