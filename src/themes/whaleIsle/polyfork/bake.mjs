/**
 * 离线烘焙（只在制作时运行）：Polyfork GLB → 本地网格 JSON。
 * 用法：node bake.mjs <cherry.glb> <lighthouse.glb>；流程见 docs/design/specs/Polyfork资产复用指南.md。
 */
import fs from 'node:fs'
import process from 'node:process'
import console from 'node:console'
import { createHash } from 'node:crypto'
import { fileURLToPath, URL } from 'node:url'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const folder = fileURLToPath(new URL('./', import.meta.url))
const recipes = [
  {
    file: 'cherryBlossom',
    id: 'cherry-blossom-tree-3f7ab7',
    title: 'Cherry Blossom Tree',
    sha256: '6239c465247fb8f26d0aa3964fefcd72f50fe747119777ebeb115b2907a8405a',
    modifications: 'node matrices baked; vertices quantised; original silhouette and colours kept',
  },
  {
    file: 'lighthouse',
    id: 'harbour-lighthouse-b80263',
    title: 'Harbour Lighthouse',
    sha256: '38b43c34cc3d0b5de9b41503b609c0507c62be49c7c5671837f4777165d7f585',
    modifications: 'node matrices baked; vertices quantised; original silhouette and colours kept',
  },
]

function pack(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  const p = g.getAttribute('position'),
    c = g.getAttribute('color')
  const vertices = [],
    colors = [],
    indices = [],
    palette = [],
    lookup = new Map()
  for (let i = 0; i < p.count; i++) {
    const xyz = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => Math.round(n * 100000))
    const hex = c ? new THREE.Color().fromBufferAttribute(c, i).getHex() : 0xffffff
    let color = palette.indexOf(hex)
    if (color < 0) color = palette.push(hex) - 1
    const key = `${xyz}:${color}`
    if (!lookup.has(key)) {
      lookup.set(key, colors.length)
      vertices.push(...xyz)
      colors.push(color)
    }
    indices.push(lookup.get(key))
  }
  return {
    vertices: vertices.join(' '),
    colors: colors.join(' '),
    indices: indices.join(' '),
    palette,
    triangles: indices.length / 3,
  }
}

for (const [i, recipe] of recipes.entries()) {
  const bytes = fs.readFileSync(process.argv[2 + i])
  const sha256 = createHash('sha256').update(bytes).digest('hex')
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
    const material = object.material
    meshes[object.name] = {
      ...pack(object.geometry.clone().applyMatrix4(object.matrixWorld)),
      transparent: material.transparent === true,
      opacity: material.opacity,
    }
  })
  const data = {
    source: recipe.id,
    sourceUrl: `https://polyfork.dev/cdn/${recipe.id}.glb`,
    sha256,
    license: 'CC-BY-4.0',
    credit: `${recipe.title} by Polyfork (https://polyfork.dev/asset/${recipe.id}), CC BY 4.0; modified for Playground`,
    modifications: recipe.modifications,
    meshes,
  }
  fs.writeFileSync(`${folder}${recipe.file}.json`, JSON.stringify(data, null, 2) + '\n')
  console.info(
    recipe.file,
    Object.entries(meshes).map(([k, m]) => [k, m.triangles, m.opacity]),
  )
}
