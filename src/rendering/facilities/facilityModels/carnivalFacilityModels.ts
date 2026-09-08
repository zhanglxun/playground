import * as THREE from 'three'
import { CARNIVAL_FACILITY_DEFINITIONS } from '../../../data/carnivalFacilities'
import { buildCarnivalAsset, type CarnivalModel } from '../carnival/carnivalModels'
import { createFacilityModelParts } from './facilityModelCtx'
import type { FacilityModelBuilder, FacilityModelBuildInput } from './facilityModelTypes'

export const CARNIVAL_FACILITY_MODELS: Record<string, FacilityModelBuilder> = Object.fromEntries(
  Object.values(CARNIVAL_FACILITY_DEFINITIONS).map(({ modelKey }) => [
    modelKey,
    (input: FacilityModelBuildInput) => {
      const { definition, worldWidth, worldDepth } = input
      const cellX = worldWidth / definition.footprint.width
      const cellZ = worldDepth / definition.footprint.height
      const asset = buildCarnivalAsset(modelKey.slice('carnival-'.length) as CarnivalModel['key'], {
        worldWidth,
        worldDepth,
        entranceLocal: {
          x: (definition.entranceOffset.x + 0.5) * cellX - worldWidth / 2,
          z: (definition.entranceOffset.y + 0.5) * cellZ - worldDepth / 2,
        },
      })
      const parts = createFacilityModelParts(definition.name)
      parts.group.add(asset.group)
      parts.geometries.push(...asset.geometries)
      parts.materials.push(
        ...asset.materials,
        ...asset.extraMaterials.filter(
          (m): m is THREE.MeshStandardMaterial => m instanceof THREE.MeshStandardMaterial,
        ),
      )
      parts.textures = asset.textures
      parts.instancedMeshes = asset.batches
      parts.animatedRoot = asset.group
      parts.followTarget = asset.group
      parts.animation = { kind: 'carnival', motions: asset.motions }
      parts.emissiveAccents = []
      if (asset.bulbMaterial)
        parts.emissiveAccents.push({
          material: asset.bulbMaterial,
          color: 0xffdf8c,
          day: 0.25,
          night: 2.05,
        })
      if (asset.trimMaterial)
        parts.emissiveAccents.push({
          material: asset.trimMaterial,
          color: 0xffcc5c,
          day: 0,
          night: 0.18,
        })
      return parts
    },
  ]),
)
