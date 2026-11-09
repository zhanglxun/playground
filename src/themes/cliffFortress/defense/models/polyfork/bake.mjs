/** Offline authoring only. See docs/design/specs/Polyfork资产复用指南.md. */
import fs from 'node:fs'
import process from 'node:process'
import console from 'node:console'
import { createHash } from 'node:crypto'
import { fileURLToPath, URL } from 'node:url'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const folder = fileURLToPath(new URL('./', import.meta.url))
const recipes = {
  galleon: {
    id: 'pirate-galleon-2e9aea',
    title: 'Pirate Galleon',
    sha256: '6e2ca98345d3cac578852989dd0348f52a2cf973bb40a3966c359dc05ad78997',
    transform: new THREE.Matrix4()
      .makeTranslation(0, -1.35, 0)
      .multiply(new THREE.Matrix4().makeScale(36 / 26.479448318481445, 1, 8 / 7.004000186920166))
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)),
  },
  fishing: {
    id: 'hanga-roa-fishing-boat-f09534',
    title: 'Hanga Roa Fishing Boat',
    sha256: '492b2f7ce9d60552f563a0071707dfef80015c4f9d4aef3f509783178ad0dfeb',
    transform: new THREE.Matrix4()
      .makeTranslation(0, -0.3, 0)
      .multiply(
        new THREE.Matrix4().makeScale(11.5 / 8.109550952911377, 1.2, 3.4 / 2.3986499309539795),
      )
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)),
  },
}

/** Remove complete accessories, never collapse the curved hull or its paint boundaries. */
function fishingBody(source) {
  const g = source.toNonIndexed(),
    p = g.getAttribute('position'),
    c = g.getAttribute('color')
  const parent = Array.from({ length: p.count / 3 }, (_, i) => i),
    lookup = new Map()
  function root(i) {
    while (parent[i] !== i) i = parent[i]
    return i
  }
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(4)).join(',')
    if (lookup.has(key)) parent[root(Math.floor(i / 3))] = root(lookup.get(key))
    else lookup.set(key, Math.floor(i / 3))
  }
  const groups = new Map()
  for (let i = 0; i < parent.length; i++) {
    const key = root(i)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(i)
  }
  const positions = [],
    colors = []
  const removed = { boards: 0, bin: 0, rails: 0, posts: 0 }
  for (const ids of groups.values()) {
    const b = new THREE.Box3(),
      palette = new Set()
    for (const id of ids)
      for (let k = 0; k < 3; k++) {
        b.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, id * 3 + k))
        palette.add(new THREE.Color().fromBufferAttribute(c, id * 3 + k).getHex())
      }
    const center = b.getCenter(new THREE.Vector3())
    let drop
    if (palette.has(0xe8d7a3)) drop = 'boards'
    else if (b.min.x > -0.44 && b.max.x < 0.44 && b.min.z > 0.43 && b.max.z < 1.66) drop = 'bin'
    else if (ids.length === 128 && b.max.z - b.min.z > 4) drop = 'rails'
    else if (ids.length === 8 && b.min.y > 1.1 && Math.round((center.z + 1.955) / 0.575) % 2 === 1)
      drop = 'posts'
    if (drop) {
      removed[drop]++
      continue
    }
    for (const id of ids)
      for (let k = 0; k < 3; k++) {
        const i = id * 3 + k
        positions.push(p.getX(i), p.getY(i), p.getZ(i))
        colors.push(c.getX(i), c.getY(i), c.getZ(i))
      }
  }
  if (JSON.stringify(removed) !== JSON.stringify({ boards: 4, bin: 17, rails: 2, posts: 8 }))
    throw new Error(`Fishing accessory selection changed: ${JSON.stringify(removed)}`)
  const body = new THREE.BufferGeometry()
  body.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  body.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const parts = [body],
    wood = new THREE.Color(0x9c683b)
  const stations = [
    [1.12, 1.39, -2],
    [1.15, 1.38, -0.4],
    [1, 1.47, 1.2],
    [0.67, 1.63, 2.7],
  ]
  for (const side of [-1, 1])
    for (let i = 0; i < stations.length - 1; i++) {
      const a = new THREE.Vector3(side * stations[i][0], stations[i][1], stations[i][2])
      const b = new THREE.Vector3(side * stations[i + 1][0], stations[i + 1][1], stations[i + 1][2])
      const dir = b.clone().sub(a)
      const rail = new THREE.BoxGeometry(0.055, dir.length(), 0.055).toNonIndexed()
      rail.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()),
      )
      rail.translate(...a.add(b).multiplyScalar(0.5).toArray())
      rail.deleteAttribute('normal')
      rail.deleteAttribute('uv')
      const color = new Float32Array(rail.getAttribute('position').count * 3)
      for (let i = 0; i < color.length; i += 3) wood.toArray(color, i)
      rail.setAttribute('color', new THREE.BufferAttribute(color, 3))
      parts.push(rail)
    }
  const result = mergeGeometries(parts)
  parts.forEach((p) => p.dispose())
  g.dispose()
  return result
}

function pack(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  const p = g.getAttribute('position'),
    c = g.getAttribute('color')
  const vertices = [],
    colors = [],
    indices = [],
    palette = [],
    lookup = new Map(),
    faces = new Set()
  let removed = 0
  for (let i = 0; i < p.count; i += 3) {
    const points = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k))
    const area = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).length()
    const xyz = points.map((v) => v.toArray().map((n) => Math.round(n * 100000)))
    const key = xyz
      .map((v) => v.join(','))
      .sort()
      .join('|')
    if (area < 1e-7 || faces.has(key)) {
      removed++
      continue
    }
    faces.add(key)
    for (let k = 0; k < 3; k++) {
      const hex = new THREE.Color().fromBufferAttribute(c, i + k).getHex()
      let color = palette.indexOf(hex)
      if (color < 0) {
        color = palette.length
        palette.push(hex)
      }
      const id = xyz[k].join(',') + ':' + color
      if (!lookup.has(id)) {
        lookup.set(id, colors.length)
        vertices.push(...xyz[k])
        colors.push(color)
      }
      indices.push(lookup.get(id))
    }
  }
  g.dispose()
  return {
    vertices: vertices.join(' '),
    colors: colors.join(' '),
    indices: indices.join(' '),
    palette,
    triangles: indices.length / 3,
    removed,
  }
}

for (const [name, recipe] of Object.entries(recipes)) {
  const input = process.argv[name === 'galleon' ? 2 : 3]
  if (!input) throw new Error('Usage: node bake.mjs <galleon.glb> <fishing.glb>')
  const bytes = fs.readFileSync(input),
    sha256 = createHash('sha256').update(bytes).digest('hex')
  if (sha256 !== recipe.sha256)
    throw new Error(`Source changed: ${recipe.id}: ${sha256}; review before updating recipe`)
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  scene.updateMatrixWorld(true)
  const meshes = {}
  scene.traverse((object) => {
    if (!object.isMesh) return
    if (name === 'fishing' && !['boat-body', 'outboard-mesh'].includes(object.name)) return
    let geometry = object.geometry.clone()
    if (name === 'fishing' && object.name === 'boat-body') {
      const reduced = fishingBody(geometry)
      geometry.dispose()
      geometry = reduced
    }
    geometry.applyMatrix4(object.matrixWorld).applyMatrix4(recipe.transform)
    meshes[object.name] = pack(geometry)
    geometry.dispose()
  })
  const data = {
    source: recipe.id,
    sourceUrl: `https://polyfork.dev/cdn/${recipe.id}.glb`,
    sha256,
    license: 'CC-BY-4.0',
    credit: `${recipe.title} by Polyfork (https://polyfork.dev/asset/${recipe.id}), CC BY 4.0; modified for Playground`,
    meshes,
  }
  fs.writeFileSync(folder + name + '.json', JSON.stringify(data, null, 2) + '\n')
  console.info(
    name,
    Object.fromEntries(
      Object.entries(meshes).map(([key, g]) => [
        key,
        { triangles: g.triangles, removed: g.removed },
      ]),
    ),
  )
}
