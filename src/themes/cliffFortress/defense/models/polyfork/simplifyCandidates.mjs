/** Offline simplification of selected Polyfork meshes; original candidate JSON remains intact. */
import fs from 'node:fs'
import console from 'node:console'
import { URL } from 'node:url'
import { MeshoptSimplifier } from 'meshoptimizer'
await MeshoptSimplifier.ready
const folder = new URL('./candidates/', import.meta.url)
const output = new URL('./optimized/', import.meta.url)
fs.mkdirSync(output, { recursive: true })
const recipes = {
  'lighter-than-air-tender-0c7361': {
    'tender-0': 145,
    'prop-mesh-1': 10,
    'hose-mesh-r-2': 10,
    'hose-mesh-l-3': 10,
  },
  'air-ambulance-helicopter-ed9acc': {
    'mesh_0-0': 30,
    'mesh_1-1': 360,
    'mesh_2-2': 90,
    'mesh_3-3': 50,
  },
  'single-engine-fighter-a6addf': {
    'airframe-7': 360,
    'propeller-mesh-0': 50,
    'canopy-mesh-1': 35,
    'rudder-mesh-2': 20,
    'elevator-mesh-3': 20,
    'wheel-r-mesh-4': 35,
    'wheel-l-mesh-5': 35,
    'wheel-tail-mesh-6': 25,
  },
  'scrap-built-aeroplane-65ac95': {
    'airframe-10': 340,
    'prop-mesh-0': 32,
    'rudder-mesh-1': 16,
    'elevator-mesh-2': 20,
    'aileron-r-mesh-3': 16,
    'aileron-l-mesh-4': 16,
    'wheel-r-mesh-5': 35,
    'wheel-l-mesh-6': 35,
    'tail-skid-mesh-7': 20,
    'tail-wheel-8': 20,
  },
  'anti-aircraft-gun-93cc80': {
    'gun-base-0': 180,
    'gun-carriage-1': 220,
    'shield-plates-2': 50,
    'gun-cradle-3': 50,
    'gun-barrel-4': 180,
  },
  'rowboat-c42d85': { 'hull-0': 190, 'oar-starboard-mesh-1': 35, 'oar-port-mesh-2': 35 },
  'infantry-landing-craft-3a45c5': { 'hull-0': 480, 'bow-ramp-mesh-1': 60 },
  'small-fishing-boat-4ac0e3': {
    'boat-body-0': 490,
    'buoys-mesh-1': 40,
    'outboard-mesh-2': 70,
    'propeller-mesh-3': 18,
    'hauler-mesh-4': 55,
  },
  'caique-fishing-boat-262c24': {
    'hull-0': 500,
    'node2-1': 45,
    'node4-2': 18,
    'node6-3': 8,
    'node8-4': 30,
    'node10-5': 25,
    'node12-6': 50,
  },
  'hanga-roa-fishing-boat-f09534': {
    'boat-body-0': 490,
    'outboard-mesh-2': 80,
    'propeller-mesh-3': 16,
  },
  'pirate-brigantine-c29c57': {
    'mesh_0-0': 550,
    'mesh_1-1': 90,
    'mesh_2-2': 90,
    'mesh_3-3': 20,
    'mesh_4-4': 25,
  },
}
for (const [id, targets] of Object.entries(recipes)) {
  const source = JSON.parse(fs.readFileSync(new URL(`${id}.json`, folder), 'utf8'))
  const meshes = {}
  let triangles = 0
  for (const [name, target] of Object.entries(targets)) {
    const g = source.meshes[name]
    if (!g) throw new Error(`Missing ${id} ${name}`)
    const positions = Float32Array.from(g.vertices.split(' '), (n) => Number(n) / 100000)
    const indices = Uint32Array.from(g.indices.split(' '), Number)
    const colorIndices = Uint32Array.from(g.colors.split(' '), Number)
    const colors = new Float32Array(colorIndices.length * 3)
    for (let i = 0; i < colorIndices.length; i++) {
      const color = g.palette[colorIndices[i]]
      colors.set(
        [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255],
        i * 3,
      )
    }
    const [simplified, error] = MeshoptSimplifier.simplifyWithAttributes(
      indices,
      positions,
      3,
      colors,
      3,
      [0.3, 0.3, 0.3],
      null,
      target * 3,
      0.12,
      ['Permissive'],
    )
    meshes[name] = { ...g, indices: Array.from(simplified).join(' ') }
    triangles += simplified.length / 3
    console.info(
      id,
      name,
      indices.length / 3,
      '→',
      simplified.length / 3,
      'error',
      error.toFixed(4),
    )
  }
  fs.writeFileSync(
    new URL(`${id}.json`, output),
    JSON.stringify({ ...source, credit: source.credit + '; offline mesh simplification', meshes }) +
      '\n',
  )
  console.info(id, 'total', triangles)
}
