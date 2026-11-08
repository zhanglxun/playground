import * as THREE from 'three'

import {
  createCoastField,
  createCoastSea,
  type CoastField,
  type CoastSea,
} from '../shared/coastSea'
import { containsPoint } from '../shared/polygonField'
import { smoothstep } from '../shared/proceduralMath'
import { GROUND_Y, islandAt } from './cliffFortressLand'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

/**
 * 崖岛要塞的海：共用的离岸距离海（`shared/coastSea.ts`），按概念图配三层水色——
 * 外海钴蓝、沿岸一圈青绿浅台、湾里玉绿。
 *
 * 和新西兰的两处不同：
 *
 * - **没有沙滩斜坡。** 新西兰的海床从陆地板面边缘起、先爬一段干沙滩再入水；崖岛的岸是
 *   崖，那段斜坡会从崖沿斜着铺出去、把崖面整个盖住。这里海床从一开始就在水下，
 *   崖面扫到 -3 深，穿过海床。
 * - **颜色按位置分区。** 水深只是离岸距离的函数，湾里和外岸同样的距离水深一样；
 *   湾的玉绿按到湾心的距离另外叠上去。
 *
 * 沙滩（R7）、礁石（R5）进来之后，只要改 `isLand` 就行：礁石算陆地，泡沫自己会绕它一圈。
 */

export const CLIFF_WATER_Y = CLIFF_LAYOUT.waterY

/** 陆架尽头：离岸超过这么远就是深海。 */
const SHELF_END = 44
/** 浅台的外缘：概念图里岸边那圈青绿色大约这么宽。 */
const SHELF_BREAK = 12

/** 离岸距离 → 水深。崖脚下就已经在水下 1.1，浅台缓降，过了台缘陡降到深海。 */
export function cliffSeaDepth(distance: number): number {
  return (
    1.1 +
    1.9 * smoothstep(distance, 0, SHELF_BREAK) +
    7.4 * smoothstep(distance, SHELF_BREAK - 2, SHELF_END)
  )
}

const BAY_CENTRE: readonly number[] = CLIFF_LAYOUT.bay.boatWaterCenter

/** 湾的"湾度"：湾心为 1，出了湾口为 0。椭圆按湾的实际形状拉长（沿 z）。 */
export function bayWeight(x: number, z: number): number {
  const dx = (x - BAY_CENTRE[0]!) / 14
  const dz = (z - (BAY_CENTRE[1]! + 2)) / 19
  return 1 - smoothstep(Math.hypot(dx, dz), 0.55, 1.15)
}

const COLOURS = {
  shoreRock: new THREE.Color(0x6f8a7c),
  turquoise: new THREE.Color(0x3fbfb4),
  shelf: new THREE.Color(0x2a9ab0),
  cobalt: new THREE.Color(0x1d5f9c),
  deep: new THREE.Color(0x174c86),
  jade: new THREE.Color(0x5fd3b8),
  reef: new THREE.Color(0x245f63),
}

/** 深海面的颜色必须等于海床在陆架尽头的颜色，否则两者交界处有一圈色阶。 */
export const CLIFF_ABYSS_COLOUR = COLOURS.deep

export function cliffSeaBedColour(
  depth: number,
  x: number,
  z: number,
  out: THREE.Color,
): THREE.Color {
  out.copy(COLOURS.shoreRock)
  out.lerp(COLOURS.turquoise, smoothstep(depth, 1.1, 1.6))
  out.lerp(COLOURS.shelf, smoothstep(depth, 2.2, 3.4))
  out.lerp(COLOURS.cobalt, smoothstep(depth, 3.6, 6.5))
  out.lerp(COLOURS.deep, smoothstep(depth, 7.5, 10.2))
  // 浅台上的暗礁斑：概念图的青绿浅台里满是深色礁斑（湾口一带最多）。两个频率叠加，
  // 大块成片、小块成点；只在浅台上，深水里不画。
  // 海床是 3 单位网格的逐顶点色：小块的波长必须远大于网格（这里约 16 单位），
  // 原来约 10 单位的波长每个波只落三个顶点，礁斑被插值成一块块深色菱形。
  const broad =
    0.5 + 0.5 * Math.sin(x * 0.19 + Math.sin(z * 0.13) * 1.7) * Math.sin(z * 0.21 - x * 0.08)
  const fine =
    0.5 + 0.5 * Math.sin(x * 0.38 + Math.sin(z * 0.29) * 1.3) * Math.sin(z * 0.36 - x * 0.13)
  const patch = Math.max(broad - 0.5, fine - 0.62) * 2.2
  const shelfBand = smoothstep(depth, 1.2, 1.7) * (1 - smoothstep(depth, 3.4, 5))
  out.lerp(COLOURS.reef, Math.min(0.8, Math.max(0, patch)) * shelfBand)
  // 湾里的玉绿压过上面所有层：湾是全岛最浅最亮的水。
  out.lerp(COLOURS.jade, bayWeight(x, z) * 0.85 * (1 - smoothstep(depth, 6, 9)))
  return out
}

/** 距离场范围：陆地四周各留陆架宽度再加 8 的海，不然海床在场边被截断。 */
const MARGIN = SHELF_END + 12
export const CLIFF_SEA_FIELD = {
  x0: -27 - MARGIN,
  z0: -117 - MARGIN,
  width: 92 + MARGIN * 2,
  height: 215 + MARGIN * 2,
}

/**
 * @param rocks 露出水面的礁石 `[x, z, 半径]`：在距离场里算陆地，泡沫与浅色会绕它们一圈。
 * @param beach 湾头沙滩的平面轮廓：也算陆地，冲刷带从水线起。
 */
export function createCliffSea(
  rocks: ReadonlyArray<readonly [number, number, number]> = [],
  beach: ReadonlyArray<readonly [number, number]> = [],
): CoastSea {
  // 礁石按 4 单位格子分桶，采样时只查所在格与邻格。
  const buckets = new Map<string, Array<readonly [number, number, number]>>()
  const key = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`
  for (const rock of rocks) {
    const k = key(rock[0], rock[1])
    if (!buckets.has(k)) buckets.set(k, [])
    buckets.get(k)!.push(rock)
  }
  const onRock = (x: number, z: number) => {
    const cx = Math.floor(x / 4),
      cz = Math.floor(z / 4)
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (const [rx, rz, r] of buckets.get(`${cx + dx},${cz + dz}`) ?? [])
          if (Math.hypot(x - rx, z - rz) < r) return true
    return false
  }
  const field = createCoastField({
    // 沙滩也算陆地：冲刷带从水线起，而不是从坡脚起。
    isLand: (x, z) =>
      islandAt(x, z) !== undefined ||
      onRock(x, z) ||
      (beach.length > 2 && containsPoint(x, z, beach)),
    ...CLIFF_SEA_FIELD,
  })
  const sea = createCoastSea({
    id: 'cliff',
    groundY: GROUND_Y,
    waterY: CLIFF_WATER_Y,
    field,
    centre: { x: 10, z: -10 },
    waveFade: [160, 360],
    surfaceEdge: [900, 1400],
    shelfEnd: SHELF_END,
    depthAt: cliffSeaDepth,
    bedColour: cliffSeaBedColour,
    abyssDepth: cliffSeaDepth(SHELF_END) + 0.2,
    abyssColour: CLIFF_ABYSS_COLOUR,
    surfaceColour: 0x3f9ab4,
    planeSize: 3400,
    // 岛只有两百多单位长：新西兰那套涟漪波长 13～33，在这里是一道道横跨浅台的高光笔触。
    rippleFrequency: 3.2,
    rippleStrength: 0.55,
    surfaceRoughness: 0.5,
    // 共用的冲刷带不用：它把离岸距离写在 3 单位网格的顶点上、按三角形线性插值，
    // 窄浪顶在每条三角边上折一下，读成菱形/三角斜切块；碎沫又是世界坐标里的整齐
    // 正弦条纹（百叶窗）。崖岛自己画一层，见 `createCliffSurf`。
    surf: [],
  })
  const surf = createCliffSurf(field)
  sea.root.add(surf.mesh)
  sea.root.userData.sceneElementId = 'cliff-water'
  sea.root.name = '深海、浅台与湾'
  return {
    root: sea.root,
    update(elapsedSeconds) {
      sea.update(elapsedSeconds)
      surf.time.value = elapsedSeconds
    },
    dispose() {
      sea.dispose()
      surf.dispose()
    },
  }
}

/** 冲刷带画到离岸这么远；再往外交给迎浪浪脊（`cliffFortressSwell.ts`）。 */
export const CLIFF_SURF_FAR = 9
/** 距离贴图的量程：0～16 编进一个字节，精度 1/16。 */
const SURF_FIELD_RANGE = 16
/** 冲刷带承载网格的边长。网格只负责"盖住"，距离在片元里查贴图，网格粗细不影响形状。 */
const SURF_GRID = 4

/**
 * 把离岸距离场烘成一张贴图：每个场采样一个纹素，纹素中心正好落在场采样点上，
 * 所以 `uv = (世界xz - 场原点) / 场尺寸`。GPU 双线性插值后，等距线在 1 单位的尺度上
 * 是连续光滑的，不再随承载网格的三角形折弯。
 */
export function bakeCoastDistanceTexture(field: CoastField): THREE.DataTexture {
  const columns = Math.round(field.width / field.step)
  const rows = Math.round(field.height / field.step)
  const data = new Uint8Array(columns * rows * 4)
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const d = field.distanceAt(
        field.x0 + (i + 0.5) * field.step,
        field.z0 + (j + 0.5) * field.step,
      )
      const value = Math.round(
        (Math.min(Math.max(d, 0), SURF_FIELD_RANGE) / SURF_FIELD_RANGE) * 255,
      )
      data.fill(value, (j * columns + i) * 4, (j * columns + i) * 4 + 3)
      data[(j * columns + i) * 4 + 3] = 255
    }
  const texture = new THREE.DataTexture(data, columns, rows, THREE.RGBAFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping
  texture.needsUpdate = true
  return texture
}

/** 承载冲刷带的平面网格：只铺离岸 `CLIFF_SURF_FAR` 以内（加一格余量）的格子，顶点共用。 */
export function buildSurfSheet(field: CoastField): THREE.BufferGeometry {
  const columns = Math.ceil(field.width / SURF_GRID)
  const rows = Math.ceil(field.height / SURF_GRID)
  const positions: number[] = []
  const indices: number[] = []
  const vertexAt = new Map<number, number>()
  const vertex = (i: number, j: number) => {
    const key = j * (columns + 1) + i
    let index = vertexAt.get(key)
    if (index === undefined) {
      index = positions.length / 3
      positions.push(field.x0 + i * SURF_GRID, CLIFF_WATER_Y + 0.055, field.z0 + j * SURF_GRID)
      vertexAt.set(key, index)
    }
    return index
  }
  const reach = CLIFF_SURF_FAR + SURF_GRID * Math.SQRT2
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const xa = field.x0 + i * SURF_GRID,
        za = field.z0 + j * SURF_GRID
      const corners = [
        field.distanceAt(xa, za),
        field.distanceAt(xa + SURF_GRID, za),
        field.distanceAt(xa, za + SURF_GRID),
        field.distanceAt(xa + SURF_GRID, za + SURF_GRID),
        field.distanceAt(xa + SURF_GRID / 2, za + SURF_GRID / 2),
      ]
      // 全在陆上（陆地板面盖着）或全在冲刷带以外：不铺。
      if (Math.max(...corners) <= 0 || Math.min(...corners) >= reach) continue
      const a = vertex(i, j),
        b = vertex(i + 1, j),
        c = vertex(i, j + 1),
        d = vertex(i + 1, j + 1)
      indices.push(a, c, d, a, d, b)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      Array.from({ length: positions.length / 3 }, () => [0, 1, 0]).flat(),
      3,
    ),
  )
  geometry.setIndex(indices)
  return geometry
}

/**
 * 崖脚的白沫与涌岸浪。
 *
 * - **贴岸白沫带**：宽度按岸段（低频噪声）在 0.7～2.4 之间起伏，每道浪到岸时涌宽、
 *   之后慢慢退回；外缘被细噪声扭曲后柔和渐隐，内部是一团团花边而不是实心白条。
 * - **涌岸浪**：一道浪峰沿等距线从离岸 7.5 推到崖脚，相位按岸段错开（相邻岸段不同时到）；
 *   浪峰的宽窄、亮度、断续都由噪声决定，背后拖一截碎沫。
 * - 噪声全是值噪声，每层坐标都转过一个角度，格点不会沿世界轴排成菱形；不用任何
 *   周期正弦当纹理，不出整齐条纹。
 */
function createCliffSurf(field: CoastField): {
  mesh: THREE.Mesh
  time: { value: number }
  dispose: () => void
} {
  const texture = bakeCoastDistanceTexture(field)
  const geometry = buildSurfSheet(field)
  const time = { value: 0 }
  const rect = new THREE.Vector4(field.x0, field.z0, field.width, field.height)
  const material = new THREE.MeshStandardMaterial({
    color: 0xf1faf0,
    roughness: 1,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seaTime = time
    shader.uniforms.foamField = { value: texture }
    shader.uniforms.foamRect = { value: rect }
    shader.uniforms.foamRange = { value: SURF_FIELD_RANGE }
    shader.uniforms.foamFar = { value: CLIFF_SURF_FAR }
    shader.vertexShader =
      'varying vec2 foamWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfoamWorld=(modelMatrix*vec4(position,1.)).xz;',
      )
    shader.fragmentShader =
      `uniform float seaTime; uniform sampler2D foamField; uniform vec4 foamRect;
      uniform float foamRange; uniform float foamFar; varying vec2 foamWorld;
      float foamHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float foamNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
        return mix(mix(foamHash(i),foamHash(i+vec2(1,0)),f.x),mix(foamHash(i+vec2(0,1)),foamHash(i+vec2(1,1)),f.x),f.y);}
      const mat2 foamTurn=mat2(.8,.6,-.6,.8);
      float foamFbm(vec2 p){float a=0.,w=.5;for(int k=0;k<3;k++){p=foamTurn*p*2.03+vec2(1.7,9.2);a+=w*foamNoise(p);w*=.5;}return a/.875;}
      ` + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 fw=foamTurn*foamWorld;
      float d=texture2D(foamField,(foamWorld-foamRect.xy)/foamRect.zw).r*foamRange;
      // 岸段：16 单位尺度的低频噪声，决定这一段的白沫宽窄与浪到岸的先后。
      float reach=foamNoise(fw*.065+vec2(seaTime*.006,0.));
      // 细节：慢慢漂移的碎沫纹理，同时扭曲距离，让白沫外缘不是岸线的平移。
      float lace=foamFbm(fw*.42+vec2(seaTime*.05,-seaTime*.035));
      float dw=d+(lace-.5)*1.6;
      float phase=fract(seaTime/9.+reach*1.3);
      // 到岸后的涌：浪到崖脚（phase≈.9）后白沫迅速涌宽，再在大半个周期里慢慢退回。
      float surge=fract(phase+.1);
      surge=smoothstep(0.,.12,surge)*(1.-smoothstep(.12,.75,surge));
      float width=mix(.7,2.4,reach)+surge*1.3;
      float shore=1.-smoothstep(width*.3,width,dw);
      float holes=smoothstep(.2,.65,lace+.35*(1.-smoothstep(0.,width,d)));
      float shoreFoam=shore*mix(.35,1.,holes);
      // 涌岸浪：浪峰沿等距线推进，宽窄、亮度、断续都随噪声。
      float front=mix(7.5,.4,phase);
      float crestWidth=mix(.22,.6,foamNoise(fw*.17+vec2(3.7,-1.3)));
      float crest=exp(-pow((dw-front)/crestWidth,2.));
      float trail=exp(-pow((dw-front-1.1)/1.2,2.))*smoothstep(.3,.75,lace);
      float runs=smoothstep(.25,.7,foamNoise(fw*.2+vec2(seaTime*.03,7.1)));
      float life=smoothstep(0.,.18,phase)*(1.-smoothstep(.88,1.,phase));
      float fronts=(crest*.85+trail*.45)*runs*life*(.45+.55*phase);
      float fade=1.-smoothstep(foamFar-3.,foamFar,d);
      diffuseColor.a*=clamp(max(shoreFoam*.95,fronts),0.,1.)*fade;
      if(diffuseColor.a<.008)discard;`,
    )
  }
  material.customProgramCacheKey = () => 'cliff-surf-v2'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '岸线行进浪'
  mesh.userData.skipShadow = true
  mesh.renderOrder = 4
  return {
    mesh,
    time,
    dispose() {
      texture.dispose()
    },
  }
}
