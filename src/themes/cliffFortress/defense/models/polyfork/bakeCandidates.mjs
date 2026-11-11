/** Offline conversion of user-selected free GLB meshes to local CC BY review assets. */
import fs from 'node:fs'
import process from 'node:process'
import console from 'node:console'
import { URL } from 'node:url'
import { createHash } from 'node:crypto'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const folder = new URL('./candidates/', import.meta.url)
const input = process.argv[2]
if (!input) throw new Error('Usage: node bakeCandidates.mjs <directory-of-reviewed-glbs>')
fs.mkdirSync(folder, { recursive: true })
const names = {
  'infantry-landing-craft-3a45c5': 'Infantry Landing Craft',
  'caique-fishing-boat-262c24': 'Caique Fishing Boat',
  'hanga-roa-fishing-boat-f09534': 'Hanga Roa Fishing Boat',
  'small-fishing-boat-4ac0e3': 'Small Fishing Boat',
  'rowboat-c42d85': 'Rowboat',
  'pirate-brigantine-c29c57': 'Pirate Brigantine',
  'single-engine-fighter-a6addf': 'Single-Engine Fighter',
  'scrap-built-aeroplane-65ac95': 'Scrap-built aeroplane',
  'air-ambulance-helicopter-ed9acc': 'Air Ambulance Helicopter',
  'anti-aircraft-gun-93cc80': 'Anti-Aircraft Gun',
  'lighter-than-air-tender-0c7361': 'Lighter-than-air tender',
}
const expectedHashes = {
  'caique-fishing-boat-262c24': '785896a4689caa53ec24355362d600953239fb564365e23af4f437998f0c815b',
  'scrap-built-aeroplane-65ac95':
    'ed72e8daca02061be4d4e66a08c4a25932578a3f92443541a2c6e7f4077cbce0',
  'air-ambulance-helicopter-ed9acc':
    '1e1d7cf70a4c157ad1abf9b550bef481295480f3b129ca91c2b5229c6527e841',
  'lighter-than-air-tender-0c7361':
    'ae60d6222ad7e4bc1ed0841067030eb4c4b5521404ee064ec6b8df4a850069b8',
  'single-engine-fighter-a6addf':
    '4916491f542975e3c5b99068c95a2994179950b9a2b7e07738502e7cde5dfb2a',
  'pirate-brigantine-c29c57': 'e48f6dba29373e269c9a985ebf3c8b9af2b3170254b75a1cc86489a6b16b9717',
  'rowboat-c42d85': '2788143a1eee1630e764d23bfeaf7a8fa17279b106295af3b4f5d1145fa0a029',
  'small-fishing-boat-4ac0e3': '145b6da37ae723198b17a584ac3c6bb509750790754d457d5160521e6f5ea18c',
  'anti-aircraft-gun-93cc80': '7b1baef714f6066414c216740afcf8718b9e62846d2ecfa511c1b612b3301132',
  'hanga-roa-fishing-boat-f09534':
    '492b2f7ce9d60552f563a0071707dfef80015c4f9d4aef3f509783178ad0dfeb',
  'infantry-landing-craft-3a45c5':
    'b9d0a350bd533c52a8452ebf428663b25a6d751bde64f96fa52a822f4c63bbc3',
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
    paletteLookup = new Map()
  for (let i = 0; i < p.count; i++) {
    const xyz = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => Math.round(n * 100000))
    const hex = new THREE.Color().fromBufferAttribute(c, i).getHex()
    if (!paletteLookup.has(hex)) {
      paletteLookup.set(hex, palette.length)
      palette.push(hex)
    }
    const color = paletteLookup.get(hex),
      key = xyz.join(',') + ':' + color
    if (!lookup.has(key)) {
      lookup.set(key, colors.length)
      vertices.push(...xyz)
      colors.push(color)
    }
    indices.push(lookup.get(key))
  }
  g.dispose()
  return {
    vertices: vertices.join(' '),
    colors: colors.join(' '),
    indices: indices.join(' '),
    palette,
  }
}
for (const [id, title] of Object.entries(names)) {
  const bytes = fs.readFileSync(`${input}/${id}.glb`)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (sha256 !== expectedHashes[id])
    throw new Error(
      `Source changed for ${id}: ${sha256}; review the asset and license before updating`,
    )
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  scene.updateMatrixWorld(true)
  const meshes = {}
  scene.traverse((object) => {
    if (!object.isMesh) return
    const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld)
    meshes[`${object.name || 'mesh'}-${Object.keys(meshes).length}`] = pack(geometry)
    geometry.dispose()
  })
  const data = {
    source: id,
    sourceUrl: `https://polyfork.dev/cdn/${id}.glb`,
    sha256,
    license: 'CC-BY-4.0',
    credit: `${title} by Polyfork (https://polyfork.dev/asset/${id}), CC BY 4.0; modified for Playground`,
    meshes,
  }
  fs.writeFileSync(new URL(`${id}.json`, folder), JSON.stringify(data) + '\n')
  console.info(id, sha256)
}
