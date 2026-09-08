import { CARNIVAL_MODELS, type CarnivalModel } from './carnivalModels'
import {
  addEntranceMarker,
  createEntranceMaterial,
} from '../../rendering/facilities/facilityModels/facilityEntranceMarker'
import { createFacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelCtx'

/** Preview uses the connected green state; actual road connectivity belongs to the game. */
export function buildCarnivalEntranceMarker(key: CarnivalModel['key']) {
  const model = CARNIVAL_MODELS.find((item) => item.key === key)!
  if (!model.footprint || key === 'parade-lane') return null
  const [width, height] = model.footprint
  const parts = createFacilityModelParts('Carnival entrance reference')
  const material = createEntranceMaterial()
  material.color.setHex(0x65c788)
  material.emissive.setHex(0x173e25)
  addEntranceMarker(
    parts,
    material,
    {
      footprint: { width, height },
      entranceOffset: { x: Math.floor(width / 2), y: height },
    },
    2,
  )
  return parts
}
