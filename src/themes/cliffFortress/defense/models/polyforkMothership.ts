import * as THREE from 'three'
import { box } from './legacy'
import { merge } from './towers'
import { beam, skullFlag } from './shipGeometry'
import { bakedGeometry } from './polyfork/geometry'
import source from './polyfork/galleon.json'
import type { CrewSlot, MothershipModel, Point } from './contract'

/** Split only complete canvas-coloured triangles, preserving positions, normals and colors. */
function splitMast(mesh: Parameters<typeof bakedGeometry>[0]) {
  const g = bakedGeometry(mesh, source)
  const canvas = new THREE.Color(0xf0e6ce)
  const groups: Record<'rig' | 'sails', Record<'position' | 'normal' | 'color', number[]>> = {
    rig: { position: [], normal: [], color: [] },
    sails: { position: [], normal: [], color: [] },
  }
  const colors = g.getAttribute('color')
  for (let i = 0; i < colors.count; i += 3) {
    const match = (v: number) => Math.abs(colors.getX(v) - canvas.r) < 1e-6 && Math.abs(colors.getY(v) - canvas.g) < 1e-6 && Math.abs(colors.getZ(v) - canvas.b) < 1e-6
    const isCanvas = match(i)
    if (match(i + 1) !== isCanvas || match(i + 2) !== isCanvas) throw new Error('Mixed sail palette in mast triangle')
    const dst = groups[isCanvas ? 'sails' : 'rig']
    for (const name of ['position', 'normal', 'color'] as const) {
      const attr = g.getAttribute(name)
      for (let vertex = i; vertex < i + 3; vertex++) dst[name].push(attr.getX(vertex), attr.getY(vertex), attr.getZ(vertex))
    }
  }
  g.dispose()
  const build = (key: 'rig' | 'sails') => {
    const geometry = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color'] as const)
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(groups[key][name], 3))
    return geometry
  }
  return { rig: build('rig'), sails: build('sails') }
}

/** Pirate Galleon by Polyfork, CC BY 4.0; see the asset reuse guide for modifications. */
export function createPolyforkMothership(): MothershipModel {
  const meshes = source.meshes
  const hullParts = [
    bakedGeometry(meshes.hull, source),
    bakedGeometry(meshes['wheel-mesh'], source),
    // A plain vertical rudder replaces the source's submerged stepped hinge caps.
    box(0.9, 1.5, 0.18, -16.5, -0.4, 0, 0x71543b),
    bakedGeometry(meshes['lantern-port-mesh'], source),
    bakedGeometry(meshes['lantern-stbd-mesh'], source),
  ]
  // Short outboard arms avoid blocking the quarterdeck crew or the carried boats.
  for (const side of [-1, 1]) {
    hullParts.push(beam([-10.5, 4.1, side * 2.95], [-10.5, 4.6, side * 3.35], 0.13, 0x805a37))
    // A second, upper tier of gun-port shutters, proud of the curved shell.
    for (const x of [-5, -2, 1])
      hullParts.push(box(0.65, 0.3, 0.1, x, 2.95, side * (x === 1 ? 3.5 : 3.85), 0x3e4348))
  }
  const crewSlots: CrewSlot[] = []
  for (const x of [-4.05, -0.55])
    for (const side of [-1, 1])
      crewSlots.push({
        at: [x, 2.48, side * 3.0],
        facing: (side * Math.PI) / 2,
        pose: crewSlots.length % 3,
      })
  for (const x of [-15.5, -11.55])
    for (const side of [-1, 1])
      crewSlots.push({
        at: [x, 5.13, side * 1.8],
        facing: (side * Math.PI) / 2,
        pose: crewSlots.length % 3,
      })
  for (const [x, z] of [
    [4.2, 2.1],
    [9, 1.2],
  ] as const)
    for (const side of [-1, 1]) crewSlots.push({ at: [x, 3.03, side * z], facing: 0, pose: 0 })
  const deckSlots: Point[] = []
  // Spread twelve carried boats over three real decks rather than crowding the waist.
  for (const x of [-13.6, -9.5, -5.8, -2.3, 1.2, 6.3])
    for (const z of [-1.8, 1.8])
      deckSlots.push([x, (x < -7 ? 5.05 : x > 3.5 ? 2.95 : 2.4) + 0.06, z])
  const hull = merge(hullParts)
  hull.userData.asset = {
    credit: source.credit,
    license: source.license,
    sourceUrl: source.sourceUrl,
    sha256: source.sha256,
  }
  const mastParts = [meshes['mast-fore-mesh'], meshes['mast-main-mesh'], meshes['mast-mizzen-mesh']].map(splitMast)
  return {
    hull,
    rig: merge(mastParts.map(part => part.rig)),
    sails: merge(mastParts.map(part => part.sails)),
    flag: skullFlag(2.3),
    flagPivot: [-3.85724, 14.45, 0],
    addons: [null, null, null],
    crewSlots,
    deckSlots,
    davits: [-1, 1].map((side) => ({
      pivot: [-10.5, 4.6, side * 3.35],
      drop: [-10.5, 0, side * 3.8],
    })),
    bossDeck: [-11, 5.13, 0],
    broadside: [-1, 1].flatMap((side) =>
      [-6, -3, 0, 3, 6].map((x) => [x, 1.4, side * 3.8] as Point),
    ),
    length: 36,
    width: 8,
    deckY: 2.4,
  }
}
