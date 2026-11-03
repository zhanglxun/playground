import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { FISH_SPECIES } from '../themes/coralArchipelago/fishing/fishingRules'
import type { FishingSnapshot } from '../themes/shared/boatFishing'
import { FishingPanelBody } from './FishingPanel'
import { GAMEPAD_KEYS } from './keyLabels'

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

describe('怪东西与宝物（规划 1.13.0 T6）', () => {
  it('titles an oddity catch differently and shows the bottle note', () => {
    const bottle = {
      collection: 'oddities' as const,
      note: '纸条上写着：椰冠岛边的浅水里，有一颗会发光的椰子。',
      speciesId: 'drift-bottle',
      name: '漂流瓶',
      rarity: 'uncommon' as const,
      sizeCm: 25,
      color: '#6fae95',
      look: {
        shape: 'bottle' as const,
        proportions: [1, 1, 1] as const,
        color: '#6fae95',
        accent: '#f3e6c4',
        pattern: 'none' as const,
      },
    }
    const html = render({ phase: 'result', outcome: 'caught', catch: bottle, elapsed: 9 })
    expect(html).toContain('捞上来一样怪东西！')
    expect(html).toContain('会发光的椰子')
  })

  it('shows a found-treasure card', () => {
    const html = render({
      phase: 'found',
      treasureId: 'golden-coconut',
      name: '金椰子',
      emoji: '🥥',
      text: '一颗金灿灿的椰子。',
    })
    expect(html).toContain('找到宝物了！')
    expect(html).toContain('金椰子')
    expect(html).toContain('怪东西')
  })
})

describe('手柄的按键提示（规划 1.13.0 T9）', () => {
  it('shows pad buttons instead of keyboard keys when the pad was used last', () => {
    const html = renderToStaticMarkup(
      <FishingPanelBody
        fishing={{
          phase: 'reeling',
          progress: 0.4,
          tension: 0.5,
          struggling: true,
          run: 1,
          countering: false,
          strike: 'normal',
        }}
        catchNote={null}
        keys={GAMEPAD_KEYS}
        onPress={noop}
        onRelease={noop}
        onCancel={noop}
        onSteer={noop}
      />,
    )
    expect(html).toContain('<kbd>A</kbd>')
    expect(html).toContain('<kbd>B</kbd>')
    expect(html).toContain('◀ 摇杆')
    expect(html).not.toContain('<kbd>F</kbd>')
  })
})
