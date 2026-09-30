import * as THREE from 'three'

import { smoothstep } from './proceduralMath'

/**
 * 离岸距离驱动的海——从新西兰的海抽出来的共用件。
 *
 * 四层，各管一件事：
 *
 * 1. **深海面**——深处的海底，暗、不透明。
 * 2. **海床**——按离岸距离位移、按水深着色的陆架：从深海爬升到沙滩。
 *    颜色承载水深：沙上浅青、陆架青绿、陡降处蓝。
 * 3. **海面**——一整块半透明平面，俯视能透见海床；低角度时菲涅尔项让它读成水面，
 *    法线与颜色上有流动的涟漪和反光。
 * 4. **行进浪**——水线上方两片泡沫，从外海涌进、破碎、回卷，沿**整条**岸线走。
 *
 * 水深只是"到最近陆地的距离"这一个数的函数，所以海床、颜色、浪对岸在哪里不会有分歧。
 *
 * **陆地判定是注入的函数**，不是格子：新西兰按 2 单位格子判，崖岛要塞按多边形 + 礁石判
 * （礁石进了距离场，泡沫就会自动绕每块礁石一圈）。地图相关的数（场范围、涟漪中心与
 * 衰减半径、海面边缘）全部由调用方传入，共用件里不写任何主题的地图参数。
 *
 * **改这里的公式属于视觉变更**：新西兰的每个网格都有逐位指纹锁在
 * `newZealandSeaFingerprint.test.ts`，重构必须让它保持不变。
 */

/** 缺省的陆架尽头：离岸超过这个距离就只剩深海。 */
export const COAST_SEA_SHELF_END = 44
/** 缺省的沙滩宽度：从陆地边缘到水线。 */
export const COAST_SEA_BEACH_WIDTH = 6

const FAR = 1e4

export interface CoastFieldOptions {
  /** 世界坐标上的"是不是陆地"。每个采样点调用一次，只在第一次查询时调用。 */
  isLand: (worldX: number, worldZ: number) => boolean
  /** 场的范围（世界单位）。要比陆地四周多留出至少陆架宽度的海。 */
  x0: number
  z0: number
  width: number
  height: number
  /** 采样间距（世界单位），缺省 1。`width`/`height` 须是它的整数倍。 */
  step?: number
  /** 超过这个距离的点不再模糊（已是深海，省时间）。缺省为陆架尽头 + 8。 */
  blurUntil?: number
}

export interface CoastField {
  readonly x0: number
  readonly z0: number
  readonly width: number
  readonly height: number
  readonly step: number
  /** 到岸的距离（世界单位）；陆地上为 0，场外为 1e4。首次调用时才建场。 */
  distanceAt: (worldX: number, worldZ: number) => number
}

/**
 * Distance to the nearest land sample: a two-pass chamfer transform, then a small
 * blur so the staircase a coarse land test forces on the coast comes out as rounded
 * headlands instead of a staircase of contours.
 */
function buildCoastField(
  isLand: CoastFieldOptions['isLand'],
  x0: number,
  z0: number,
  columns: number,
  rows: number,
  step: number,
  blurUntil: number,
): Float32Array {
  const width = columns
  const height = rows
  const field = new Float32Array(width * height)
  const land = new Uint8Array(width * height)
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const onLand = isLand(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step)
      land[j * width + i] = onLand ? 1 : 0
      field[j * width + i] = onLand ? 0 : FAR
    }
  }
  const straight = step
  const diagonal = step * Math.SQRT2
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const index = j * width + i
      let best = field[index]!
      if (best === 0) continue
      if (i > 0) best = Math.min(best, field[index - 1]! + straight)
      if (j > 0) {
        best = Math.min(best, field[index - width]! + straight)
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
      if (i < width - 1) best = Math.min(best, field[index + 1]! + straight)
      if (j < height - 1) {
        best = Math.min(best, field[index + width]! + straight)
        if (i < width - 1) best = Math.min(best, field[index + width + 1]! + diagonal)
        if (i > 0) best = Math.min(best, field[index + width - 1]! + diagonal)
      }
      field[index] = best
    }
  }
  // Two 5×5 box blurs over the sea side only; land stays exactly zero so the bed
  // still meets the land edge.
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
        if (field[index]! > blurUntil) {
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

/** 离岸距离场。建场是惰性的：第一次 `distanceAt` 才采样陆地并做距离变换。 */
export function createCoastField(options: CoastFieldOptions): CoastField {
  const step = options.step ?? 1
  const columns = Math.round(options.width / step)
  const rows = Math.round(options.height / step)
  const blurUntil = options.blurUntil ?? COAST_SEA_SHELF_END + 8
  const { x0, z0 } = options
  let field: Float32Array | undefined
  return {
    x0,
    z0,
    width: options.width,
    height: options.height,
    step,
    distanceAt(worldX, worldZ) {
      field ??= buildCoastField(options.isLand, x0, z0, columns, rows, step, blurUntil)
      const fx = (worldX - x0) / step - 0.5
      const fz = (worldZ - z0) / step - 0.5
      if (fx < 0 || fz < 0 || fx >= columns - 1 || fz >= rows - 1) return FAR
      const i = Math.floor(fx)
      const j = Math.floor(fz)
      const tx = fx - i
      const tz = fz - j
      const a = field[j * columns + i]!
      const b = field[j * columns + i + 1]!
      const c = field[(j + 1) * columns + i]!
      const d = field[(j + 1) * columns + i + 1]!
      return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz
    },
  }
}

/**
 * 缺省的水深剖面：水面以下的深度，干沙滩上为负。
 * 沙滩 → 水线下 0.12 → 浅滩（到 `shelfBreak`）→ 陡降到陆架尽头，总深约 10.5。
 */
export function coastShelfDepth(
  distance: number,
  dryBeachTop: number,
  beachWidth = COAST_SEA_BEACH_WIDTH,
  shelfEnd = COAST_SEA_SHELF_END,
  shelfBreak = 15,
): number {
  if (distance <= beachWidth) {
    // The beach falls from just under the land plate to just under the surface.
    return -dryBeachTop + (0.12 + dryBeachTop) * smoothstep(distance, 0, beachWidth)
  }
  return (
    0.12 +
    1.1 * smoothstep(distance, beachWidth, shelfBreak) +
    9.3 * smoothstep(distance, shelfBreak, shelfEnd)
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

/** 缺省海床配色（新西兰）：按水深着色，陆架上带一点斑块，不是一条干净的渐变。 */
export function coastSeaBedColour(
  depth: number,
  x: number,
  z: number,
  out: THREE.Color,
): THREE.Color {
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

/** 一片行进浪：夹在两个离岸距离之间。 */
export interface CoastSurfBand {
  near: number
  far: number
  strength: number
  /** 断成一段段的外圈破浪；否则是连续的岸线冲刷。 */
  patchy: boolean
}

/** 缺省两片浪（新西兰）：岸线冲刷 + 外圈破浪。 */
export const COAST_SEA_SURF_BANDS: readonly CoastSurfBand[] = [
  { near: 2, far: 19, strength: 1, patchy: false },
  { near: 19, far: 35, strength: 0.8, patchy: true },
]

export interface CoastSeaOptions {
  /** 着色器程序缓存键的前缀，每个主题一个（新西兰为 `'nz'`）。 */
  id: string
  /** 陆地板面的高度：干沙滩从它下方一点点开始往下落。 */
  groundY: number
  /** 水面高度。 */
  waterY: number
  field: CoastField
  /** 涟漪/反光衰减与海面方形边缘的中心（世界坐标 x, z）。 */
  centre: { x: number; z: number }
  /** 涟漪与反光从 `[0]` 半径开始淡出，到 `[1]` 消失。 */
  waveFade: readonly [number, number]
  /** 海面透明度在切比雪夫距离 `[0]..[1]` 之间淡到 0。 */
  surfaceEdge: readonly [number, number]
  shelfEnd?: number
  beachWidth?: number
  /** 海床与浪片的网格间距（世界单位），缺省 3。 */
  bedGrid?: number
  /** 离岸距离 → 水深。缺省 {@link coastShelfDepth}（按 `beachWidth`/`shelfEnd`）。 */
  depthAt?: (distance: number, dryBeachTop: number) => number
  /** 水深 → 海床顶点色。缺省 {@link coastSeaBedColour}。拿得到 x/z，可以按位置换色（内湾等）。 */
  bedColour?: (depth: number, x: number, z: number, out: THREE.Color) => THREE.Color
  /** 深海面在水面以下多深，缺省 10.6（略深于剖面的陆架尽头）。 */
  abyssDepth?: number
  abyssColour?: THREE.ColorRepresentation
  surfaceColour?: THREE.ColorRepresentation
  /** 深海面与海面的边长，缺省 5200。 */
  planeSize?: number
  surf?: readonly CoastSurfBand[]
  /**
   * 涟漪的空间频率倍数，缺省 1（新西兰）。小地图要调高：同样的波长放在小岛旁边，
   * 高光会变成一道道横跨浅台的大笔触。
   */
  rippleFrequency?: number
  /** 涟漪法线扰动与反光的强度倍数，缺省 1。 */
  rippleStrength?: number
  /** 海面粗糙度，缺省 0.34。越低高光越集中越亮。 */
  surfaceRoughness?: number
}

export interface CoastSea {
  root: THREE.Group
  update: (elapsedSeconds: number) => void
  dispose: () => void
}

interface SeaUniforms {
  seaTime: { value: number }
}

/** 解析后的选项：缺省值都已填好。 */
interface SeaSetup {
  id: string
  groundY: number
  waterY: number
  field: CoastField
  shelfEnd: number
  grid: number
  depthAt: (distance: number, dryBeachTop: number) => number
  bedColour: (depth: number, x: number, z: number, out: THREE.Color) => THREE.Color
}

/** Which grid cells of the field are near enough to a coast to need bed geometry. */
function forEachBedQuad(
  setup: SeaSetup,
  maxDistance: number,
  visit: (x0: number, z0: number, corners: readonly number[]) => void,
): void {
  const { field, grid } = setup
  // One sample in from the field's edge, where the interpolation still has neighbours.
  const columns = Math.ceil((field.width - 2 * field.step) / grid)
  const rows = Math.ceil((field.height - 2 * field.step) / grid)
  const x0 = field.x0 + field.step
  const z0 = field.z0 + field.step
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const xa = x0 + column * grid
      const za = z0 + row * grid
      const d00 = field.distanceAt(xa, za)
      const d10 = field.distanceAt(xa + grid, za)
      const d01 = field.distanceAt(xa, za + grid)
      const d11 = field.distanceAt(xa + grid, za + grid)
      const least = Math.min(d00, d10, d01, d11)
      const most = Math.max(d00, d10, d01, d11)
      // All land: the land plate covers it. All far: the abyss does.
      if (most <= 0 || least >= maxDistance) continue
      visit(xa, za, [d00, d10, d01, d11])
    }
  }
}

function createBed(setup: SeaSetup): THREE.Mesh {
  const { field, grid, shelfEnd, waterY } = setup
  const dryBeachTop = setup.groundY - 0.06 - waterY
  const positions: number[] = []
  const colors: number[] = []
  const colour = new THREE.Color()
  const vertex = (x: number, z: number, distance: number) => {
    const depth = setup.depthAt(Math.min(distance, shelfEnd + 1), dryBeachTop)
    positions.push(x, waterY - depth, z)
    setup.bedColour(depth, x, z, colour)
    colors.push(colour.r, colour.g, colour.b)
  }
  forEachBedQuad(setup, shelfEnd, (xa, za, [d00, d10, d01, d11]) => {
    const xb = xa + grid
    const zb = za + grid
    // Alternate the diagonal so the triangulation has no grain.
    if ((Math.round((xa - field.x0) / grid) + Math.round((za - field.z0) / grid)) % 2 === 0) {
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
function createSurf(setup: SeaSetup, uniforms: SeaUniforms, band: CoastSurfBand): THREE.Mesh {
  const { grid, shelfEnd, waterY } = setup
  const { near, far, strength, patchy } = band
  const dryBeachTop = setup.groundY - 0.06 - waterY
  const positions: number[] = []
  const coast: number[] = []
  const mask: number[] = []
  const push = (x: number, z: number, distance: number) => {
    const depth = setup.depthAt(Math.min(distance, shelfEnd + 1), dryBeachTop)
    // Follows the beach up the slope: a wash that stops at the waterline would
    // never reach the sand.
    positions.push(x, Math.max(waterY, waterY - depth) + 0.055, z)
    coast.push(distance)
    const inner = smoothstep(depth, -0.05, 0.4) * (1 - smoothstep(depth, 2.4, 5))
    const outer = smoothstep(depth, 0.8, 1.8) * (1 - smoothstep(depth, 4, 7))
    mask.push(patchy ? outer : inner)
  }
  forEachBedQuad(setup, far, (xa, za, [d00, d10, d01, d11]) => {
    if (Math.max(d00!, d10!, d01!, d11!) < near) return
    const xb = xa + grid
    const zb = za + grid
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
  // Every band number is a uniform, so the GLSL is the same for all themes; the id
  // only keeps each theme's programs apart in the renderer's cache.
  const cacheKey = `${setup.id}-surf-${patchy ? 'outer' : 'inner'}-v1`
  material.customProgramCacheKey = () => cacheKey
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = patchy ? '外圈破浪' : '岸线行进浪'
  mesh.userData.skipShadow = true
  mesh.renderOrder = 4
  return mesh
}

function createSurface(
  setup: SeaSetup,
  uniforms: SeaUniforms,
  options: CoastSeaOptions,
  planeSize: number,
): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(planeSize, planeSize)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({
    color: options.surfaceColour ?? 0x3a9fb4,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    roughness: options.surfaceRoughness ?? 0.34,
    metalness: 0.06,
  })
  // Map-specific numbers go in as uniforms rather than GLSL literals, so one program
  // serves any map and a new theme cannot collide with a stale cached program.
  const centre = new THREE.Vector2(options.centre.x, options.centre.z)
  const waveFade = new THREE.Vector2(options.waveFade[0], options.waveFade[1])
  const edgeFade = new THREE.Vector2(options.surfaceEdge[0], options.surfaceEdge[1])
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seaTime = uniforms.seaTime
    shader.uniforms.seaCentre = { value: centre }
    shader.uniforms.seaWaveFade = { value: waveFade }
    shader.uniforms.seaEdgeFade = { value: edgeFade }
    shader.uniforms.seaRipple = {
      value: new THREE.Vector2(options.rippleFrequency ?? 1, options.rippleStrength ?? 1),
    }
    shader.vertexShader = 'varying vec3 seaWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nseaWorld=(modelMatrix*vec4(position,1.)).xyz;',
    )
    shader.fragmentShader =
      'uniform float seaTime; uniform vec2 seaCentre; uniform vec2 seaWaveFade; uniform vec2 seaEdgeFade; uniform vec2 seaRipple; varying vec3 seaWorld;\n' +
      shader.fragmentShader
    // Ripples and glints fade out away from the map so the far sea reads as calm and
    // the pattern never shows its repeat.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      float localWave=1.-smoothstep(seaWaveFade.x,seaWaveFade.y,length(seaWorld.xz-seaCentre));
      vec2 rippleXZ=seaWorld.xz*seaRipple.x;
      normal=normalize(normal+localWave*seaRipple.y*vec3(
        sin(rippleXZ.x*.19+rippleXZ.y*.13+seaTime*.55)*.065
          +sin(rippleXZ.x*.48-rippleXZ.y*.29+seaTime*.31)*.022,
        cos(rippleXZ.y*.21-seaTime*.48)*.048,0.));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float localGlint=1.-smoothstep(seaWaveFade.x,seaWaveFade.y,length(seaWorld.xz-seaCentre));
      vec2 glintXZ=seaWorld.xz*seaRipple.x;
      float ripple=sin(glintXZ.x*.24+glintXZ.y*.11+sin(glintXZ.y*.07)*.7+seaTime*.7)
        *sin(glintXZ.y*.32+sin(glintXZ.x*.09)*.45-seaTime*.43);
      diffuseColor.rgb*=1.+localGlint*(-.01+.025*ripple);
      float glint=pow(max(0.,sin(glintXZ.x*.33+glintXZ.y*.42+seaTime*.62)
        *sin(glintXZ.y*.17-seaTime*.34)),8.);
      diffuseColor.rgb+=vec3(.07,.11,.1)*glint*localGlint*seaRipple.y;
      float facing=clamp(abs(normalize(cameraPosition-seaWorld).y),0.,1.);
      float grazing=pow(1.-facing,2.);
      float edge=1.-smoothstep(seaEdgeFade.x,seaEdgeFade.y,max(abs(seaWorld.x-seaCentre.x),abs(seaWorld.z-seaCentre.y)));
      diffuseColor.a=mix(.14,.46,grazing)*edge;`,
    )
  }
  const cacheKey = `${setup.id}-sea-surface-v1`
  material.customProgramCacheKey = () => cacheKey
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = setup.waterY
  mesh.renderOrder = 3
  mesh.name = '半透明海面'
  mesh.userData.skipShadow = true
  return mesh
}

export function createCoastSea(options: CoastSeaOptions): CoastSea {
  const shelfEnd = options.shelfEnd ?? COAST_SEA_SHELF_END
  const beachWidth = options.beachWidth ?? COAST_SEA_BEACH_WIDTH
  const setup: SeaSetup = {
    id: options.id,
    groundY: options.groundY,
    waterY: options.waterY,
    field: options.field,
    shelfEnd,
    grid: options.bedGrid ?? 3,
    depthAt:
      options.depthAt ??
      ((distance, dryBeachTop) => coastShelfDepth(distance, dryBeachTop, beachWidth, shelfEnd)),
    bedColour: options.bedColour ?? coastSeaBedColour,
  }
  const planeSize = options.planeSize ?? 5200
  const root = new THREE.Group()
  const uniforms: SeaUniforms = { seaTime: { value: 0 } }

  const abyssPlane = new THREE.PlaneGeometry(planeSize, planeSize)
  abyssPlane.rotateX(-Math.PI / 2)
  const abyss = new THREE.Mesh(
    abyssPlane,
    new THREE.MeshStandardMaterial({
      color: options.abyssColour ?? COLOURS.abyss,
      roughness: 0.94,
    }),
  )
  abyss.position.y = options.waterY - (options.abyssDepth ?? 10.6)
  abyss.name = '深海'
  abyss.userData.skipShadow = true
  abyss.receiveShadow = true

  root.add(
    abyss,
    createBed(setup),
    createSurface(setup, uniforms, options, planeSize),
    ...(options.surf ?? COAST_SEA_SURF_BANDS).map((band) => createSurf(setup, uniforms, band)),
  )
  return {
    root,
    update(elapsedSeconds) {
      uniforms.seaTime.value = elapsedSeconds
    },
    dispose() {
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        object.geometry.dispose()
        ;(object.material as THREE.Material).dispose()
      })
    },
  }
}
