import * as THREE from 'three'

import type { FacilityDefinition } from '../../../domain/facilities/Facility'
import type { FacilityModelParts } from './facilityModelTypes'

/**
 * Creates the entrance material a facility's marker is tinted with. Kept
 * separate from the marker itself because the game re-tints it every frame
 * to signal whether the entrance is still connected to a road (green) or
 * orphaned (red), while the model gallery just leaves it at the default.
 */
export function createEntranceMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0xf05a52,
    emissive: 0x6e1717,
    emissiveIntensity: 0.35,
  })
}

/**
 * The flagged pole standing on the facility's entrance tile — the road cell
 * just outside its footprint that visitors queue from.
 *
 * Extracted from `PlacedFacilityRenderer` so the model gallery can draw the
 * same marker beside every facility and reviewers can catch a flag that
 * clips into or hides the model it belongs to. Appends into the model's own
 * `parts` record so it shares one dispose path with everything else.
 * See docs/planning/milestones/L2-设施模型注册表化-实施计划.md §3.
 *
 * @param cellSize world units per grid cell (`MapGrid.cellSize`, 2 in every theme).
 */
export function addEntranceMarker(
  parts: FacilityModelParts,
  entranceMaterial: THREE.MeshStandardMaterial,
  definition: Pick<FacilityDefinition, 'footprint' | 'entranceOffset'>,
  cellSize: number,
): void {
  const cell = cellSize
  const entranceGroup = new THREE.Group()
  entranceGroup.name = 'Facility Entrance'
  entranceGroup.position.set(
    (definition.entranceOffset.x + 0.5 - definition.footprint.width / 2) * cell,
    0,
    (definition.entranceOffset.y + 0.5 - definition.footprint.height / 2) * cell,
  )
  parts.materials.push(entranceMaterial)

  const discGeometry = new THREE.CylinderGeometry(cell * 0.4, cell * 0.4, 0.14, 20)
  parts.geometries.push(discGeometry)
  const disc = new THREE.Mesh(discGeometry, entranceMaterial)
  disc.position.y = 0.16
  disc.receiveShadow = true
  entranceGroup.add(disc)

  const poleHeight = cell * 1.1
  const poleGeometry = new THREE.CylinderGeometry(cell * 0.02, cell * 0.03, poleHeight, 6)
  parts.geometries.push(poleGeometry)
  const pole = new THREE.Mesh(poleGeometry, entranceMaterial)
  pole.position.y = poleHeight / 2
  pole.castShadow = true
  entranceGroup.add(pole)

  const flagWidth = cell * 0.36
  const flagGeometry = new THREE.BoxGeometry(flagWidth, cell * 0.22, 0.02)
  parts.geometries.push(flagGeometry)
  const flag = new THREE.Mesh(flagGeometry, entranceMaterial)
  flag.position.set(flagWidth / 2, poleHeight * 0.82, 0)
  flag.castShadow = true
  entranceGroup.add(flag)

  parts.group.add(entranceGroup)
}
