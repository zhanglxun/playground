import * as THREE from 'three'
import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { glacierRadiusAt } from './glacierAuroraTerrain'
import { createIceArch, createIceCamp } from './glacierLandmarkModels'
import { createGlacierSkySample } from './glacierSkySample'
import { createGlacierMarineLife, icebreakerCourseDistance } from './glacierMarineLife'

const iceMaterial = () =>
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.02,
    flatShading: true,
  })
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 31.7) * 43758.5453
  return x - Math.floor(x)
}

/** Thick solid shelf: level snow cap, uneven vertical flutes, submerged blue foot.
 * Rings share their angular ordering, so the walls cannot fold over themselves.
 */
function iceBody(
  radiusAt: (angle: number) => number,
  top: number,
  segments: number,
  seed: number,
  broken = false,
) {
  const positions: number[] = []
  const colors: number[] = []
  const snow = new THREE.Color(0xe8f2f4)
  const whiteIce = new THREE.Color(0xc5e9f0)
  const blue = new THREE.Color(0x539ec5)
  const foot = new THREE.Color(0x2586b2)
  const vertex = (p: THREE.Vector3, color: THREE.Color) => {
    positions.push(p.x, p.y, p.z)
    colors.push(color.r, color.g, color.b)
  }
  const capHeight = (x: number, z: number) =>
    top + (broken ? Math.sin(x * 0.18 + seed) * 0.95 + Math.cos(z * 0.23) * 0.65 : 0)
  const capTriangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, depth: number) => {
    if (depth === 0) {
      for (const p of [a, b, c]) {
        // The build surface remains exactly level, while wind-packed snow
        // reads as terrain through color alone.
        const drift =
          0.035 +
          0.045 * Math.sin(p.x * 0.13 + p.z * 0.09 + seed) +
          0.025 * Math.cos(p.z * 0.21 - p.x * 0.06)
        vertex(
          new THREE.Vector3(p.x, capHeight(p.x, p.z), p.z),
          snow.clone().lerp(whiteIce, THREE.MathUtils.clamp(drift * 2.3, 0, 0.24)),
        )
      }
      return
    }
    const ab = a.clone().add(b).multiplyScalar(0.5)
    const bc = b.clone().add(c).multiplyScalar(0.5)
    const ca = c.clone().add(a).multiplyScalar(0.5)
    capTriangle(a, ab, ca, depth - 1)
    capTriangle(ab, b, bc, depth - 1)
    capTriangle(ca, bc, c, depth - 1)
    capTriangle(ab, bc, ca, depth - 1)
  }
  const point = (i: number, ring: number) => {
    const angle = ((i % segments) / segments) * Math.PI * 2
    const flute = Math.sin(angle * 23 + seed) * 0.55 + Math.sin(angle * 41 + seed * 2) * 0.25
    const radius = radiusAt(angle) + [0, flute * 0.85, flute, 0.65 + flute * 0.5][ring]!
    const y = [
      capHeight(Math.cos(angle) * radius, Math.sin(angle) * radius),
      top * (0.72 + Math.sin(angle * 7) * 0.06),
      top * (0.25 + Math.cos(angle * 9) * 0.05),
      -0.5,
    ][ring]!
    return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
  }
  for (let i = 0; i < segments; i += 1) {
    const a = point(i, 0)
    const b = point(i + 1, 0)
    capTriangle(new THREE.Vector3(0, top, 0), b, a, broken ? 2 : 0)
    for (let ring = 0; ring < 3; ring += 1) {
      const p = point(i, ring)
      const q = point(i + 1, ring)
      const r = point(i, ring + 1)
      const s = point(i + 1, ring + 1)
      const base = whiteIce.clone().lerp(blue, hash(i * 2 + seed) * 0.6)
      const upper = base.clone().lerp(foot, (ring / 3) * 0.65)
      const lower = base.clone().lerp(foot, ((ring + 1) / 3) * 0.65)
      for (const [v, c] of [
        [p, upper],
        [q, upper],
        [r, lower],
        [q, upper],
        [s, lower],
        [r, lower],
      ] as const)
        vertex(v, c)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

function ellipse(rx: number, rz: number, seed: number) {
  return (a: number) =>
    (1 / (Math.abs(Math.cos(a) / rx) ** 4 + Math.abs(Math.sin(a) / rz) ** 4) ** 0.25) *
    (1 + Math.sin(a * 5 + seed) * 0.035 + Math.sin(a * 9 - seed) * 0.02)
}

function createOcean() {
  const size = 512
  const data = new Uint8Array(size * size * 4)
  const color = new THREE.Color()
  // A broad, desaturated ice-water transition reads as reflected sky rather
  // than a neon selection outline around the coast.
  const deep = new THREE.Color(0x2b6e89)
  const shallow = new THREE.Color(0x6fa9b7)
  const reflection = new THREE.Color(0xb5d7d8)
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const px = (x / (size - 1) - 0.5) * 500
      const pz = (0.5 - y / (size - 1)) * 500
      const angle = Math.atan2(pz, px)
      const coastDistance = Math.hypot(px, pz) - glacierRadiusAt(angle)
      const skirt = Math.exp(-Math.max(0, coastDistance) / (22 + Math.sin(angle * 5) ** 2 * 8))
      const ripple = Math.sin(px * 1.6 + pz * 2.3 + Math.sin(pz * 0.3) * 2) * 0.5 + 0.5
      const caustic =
        Math.max(0, Math.sin(px * 2.5 + pz * 0.65) * Math.sin(px * 0.45 - pz * 2.15)) * skirt
      color
        .copy(deep)
        .lerp(shallow, skirt * 0.62)
        .lerp(reflection, ripple * (0.035 + skirt * 0.05) + caustic * 0.07)
      color.convertLinearToSRGB()
      const offset = (y * size + x) * 4
      data[offset] = color.r * 255
      data[offset + 1] = color.g * 255
      data[offset + 2] = color.b * 255
      data[offset + 3] = 255
    }
  const texture = new THREE.DataTexture(data, size, size)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  const geometry = new THREE.PlaneGeometry(500, 500, 72, 72)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.2,
    metalness: 0.04,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.userData.sceneElementId = 'glacier-ocean'
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  return {
    mesh,
    update(time: number) {
      for (let i = 0; i < position.count; i += 1) {
        const x = position.getX(i)
        const z = position.getZ(i)
        position.setY(
          i,
          0.035 +
            0.045 * Math.sin(x * 0.3 + z * 0.24 + time * 0.65) +
            0.025 * Math.sin(z * 0.7 - time * 0.4),
        )
      }
      position.needsUpdate = true
      geometry.computeVertexNormals()
    },
  }
}

/** Playable glacier world: a level build surface framed by blue ice and sunset. */
export function createGlacierAuroraWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '冰川极光 · 厚冰台乐园'
  root.add(createGlacierSkySample())
  const sharedIce = iceMaterial()
  const shelf = new THREE.Mesh(iceBody(glacierRadiusAt, 8, 192, 3), sharedIce)
  shelf.userData.sceneElementId = 'glacier-ice-shelf'
  shelf.receiveShadow = true
  root.add(shelf)
  // Shallow blue seams on the western snow surface; no fake traversable holes.
  const seams: number[] = []
  for (let i = 0; i < 14; i += 1) {
    const x = -36 + hash(i + 80) * 42
    const z = -18 + hash(i + 96) * 39
    const length = 3 + hash(i + 45) * 9
    for (let j = 0; j < 4; j += 1) {
      const ax = x + Math.sin(j * 1.4 + i) * 0.7
      const bx = x + Math.sin((j + 1) * 1.4 + i) * 0.7
      const az = z + (j / 4) * length
      const bz = z + ((j + 1) / 4) * length
      const width = 0.035 + hash(i + j * 5) * 0.075
      seams.push(
        ax,
        8.014,
        az,
        bx,
        8.014,
        bz,
        ax + width,
        8.014,
        az,
        ax + width,
        8.014,
        az,
        bx,
        8.014,
        bz,
        bx + width,
        8.014,
        bz,
      )
    }
  }
  const seamGeometry = new THREE.BufferGeometry()
  seamGeometry.setAttribute('position', new THREE.Float32BufferAttribute(seams, 3))
  seamGeometry.computeVertexNormals()
  shelf.add(
    new THREE.Mesh(
      seamGeometry,
      new THREE.MeshStandardMaterial({ color: 0x9ccbdc, roughness: 1, side: THREE.DoubleSide }),
    ),
  )

  const ocean = createOcean()
  root.add(ocean.mesh)
  const camp = placeLandmark(createIceCamp(), definition, 'glacier-camp')
  root.add(camp)

  const north = placeLandmark(new THREE.Group(), definition, 'glacier-north-wall')
  for (const [x, z, rx, rz, h] of [
    [-28, 0, 12, 12, 14],
    [-13, -4, 11, 13, 19],
    [12, -5, 13, 12, 16],
    [29, 1, 12, 10, 10],
  ]) {
    const block = new THREE.Mesh(iceBody(ellipse(rx!, rz!, x!), h!, 64, x!, true), sharedIce)
    block.position.set(x!, 0, z!)
    block.castShadow = true
    block.receiveShadow = true
    north.add(block)
  }
  const cave = createIceArch()
  // Keep the opening taller than the surrounding blue-ice blocks so it reads
  // as a pass in the northern wall rather than a blue sliver between them.
  cave.scale.set(1.06, 0.92, 0.92)
  cave.position.set(-2, 0, 3)
  north.add(cave)
  root.add(north)

  const south = placeLandmark(new THREE.Group(), definition, 'glacier-south-fracture')
  // Separate shards and visible blue seams make this a fractured ice front,
  // instead of several near-coplanar plates that visually intersect.
  const fractureMaterial = new THREE.MeshStandardMaterial({
    color: 0x286f8b,
    roughness: 0.84,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  })
  for (const [x, z, rx, rz, h, turn] of [
    [-19, -4, 7.6, 3.8, 3.2, -0.18],
    [-7, 1, 4.8, 3.2, 2.1, 0.1],
    [5, -2, 5.3, 3.5, 3.1, -0.12],
    [16, 2, 4.6, 3, 2.5, 0.2],
  ]) {
    const block = new THREE.Mesh(iceBody(ellipse(rx!, rz!, x!), h!, 48, z! + 10), sharedIce)
    block.position.set(x!, 0, z!)
    block.rotation.y = turn!
    block.castShadow = true
    south.add(block)
  }
  for (const [x, z, width, depth, turn] of [
    [-13, -1, 8.8, 0.42, -0.31],
    [-1, 0, 7.8, 0.38, 0.24],
    [10, 0, 7.2, 0.4, -0.28],
  ]) {
    const seam = new THREE.Mesh(new THREE.PlaneGeometry(width!, depth!), fractureMaterial)
    seam.position.set(x!, 0.025, z!)
    seam.rotation.set(-Math.PI / 2, 0, turn!)
    south.add(seam)
  }
  root.add(south)

  const drift = new THREE.InstancedMesh(iceBody(ellipse(1, 0.7, 2), 0.4, 9, 9), sharedIce, 100)
  drift.userData.sceneElementId = 'glacier-drift-ice'
  const dummy = new THREE.Object3D()
  const icePositions: Array<{ x: number; z: number; scale: number; rotation: number }> = []
  for (let i = 0; i < drift.count; i += 1) {
    let angle = hash(i + 4) * Math.PI * 2
    let radius = glacierRadiusAt(angle) + 6 + hash(i + 28) ** 2 * 40
    // A drifting floe is scenery, not an obstacle course.  Resample only the
    // offending candidate so the distribution and its deterministic seed stay
    // visually stable while the red ship never clips through solid ice.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const x = Math.cos(angle) * radius
      const z = Math.sin(angle) * radius
      const scale = 0.5 + hash(i + 17) ** 3 * 4.5
      if (icebreakerCourseDistance(x, z) >= 3.2 + scale) break
      angle = hash(i * 17 + attempt * 41 + 104) * Math.PI * 2
      radius = glacierRadiusAt(angle) + 6 + hash(i * 23 + attempt * 13 + 128) ** 2 * 40
    }
    icePositions.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      scale: 0.5 + hash(i + 17) ** 3 * 4.5,
      rotation: hash(i + 39) * 6.28,
    })
  }
  root.add(drift)
  const marine = createGlacierMarineLife()
  root.add(marine.root)
  const update = (time: number) => {
    ocean.update(time)
    marine.update(time)
    for (const [i, p] of icePositions.entries()) {
      dummy.position.set(
        p.x + Math.sin(time * 0.035 + i) * 0.4,
        0.08 + Math.sin(time * 0.45 + i) * 0.06,
        p.z,
      )
      dummy.rotation.set(0, p.rotation, Math.sin(time * 0.28 + i) * 0.025)
      dummy.scale.set(p.scale, Math.max(0.7, p.scale * 0.75), p.scale)
      dummy.updateMatrix()
      drift.setMatrixAt(i, dummy.matrix)
    }
    drift.instanceMatrix.needsUpdate = true
  }
  update(0)
  return {
    root,
    update,
    dispose() {
      // InstancedMesh owns GPU-side instance attributes in addition to its
      // shared geometry/material. Its explicit dispose event releases them.
      root.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose()
      })
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      const textures = new Set<THREE.Texture>()
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        geometries.add(object.geometry)
        for (const material of Array.isArray(object.material)
          ? object.material
          : [object.material]) {
          materials.add(material)
          const map = (material as THREE.MeshStandardMaterial).map
          if (map) textures.add(map)
        }
      })
      textures.forEach((texture) => texture.dispose())
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
      root.removeFromParent()
    },
  }
}
