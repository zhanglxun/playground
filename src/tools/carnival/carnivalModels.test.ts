import { describe, expect, it } from 'vitest'
import { Box3, Vector3, Light } from 'three'
import { CARNIVAL_MODELS, buildCarnivalModel } from './carnivalModels'

describe('carnival gallery candidate dimensions', () => {
  for (const model of CARNIVAL_MODELS) {
    it(`${model.key} fits its candidate footprint without real lights`, () => {
      const instance = buildCarnivalModel(model.key)
      const size = new Box3().setFromObject(instance.group).getSize(new Vector3())
      expect(size.y).toBeGreaterThan(0)
      if (model.footprint) {
        expect(size.x).toBeLessThanOrEqual(model.footprint[0] * 2)
        expect(size.z).toBeLessThanOrEqual(model.footprint[1] * 2)
      } else expect(size.x).toBeLessThanOrEqual(1.5)
      instance.group.traverse((object) => expect(object instanceof Light).toBe(false))
      instance.update?.(0, 0)
      instance.dispose()
    })
  }
})
