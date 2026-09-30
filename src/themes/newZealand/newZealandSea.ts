import * as THREE from 'three'

import { CELL_SIZE, MAP_HEIGHT, MAP_WIDTH, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import { isNorthIslandLand, isSouthIslandLand } from './newZealandTerrain'
import { smoothstep } from '../shared/proceduralMath'

/**
 * The sea, built the way Jade Peak's is.
 *
 * It used to be one opaque box, two flat extruded rings for "beach" and "shallows"
 * and nine ring-shaped foam decals: the water was a colour, and the coast was an
 * outline. Now there are four layers, each doing a different job:
 *
 * 1. **Abyss plane** — the deep sea floor, dark and opaque.
 * 2. **Seabed** — a displaced, vertex-coloured shelf that climbs from the abyss to
 *    a sandy beach, driven by *distance to the coast*. Colour carries the depth:
 *    pale aqua over the sand, turquoise over the shelf, blue at the drop-off.
 * 3. **Water surface** — one large translucent plane, so the bed shows through in
 *    plan view and a fresnel term makes the water read as a surface at low angles;
 *    moving ripples and glints ride on its normal and colour.
 * 4. **Surf** — two sheets of foam just above the waterline that run in from
 *    offshore, break, and wash back, along the *whole* coast.
 *
 * Depth is a function of one number, the distance to the nearest land cell, so
 * the bed, the colours and the surf cannot disagree about where the shore is.
 */

/** One sample per world unit. */
const PAD = 60
const FIELD_X0 = ORIGIN_WORLD_X - PAD
const FIELD_Z0 = ORIGIN_WORLD_Z - PAD
const FIELD_W = MAP_WIDTH * CELL_SIZE + PAD * 2
const FIELD_H = MAP_HEIGHT * CELL_SIZE + PAD * 2

/** Distance beyond which the sea is simply the abyss. */
export const SEA_SHELF_END = 44
/** The beach: from the land edge to the waterline. */
export const SEA_BEACH_WIDTH = 6

let coastField: Float32Array | undefined

function landAt(worldX: number, worldZ: number): boolean {
  const cellX = Math.floor((worldX - ORIGIN_WORLD_X) / CELL_SIZE)
  const cellY = Math.floor((worldZ - ORIGIN_WORLD_Z) / CELL_SIZE)
  return isNorthIslandLand(cellX, cellY) || isSouthIslandLand(cellX, cellY)
}

/**
 * Distance to the nearest land cell, on a 1-unit grid: a two-pass chamfer
 * transform, then a small blur so the staircase the cell grid forces on the coast
 * comes out as rounded headlands instead of a staircase of contours.
 */
function buildCoastField(): Float32Array {
  const width = FIELD_W
  const height = FIELD_H
  const field = new Float32Array(width * height)
  const land = new Uint8Array(width * height)
  const far = 1e4
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const isLand = landAt(FIELD_X0 + i + 0.5, FIELD_Z0 + j + 0.5)
      land[j * width + i] = isLand ? 1 : 0
      field[j * width + i] = isLand ? 0 : far
    }
  }
  const diagonal = Math.SQRT2
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const index = j * width + i
      let best = field[index]!
      if (best === 0) continue
      if (i > 0) best = Math.min(best, field[index - 1]! + 1)
      if (j > 0) {
        best = Math.min(best, field[index - width]! + 1)
        if (i > 0) best = Math.min(best, field[index - width - 1]! + diagonal)
        if (i < width - 1) best = Math.min(best, field[index - width + 1]! + diagonal)
      }
      field[index] = best
    }
  }
  for (let j = height - 1; j >= 0; j -= 1) {
    for (let i = width - 1; i >= 0; i -= 1) {
      const index = j * width + i
      let best = field[index]!
      if (best === 0) continue
      if (i < width - 1) best = Math.min(best, field[index + 1]! + 1)
      if (j < height - 1) {
        best = Math.min(best, field[index + width]! + 1)
        if (i < width - 1) best = Math.min(best, field[index + width + 1]! + diagonal)
        if (i > 0) best = Math.min(best, field[index + width - 1]! + diagonal)
      }
      field[index] = best
    }
  }
  // Two 5×5 box blurs over the sea side only; land stays exactly zero so the bed
  // still meets the island plate on the cell edge.
  const scratch = new Float32Array(field.length)
  for (let pass = 0; pass < 2; pass += 1) {
    // The blur skips the outermost two rings of samples. Without this copy they stay
    // at the array's zero, which reads as *land*: a beach one sample wide all the way
    // round the field's edge, seen from the game camera as a straight olive line
    // across open sea.
    scratch.set(field)
    for (let j = 2; j < height - 2; j += 1) {
      for (let i = 2; i < width - 2; i += 1) {
        const index = j * width + i
        if (land[index]) {
          scratch[index] = 0
          continue
        }
        if (field[index]! > SEA_SHELF_END + 8) {
          scratch[index] = field[index]!
          continue
        }
        let sum = 0
        for (let dj = -2; dj <= 2; dj += 1) {
          for (let di = -2; di <= 2; di += 1) sum += field[index + dj * width + di]!
        }
        scratch[index] = sum / 25
      }
    }
    field.set(scratch)
  }
  return field
}

/** Distance from `(x, z)` to the coast in world units; 0 on land. */
export function coastDistanceAt(worldX: number, worldZ: number): number {
  coastField ??= buildCoastField()
  const fx = worldX - FIELD_X0 - 0.5
  const fz = worldZ - FIELD_Z0 - 0.5
  if (fx < 0 || fz < 0 || fx >= FIELD_W - 1 || fz >= FIELD_H - 1) return 1e4
  const i = Math.floor(fx)
  const j = Math.floor(fz)
  const tx = fx - i
  const tz = fz - j
  const a = coastField[j * FIELD_W + i]!
  const b = coastField[j * FIELD_W + i + 1]!
  const c = coastField[(j + 1) * FIELD_W + i]!
  const d = coastField[(j + 1) * FIELD_W + i + 1]!
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz
}

/** Water depth below the surface at a given distance from the coast. Negative on the dry beach. */
export function seaDepthAt(distance: number, dryBeachTop: number): number {
  if (distance <= SEA_BEACH_WIDTH) {
    // The beach falls from just under the island plate to just under the surface.
    return -dryBeachTop + (0.12 + dryBeachTop) * smoothstep(distance, 0, SEA_BEACH_WIDTH)
  }
  return (
    0.12 +
    1.1 * smoothstep(distance, SEA_BEACH_WIDTH, 15) +
    9.3 * smoothstep(distance, 15, SEA_SHELF_END)
  )
}

const COLOURS = {
  wetSand: new THREE.Color(0xcdbf98),
  drySand: new THREE.Color(0xe6d9b8),
  aqua: new THREE.Color(0x9fe0d6),
  shelf: new THREE.Color(0x5fc4cf),
  mid: new THREE.Color(0x3d9fbb),
  drop: new THREE.Color(0x2b86a6),
  abyss: new THREE.Color(0x2a7a96),
  kelp: new THREE.Color(0x2f7f78),
}

/** Bed colour by depth, with a little patchy variation so the shelf is not a clean gradient. */
export function seaBedColour(depth: number, x: number, z: number, out: THREE.Color): THREE.Color {
  if (depth <= 0) {
    out.copy(COLOURS.drySand).lerp(COLOURS.wetSand, smoothstep(depth, -0.45, 0))
    return out
  }
  out.copy(COLOURS.wetSand).lerp(COLOURS.aqua, smoothstep(depth, 0, 0.35))
  out.lerp(COLOURS.shelf, smoothstep(depth, 0.5, 1.6))
  out.lerp(COLOURS.mid, smoothstep(depth, 2.2, 5))
  out.lerp(COLOURS.drop, smoothstep(depth, 5, 9))
  out.lerp(COLOURS.abyss, smoothstep(depth, 9, 10.4))
  // Kelp and reef patches on the shelf only: dark, soft, never a regular pattern.
  const patch =
    0.5 + 0.5 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 1.6) * Math.sin(z * 0.13 - x * 0.05)
  const shelfBand = smoothstep(depth, 0.7, 1.4) * (1 - smoothstep(depth, 3, 5))
  out.lerp(COLOURS.kelp, Math.max(0, patch - 0.55) * 1.4 * shelfBand)
  return out
}

interface SeaUniforms {
  seaTime: { value: number }
}

const GRID = 3

/** Which grid cells of the world are near enough to a coast to need bed geometry. */
function forEachBedQuad(
  maxDistance: number,
  visit: (x0: number, z0: number, corners: readonly number[]) => void,
): void {
  const columns = Math.ceil((MAP_WIDTH * CELL_SIZE + PAD * 2 - 2) / GRID)
  const rows = Math.ceil((MAP_HEIGHT * CELL_SIZE + PAD * 2 - 2) / GRID)
  const x0 = FIELD_X0 + 1
  const z0 = FIELD_Z0 + 1
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const xa = x0 + column * GRID
      const za = z0 + row * GRID
      const d00 = coastDistanceAt(xa, za)
      const d10 = coastDistanceAt(xa + GRID, za)
      const d01 = coastDistanceAt(xa, za + GRID)
      const d11 = coastDistanceAt(xa + GRID, za + GRID)
      const least = Math.min(d00, d10, d01, d11)
      const most = Math.max(d00, d10, d01, d11)
      // All land: the island plate covers it. All far: the abyss does.
      if (most <= 0 || least >= maxDistance) continue
      visit(xa, za, [d00, d10, d01, d11])
    }
  }
}

export interface SeaOptions {
  groundY: number
  /** Height of the water surface. */
  waterY: number
}

export interface Sea {
  root: THREE.Group
  update: (elapsedSeconds: number) => void
}

function createBed(options: SeaOptions): THREE.Mesh {
  const dryBeachTop = options.groundY - 0.06 - options.waterY
  const positions: number[] = []
  const colors: number[] = []
  const colour = new THREE.Color()
  const vertex = (x: number, z: number, distance: number) => {
    const depth = seaDepthAt(Math.min(distance, SEA_SHELF_END + 1), dryBeachTop)
    positions.push(x, options.waterY - depth, z)
    seaBedColour(depth, x, z, colour)
    colors.push(colour.r, colour.g, colour.b)
  }
  forEachBedQuad(SEA_SHELF_END, (xa, za, [d00, d10, d01, d11]) => {
    const xb = xa + GRID
    const zb = za + GRID
    if ((Math.round((xa - FIELD_X0) / GRID) + Math.round((za - FIELD_Z0) / GRID)) % 2 === 0) {
      vertex(xa, za, d00!)
      vertex(xa, zb, d01!)
      vertex(xb, zb, d11!)
      vertex(xa, za, d00!)
      vertex(xb, zb, d11!)
      vertex(xb, za, d10!)
    } else {
      vertex(xa, za, d00!)
      vertex(xa, zb, d01!)
      vertex(xb, za, d10!)
      vertex(xa, zb, d01!)
      vertex(xb, zb, d11!)
      vertex(xb, za, d10!)
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }),
  )
  mesh.name = '海床'
  mesh.userData.skipShadow = true
  mesh.receiveShadow = true
  return mesh
}

/**
 * A sheet of surf hugging the coast between two distances.
 *
 * `patchy` breaks the band into separate rollers (the outer line of breakers);
 * otherwise it is a continuous wash. Each vertex carries its distance from the
 * coast, and the fragment shader moves a wave front across that distance over
 * time — crest, lace behind it, backwash, then the shoreline film — exactly the
 * sequence Jade Peak's sheets run, just measured against distance instead of an
 * angle.
 */
function createSurf(
  options: SeaOptions,
  uniforms: SeaUniforms,
  near: number,
  far: number,
  strength: number,
  patchy: boolean,
): THREE.Mesh {
  const dryBeachTop = options.groundY - 0.06 - options.waterY
  const positions: number[] = []
  const coast: number[] = []
  const mask: number[] = []
  const push = (x: number, z: number, distance: number) => {
    const depth = seaDepthAt(Math.min(distance, SEA_SHELF_END + 1), dryBeachTop)
    // Follows the beach up the slope: a wash that stops at the waterline would
    // never reach the sand.
    positions.push(x, Math.max(options.waterY, options.waterY - depth) + 0.055, z)
    coast.push(distance)
    const inner = smoothstep(depth, -0.05, 0.4) * (1 - smoothstep(depth, 2.4, 5))
    const outer = smoothstep(depth, 0.8, 1.8) * (1 - smoothstep(depth, 4, 7))
    mask.push(patchy ? outer : inner)
  }
  forEachBedQuad(far, (xa, za, [d00, d10, d01, d11]) => {
    if (Math.max(d00!, d10!, d01!, d11!) < near) return
    const xb = xa + GRID
    const zb = za + GRID
    push(xa, za, d00!)
    push(xa, zb, d01!)
    push(xb, zb, d11!)
    push(xa, za, d00!)
    push(xb, zb, d11!)
    push(xb, za, d10!)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('coast', new THREE.Float32BufferAttribute(coast, 1))
  geometry.setAttribute('foamMask', new THREE.Float32BufferAttribute(mask, 1))
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    color: 0xf1faf0,
    roughness: 1,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seaTime = uniforms.seaTime
    shader.uniforms.foamStrength = { value: strength }
    shader.uniforms.foamNear = { value: near }
    shader.uniforms.foamFar = { value: far }
    shader.uniforms.foamPatchy = { value: patchy ? 1 : 0 }
    shader.vertexShader =
      'attribute float coast; attribute float foamMask; varying vec4 foamData; varying vec2 foamWorld;\n' +
      shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nfoamData=vec4(coast,foamMask,0.,0.);\nfoamWorld=(modelMatrix*vec4(position,1.)).xz;',
    )
    shader.fragmentShader =
      'uniform float seaTime; uniform float foamStrength; uniform float foamNear; uniform float foamFar; uniform float foamPatchy; varying vec4 foamData; varying vec2 foamWorld;\n' +
      shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // Position along the coast is a stand-in for Jade's angle: it sets the phase, so
      // neighbouring stretches of shore do not all break in step.
      float along=foamWorld.x*.045+foamWorld.y*.038;
      float across=clamp((foamData.x-foamNear)/(foamFar-foamNear),0.,1.);
      float progress=fract(seaTime/8.5+sin(along*3.)*.12+sin(along*1.7)*.09);
      float front=.94-progress*.9+sin(along*21.+seaTime*.35)*.018;
      float distanceToFront=across-front;
      float crest=exp(-pow(distanceToFront/.065,2.));
      float lace=exp(-pow((distanceToFront-.09)/.11,2.))*.38;
      float backwash=exp(-pow((distanceToFront-.27)/.15,2.))*.2;
      float grain=.55+.45*sin(along*73.+sin(along*23.)*2.+across*32.);
      float broken=.2+.8*smoothstep(-.6,.7,sin(along*19.)+sin(along*37.+seaTime*.4)*.45);
      float roller=mix(1.,smoothstep(.05,.8,sin(along*5.+.8)+sin(along*9.-.6)*.55),foamPatchy);
      float shoreline=exp(-pow((across-.06+sin(along*17.)*.008)/.024,2.))*.17*(1.-foamPatchy);
      float envelope=smoothstep(0.,.13,progress)*(1.-smoothstep(.68,1.,progress));
      diffuseColor.a*=foamStrength*foamData.y*roller*((crest+lace*grain+backwash*grain)*envelope+shoreline)*broken;
      if(diffuseColor.a<.008)discard;`,
    )
  }
  material.customProgramCacheKey = () => (patchy ? 'nz-surf-outer-v1' : 'nz-surf-inner-v1')
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = patchy ? '外圈破浪' : '岸线行进浪'
  mesh.userData.skipShadow = true
  mesh.renderOrder = 4
  return mesh
}

function createSurface(options: SeaOptions, uniforms: SeaUniforms): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(5200, 5200)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: 0x3a9fb4,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    roughness: 0.34,
    metalness: 0.06,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seaTime = uniforms.seaTime
    shader.vertexShader = 'varying vec3 seaWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nseaWorld=(modelMatrix*vec4(position,1.)).xyz;',
    )
    shader.fragmentShader =
      'uniform float seaTime; varying vec3 seaWorld;\n' + shader.fragmentShader
    // The country is 600 long, so ripples fade over a much larger radius than a
    // single island's: centred on the middle of the map, not the origin.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      float localWave=1.-smoothstep(300.,620.,length(seaWorld.xz-vec2(30.,0.)));
      normal=normalize(normal+localWave*vec3(
        sin(seaWorld.x*.19+seaWorld.z*.13+seaTime*.55)*.065
          +sin(seaWorld.x*.48-seaWorld.z*.29+seaTime*.31)*.022,
        cos(seaWorld.z*.21-seaTime*.48)*.048,0.));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float localGlint=1.-smoothstep(300.,620.,length(seaWorld.xz-vec2(30.,0.)));
      float ripple=sin(seaWorld.x*.24+seaWorld.z*.11+sin(seaWorld.z*.07)*.7+seaTime*.7)
        *sin(seaWorld.z*.32+sin(seaWorld.x*.09)*.45-seaTime*.43);
      diffuseColor.rgb*=1.+localGlint*(-.01+.025*ripple);
      float glint=pow(max(0.,sin(seaWorld.x*.33+seaWorld.z*.42+seaTime*.62)
        *sin(seaWorld.z*.17-seaTime*.34)),8.);
      diffuseColor.rgb+=vec3(.07,.11,.1)*glint*localGlint;
      float facing=clamp(abs(normalize(cameraPosition-seaWorld).y),0.,1.);
      float grazing=pow(1.-facing,2.);
      float edge=1.-smoothstep(1500.,2300.,max(abs(seaWorld.x-30.),abs(seaWorld.z)));
      diffuseColor.a=mix(.14,.46,grazing)*edge;`,
    )
  }
  material.customProgramCacheKey = () => 'nz-sea-surface-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = options.waterY
  mesh.renderOrder = 3
  mesh.name = '半透明海面'
  mesh.userData.skipShadow = true
  return mesh
}

export function createSea(options: SeaOptions): Sea {
  const root = new THREE.Group()
  const uniforms: SeaUniforms = { seaTime: { value: 0 } }

  const abyss = new THREE.Mesh(
    (() => {
      const plane = new THREE.PlaneGeometry(5200, 5200)
      plane.rotateX(-Math.PI / 2)
      return plane
    })(),
    new THREE.MeshStandardMaterial({ color: COLOURS.abyss, roughness: 0.94 }),
  )
  abyss.position.y = options.waterY - 10.6
  abyss.name = '深海'
  abyss.userData.skipShadow = true
  abyss.receiveShadow = true

  root.add(
    abyss,
    createBed(options),
    createSurface(options, uniforms),
    createSurf(options, uniforms, 2, 19, 1, false),
    createSurf(options, uniforms, 19, 35, 0.8, true),
  )
  return {
    root,
    update(elapsedSeconds) {
      uniforms.seaTime.value = elapsedSeconds
    },
  }
}
