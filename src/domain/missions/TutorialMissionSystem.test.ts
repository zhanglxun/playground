import { describe, expect, it, vi } from 'vitest'

import type { FacilityInstance } from '../facilities/Facility'
import { TutorialMissionSystem } from './TutorialMissionSystem'

const carousel = (connected: boolean): FacilityInstance => ({
  id: 'carousel-1',
  definitionId: 'carousel',
  gridPosition: { x: 1, y: 1 },
  rotation: 0,
  status: connected ? 'idle' : 'closed',
  level: 1,
  durability: 100,
  queueVisitorIds: [],
  ridingVisitorIds: [],
  totalRevenue: 0,
  ...(connected ? { entranceNodeId: 'road:2:5' } : {}),
})

describe('TutorialMissionSystem', () => {
  it('completes missions sequentially and grants each reward only once', () => {
    const reward = vi.fn()
    const missions = new TutorialMissionSystem(reward)
    missions.updateFacilities([carousel(true)])
    missions.recordCarouselRides(5)
    expect(reward).not.toHaveBeenCalled()
    missions.recordCameraMoved()
    missions.recordCameraZoomed()
    missions.recordCameraReset()
    expect(reward).toHaveBeenCalledTimes(3)
    expect(missions.getSnapshot()).toMatchObject({
      currentMission: null,
      completedMissionIds: ['tutorial-1', 'tutorial-2', 'tutorial-3'],
      happyStars: 1,
      unlockedFacilityIds: ['carousel', 'bench', 'ice-cream-shop', 'toilet', 'trash-bin'],
    })
    missions.recordCameraReset()
    missions.recordCarouselRides(2)
    expect(reward).toHaveBeenCalledTimes(3)
  })

  it('reports objective progress and keeps the bench locked initially', () => {
    const missions = new TutorialMissionSystem(() => undefined)
    missions.recordCameraMoved()
    expect(missions.getSnapshot().currentMission).toMatchObject({
      id: 'tutorial-1',
      objectives: [{ completed: true }, { completed: false }, { completed: false }],
    })
    expect(missions.isFacilityUnlocked('bench')).toBe(false)
  })

  it('restores completed tutorial progress without replaying rewards', () => {
    const first = new TutorialMissionSystem(() => undefined)
    first.recordCameraMoved()
    first.recordCameraZoomed()
    first.recordCameraReset()
    const reward = vi.fn()
    const restored = new TutorialMissionSystem(reward)
    restored.restore(first.getSnapshot())
    expect(restored.getSnapshot().currentMission?.id).toBe('tutorial-2')
    expect(restored.getSnapshot().completedMissionIds).toEqual(['tutorial-1'])
    expect(reward).not.toHaveBeenCalled()
  })
})
