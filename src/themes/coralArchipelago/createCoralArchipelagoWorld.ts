import * as THREE from 'three'
import type { WorldDefinition, WorldRuntime } from '../types'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { random } from '../coralCove/coveGeometry'
import {
  DEEP_FLOOR,
  archipelagoHeight,
  shorePerimeter,
  shorePoint,
  type ArchipelagoLayout,
} from './archipelagoGeometry'
import { attachBoatNavigation } from '../shared/boatNavigation'
import { buildBoat } from '../coralCove/coveAssets'
import { createCoveWaterEffects } from '../coralCove/coveWaterEffects'
import { attachBoatFishing } from '../shared/boatFishing'
import { createAngler, type Angler } from './fishing/angler'
import { createArchipelagoEcology } from './archipelagoEcology'
import { createReefLife } from './fishing/reefLife'
import { treasureSpots } from './fishing/fishingTreasures'
import { groundSites, groundSpotCandidates } from './fishing/fishingGrounds'
import { createGroundScenery } from './fishing/groundScenery'
import { archipelagoFerries, ferryPose } from './archipelagoFerry'
import { FishingSession } from './fishing/fishingSession'
import { fishingSpotCandidates, seededRandom } from './fishing/fishingSpots'
import { createFishingVisuals } from './fishing/fishingVisuals'
import { buildIslandScenery, floatingPropOrigins } from './archipelagoScenery'
import { createCoveFloatingProps } from '../coralCove/coveFloatingProps'

const FISHING_SEED = 20261027
import {
  ARCHIPELAGO_CRUISE,
  CRUISE_SPEED,
  createArchipelagoNavigation,
} from './archipelagoNavigation'

/** 海床网格覆盖范围（±），外面接一圈平坦裙边到地平线。 */
const EXTENT = 144
/** 深海粗格边长；浅滩与岛所在的格子再细分 `REFINE` 倍。 */
const COARSE = 2.4
const REFINE = 3
/** 比这浅的海床一律细分；更深处只在粗格偏离超过 `CURVE_TOLERANCE` 时细分。 */
const SHALLOW_DETAIL = 2.2
const CURVE_TOLERANCE = 0.1
const SKIRT = 1500

/** 海床配色：沙岸 → 亮青沙晕 → 绿松石礁坪 → 断崖 → nowsome 深青。 */
const DRY_SAND = new THREE.Color(0xf1d89d)
const WET_SAND = new THREE.Color(0xb5a477)
const HALO = new THREE.Color(0x6fd8c6)
const REEF_FLAT = new THREE.Color(0x2b9ea6)
const DROP = new THREE.Color(0x10718a)
const DEEP = new THREE.Color(0x0a5f7c)
const UP = new THREE.Vector3(0, 1, 0)

export function seabedColor(y: number, target = new THREE.Color()): THREE.Color {
  if (y > 0) return target.copy(WET_SAND).lerp(DRY_SAND, THREE.MathUtils.smoothstep(y, 0.12, 0.75))
  const depth = -y
  return (
    target
      .copy(WET_SAND)
      .lerp(HALO, THREE.MathUtils.smoothstep(depth, 0, 1.3))
      .lerp(REEF_FLAT, THREE.MathUtils.smoothstep(depth, 1, 3.4))
      // 柔和外沿（同珊瑚秘湾 0.7～5.8 的长渐变）：三段颜色互相叠开，坡上没有一条色线。
      .lerp(DROP, THREE.MathUtils.smoothstep(depth, 2.6, 5.4))
      .lerp(DEEP, THREE.MathUtils.smoothstep(depth, 4.4, 6.9))
  )
}

/**
 * 自适应海床网格的拓扑与高度——纯数据，便于单测检查缝隙。
 *
 * 粗格里只要有一点不是平坦深海就细分；细格与粗格交界边上的细分顶点按两端
 * 角点线性插值，与相邻粗格的那条边完全重合，不会留 T 形裂缝。
 */
export function buildSeabedMesh(height: (x: number, z: number) => number) {
  const cells = Math.round((EXTENT * 2) / COARSE)
  const fine = COARSE / REFINE
  const lattice = cells * REFINE
  const refined = new Uint8Array(cells * cells)
  for (let cz = 0; cz < cells; cz++) {
    for (let cx = 0; cx < cells; cx++) {
      // 只有粗格跟不住的地方才细分：浅水（岸线、焦散、礁斑要细），或者格子中部
      // 明显偏离四角双线性插值的地方。柔和外沿那道缓坡几乎是平面，粗格就够。
      const x0 = -EXTENT + cx * COARSE,
        z0 = -EXTENT + cz * COARSE
      const corners = [
        height(x0, z0),
        height(x0 + COARSE, z0),
        height(x0, z0 + COARSE),
        height(x0 + COARSE, z0 + COARSE),
      ]
      let detailed = false
      for (let sz = 0; sz <= 2 && !detailed; sz++) {
        for (let sx = 0; sx <= 2 && !detailed; sx++) {
          const u = sx / 2,
            v = sz / 2
          const y = height(x0 + u * COARSE, z0 + v * COARSE)
          const bilinear =
            corners[0]! * (1 - u) * (1 - v) +
            corners[1]! * u * (1 - v) +
            corners[2]! * (1 - u) * v +
            corners[3]! * u * v
          if (y > -SHALLOW_DETAIL || Math.abs(y - bilinear) > CURVE_TOLERANCE) detailed = true
        }
      }
      refined[cz * cells + cx] = detailed ? 1 : 0
    }
  }
  const isRefined = (cx: number, cz: number) =>
    cx >= 0 && cz >= 0 && cx < cells && cz < cells && refined[cz * cells + cx] === 1

  const positions: number[] = []
  const indices: number[] = []
  const vertexIndex = new Map<number, number>()
  const latticeHeight = (ix: number, iz: number): number => {
    const x = -EXTENT + ix * fine,
      z = -EXTENT + iz * fine
    const onX = ix % REFINE === 0,
      onZ = iz % REFINE === 0
    if (onX && onZ) return height(x, z)
    // 落在粗格边上的细分点：只要边的任一侧是粗格，就贴着粗格那条直边。
    if (onZ) {
      const cx = Math.floor(ix / REFINE),
        cz = iz / REFINE
      if (!isRefined(cx, cz - 1) || !isRefined(cx, cz)) {
        const t = (ix % REFINE) / REFINE
        return THREE.MathUtils.lerp(
          height(-EXTENT + cx * COARSE, z),
          height(-EXTENT + (cx + 1) * COARSE, z),
          t,
        )
      }
    }
    if (onX) {
      const cx = ix / REFINE,
        cz = Math.floor(iz / REFINE)
      if (!isRefined(cx - 1, cz) || !isRefined(cx, cz)) {
        const t = (iz % REFINE) / REFINE
        return THREE.MathUtils.lerp(
          height(x, -EXTENT + cz * COARSE),
          height(x, -EXTENT + (cz + 1) * COARSE),
          t,
        )
      }
    }
    return height(x, z)
  }
  const vertex = (ix: number, iz: number): number => {
    const key = iz * (lattice + 1) + ix
    let index = vertexIndex.get(key)
    if (index === undefined) {
      index = positions.length / 3
      positions.push(-EXTENT + ix * fine, latticeHeight(ix, iz), -EXTENT + iz * fine)
      vertexIndex.set(key, index)
    }
    return index
  }
  const quad = (x0: number, z0: number, x1: number, z1: number, parity: number) => {
    const a = vertex(x0, z0),
      b = vertex(x1, z0),
      c = vertex(x0, z1),
      d = vertex(x1, z1)
    // 交替对角线，避免一眼可见的同向斜纹（与珊瑚秘湾一致）。
    if (parity % 2) indices.push(a, c, d, a, d, b)
    else indices.push(a, c, b, b, c, d)
  }
  for (let cz = 0; cz < cells; cz++) {
    for (let cx = 0; cx < cells; cx++) {
      const ox = cx * REFINE,
        oz = cz * REFINE
      if (!isRefined(cx, cz)) {
        quad(ox, oz, ox + REFINE, oz + REFINE, cx + cz)
        continue
      }
      for (let j = 0; j < REFINE; j++)
        for (let i = 0; i < REFINE; i++)
          quad(ox + i, oz + j, ox + i + 1, oz + j + 1, ox + i + oz + j)
    }
  }
  // 平坦裙边：网格外缘全在 DEEP_FLOOR 上，四块大三角带直接拼到地平线。
  const ring = [
    [-EXTENT, -EXTENT],
    [EXTENT, -EXTENT],
    [EXTENT, EXTENT],
    [-EXTENT, EXTENT],
  ]
  const outer = ring.map(([x, z]) => [Math.sign(x!) * SKIRT, Math.sign(z!) * SKIRT])
  const base = positions.length / 3
  for (const [x, z] of [...ring, ...outer]) positions.push(x!, DEEP_FLOOR, z!)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    // 逆时针朝上：反过来会被背面剔除，露出背景色，画面上出现一个方框。
    indices.push(base + i, base + j, base + 4 + i, base + j, base + 4 + j, base + 4 + i)
  }
  return { positions, indices, refinedCells: refined.reduce((n, v) => n + v, 0), cells }
}

function createSeabed(
  ctx: LowPolyModelContext,
  layout: ArchipelagoLayout,
  time: { value: number },
): THREE.Mesh {
  const { positions, indices } = buildSeabedMesh((x, z) => archipelagoHeight(layout, x, z))
  const geometry = ctx.geometry(new THREE.BufferGeometry())
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  const colors: number[] = []
  const color = new THREE.Color()
  for (let i = 0; i < positions.length / 3; i++) {
    seabedColor(positions[i * 3 + 1]!, color).multiplyScalar(0.98 + random(i) * 0.04)
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  // 水下深处一律朝上的法线：正交俯视里受光的崖壁和崖下的暗边会把浅滩读成一块
  // 抬起来的台子。参考视频里的深浅分界只有颜色，没有厚度——深度只靠顶点色表达。
  const normals = geometry.attributes.normal!
  for (let i = 0; i < normals.count; i++) {
    const y = positions[i * 3 + 1]!
    const flatten = THREE.MathUtils.smoothstep(-y, 1.6, 2.8)
    if (flatten <= 0) continue
    const n = new THREE.Vector3().fromBufferAttribute(normals, i).lerp(UP, flatten).normalize()
    normals.setXYZ(i, n.x, n.y, n.z)
  }
  const material = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
  )
  // 着色器沿用珊瑚秘湾海床（焦散 / 沙粒 / 湿沙带），焦散强一档：参考视频 8/9
  // 的浅滩是清楚的网格光纹，而不是珊瑚秘湾那种若有若无的温和焦散。
  material.onBeforeCompile = (shader) => {
    shader.uniforms.coveTime = time
    shader.vertexShader = 'varying vec3 coveWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ncoveWorld=(modelMatrix*vec4(position,1.0)).xyz;',
    )
    shader.fragmentShader =
      'uniform float coveTime; varying vec3 coveWorld;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 q=coveWorld.xz*1.6;
      q += vec2(sin(q.y*.67+coveTime*.4),cos(q.x*.6-coveTime*.3))*.65;
      float cells=abs(sin(q.x+sin(q.y*.7))+sin(q.y+cos(q.x*.6)));
      float caustic=pow(1.0-smoothstep(.02,.2,cells),2.0);
      float underwater=(1.0-smoothstep(-.08,.08,coveWorld.y))*(1.0-smoothstep(2.4,4.2,-coveWorld.y));
      diffuseColor.rgb += vec3(.07,.1,.085)*caustic*underwater;
      float sandGrain=fract(sin(dot(coveWorld.xz,vec2(127.1,311.7)))*43758.5453);
      float sandMask=smoothstep(-.15,.15,coveWorld.y);
      diffuseColor.rgb *= 1.0+(sandGrain-.5)*.045*sandMask;
      float wetBand=smoothstep(-.06,.06,coveWorld.y)*(1.0-smoothstep(.15,.55,coveWorld.y));
      float wash=.5+.5*sin(coveTime*1.14+coveWorld.x*.15+coveWorld.z*.12);
      diffuseColor.rgb *= 1.0-wetBand*wash*.075;
    `,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor=mix(.48,1.0,smoothstep(.05,.65,abs(coveWorld.y)));`,
    )
  }
  material.customProgramCacheKey = () => 'coral-archipelago-seabed-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.userData.sceneElementId = 'archipelago-seabed'
  mesh.name = 'Archipelago seabed: sand halos, reef flats, drop-off, deep teal'
  return mesh
}

/** 单层透明水面，参数与珊瑚秘湾一致——海色由海床决定，水面只负责微光与法线扰动。 */
function createWater(ctx: LowPolyModelContext, time: { value: number }): THREE.Mesh {
  const geometry = ctx.geometry(new THREE.PlaneGeometry(SKIRT * 2, SKIRT * 2))
  geometry.rotateX(-Math.PI / 2)
  const material = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0x399eae,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      roughness: 0.45,
      metalness: 0.06,
    }),
  )
  material.onBeforeCompile = (shader) => {
    shader.uniforms.coveTime = time
    shader.vertexShader = 'varying vec3 coveWorld;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ncoveWorld=(modelMatrix*vec4(position,1.0)).xyz;',
    )
    shader.fragmentShader =
      'uniform float coveTime; varying vec3 coveWorld;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      normal = normalize(normal + vec3(sin(coveWorld.x*.72+coveWorld.z*.5+coveTime*.7)*.055,
        cos(coveWorld.z*.65-coveTime*.6)*.045,0.0));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float glint=pow(max(0.0,sin(coveWorld.x*2.0+coveWorld.z*3.0+coveTime)*sin(coveWorld.z*.9-coveTime*.5)),16.0);
      diffuseColor.rgb += glint*.06;`,
    )
  }
  material.customProgramCacheKey = () => 'coral-archipelago-water-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = 0.02
  mesh.renderOrder = 3
  mesh.userData.sceneElementId = 'archipelago-water'
  mesh.name = 'Single transparent sea surface'
  return mesh
}

/** 珊瑚秘湾岸浪带：每座岛一圈；纹理沿岸按珊瑚秘湾主岛的周长重复，浪的疏密一致。 */
const COVE_PERIMETER = 66
function createFoam(
  ctx: LowPolyModelContext,
  layout: ArchipelagoLayout,
  time: { value: number },
): THREE.Mesh {
  const p: number[] = [],
    uv: number[] = [],
    index: number[] = []
  const across = 4
  for (const island of layout.islands) {
    const perimeter = shorePerimeter(island)
    const repeats = Math.max(1, Math.round(perimeter / COVE_PERIMETER))
    // 每单位岸线 3.5 段（约 0.29 一段）已经顺滑；原来 5 段占了 2 万面，
    // 钓点鱼群、渡轮尾浪加进来后整场要压回 35 万面以内（2026-10-28）。
    const segments = Math.max(160, Math.round(perimeter * 3.5))
    const start = p.length / 3
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2
      for (let edge = 0; edge <= across; edge++) {
        const point = shorePoint(island, a, -0.9 + (edge / across) * 3.5)
        p.push(
          point[0],
          Math.max(0, archipelagoHeight(layout, point[0], point[1])) + 0.045,
          point[1],
        )
        uv.push((i / segments) * repeats, edge / across)
      }
      if (i < segments) {
        for (let edge = 0; edge < across; edge++) {
          const j = start + i * (across + 1) + edge,
            k = j + across + 1
          index.push(j, j + 1, k, j + 1, k + 1, k)
        }
      }
    }
  }
  const g = ctx.geometry(new THREE.BufferGeometry())
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  const m = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xf8fcf8,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  m.onBeforeCompile = (shader) => {
    shader.uniforms.coveTime = time
    shader.vertexShader = 'varying vec2 foamUv;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nfoamUv=uv;',
    )
    shader.fragmentShader = 'uniform float coveTime; varying vec2 foamUv;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float shore=foamUv.x*6.2831853;
      float progress=fract(coveTime/5.5+sin(shore*3.0)*.075);
      float front=.94-progress*.96+sin(shore*21.0+coveTime*.35)*.018;
      float distanceToFront=foamUv.y-front;
      float crest=exp(-pow(distanceToFront/.034,2.0));
      float lace=exp(-pow((distanceToFront-.045)/.07,2.0));
      float grain=fract(sin(dot(floor(vec2(foamUv.x*1800.0,foamUv.y*130.0)),vec2(127.1,311.7)))*43758.5453);
      float broken=smoothstep(-.6,.5,sin(shore*19.0)+sin(shore*37.0+coveTime*.25));
      float envelope=smoothstep(0.0,.12,progress)*(1.0-smoothstep(.7,1.0,progress));
      float second=exp(-pow((foamUv.y-fract(front+.43))/.012,2.0))*.22;
      diffuseColor.a *= envelope*(crest+.7*lace*grain+second)*(.4+.6*broken);`,
    )
  }
  m.customProgramCacheKey = () => 'coral-archipelago-foam-v1'
  const mesh = new THREE.Mesh(g, m)
  mesh.renderOrder = 4
  mesh.userData.sceneElementId = 'archipelago-foam'
  return mesh
}

/**
 * 地形、水与岸浪，加一艘可驾驶的小艇；每座岛一个地标组（位置即岛心），布景装在组里，
 * 全部取自珊瑚秘湾（规划方案 §3 风格底线，见 `archipelagoScenery.ts`）。
 *
 * 小艇与尾迹是珊瑚秘湾原件（`buildBoat` / `createCoveWaterEffects`）。玩家没接管时
 * （编辑器、预览、`Game` 绑定之前）沿巡游环线按确定性时间行驶；`Game` 绑定后由共用
 * 航行模型驱动。
 */
/**
 * 小艇和渡轮共用的放大倍数：珊瑚秘湾原件在群岛的画幅里太小；钓鱼小艇（连同船上的
 * 钓鱼人）和渡轮一样大（2026-10-28 用户：「钓鱼船明显比渡轮小」）。
 */
const BOAT_SCALE = 1.8

export function createCoralArchipelagoWorld(layout: ArchipelagoLayout) {
  return (definition: Readonly<WorldDefinition>): WorldRuntime => {
    const ctx = new LowPolyModelContext((x, z) => archipelagoHeight(layout, x, z)),
      root = new THREE.Group(),
      time = { value: 0 }
    root.name = `Coral Archipelago · ${layout.id}`
    root.add(createSeabed(ctx, layout, time), createWater(ctx, time), createFoam(ctx, layout, time))
    const navigation = createArchipelagoNavigation(layout)
    attachBoatNavigation(root, navigation)
    // 钓鱼会话：`Game` 用真实时间推进它；画面每帧读它的钓点与浮标。
    // 固定种子：预览与截图每次一样，开局的钓点位置也稳定。
    const fishing = new FishingSession(
      [...fishingSpotCandidates(layout), ...groundSpotCandidates(layout)],
      seededRandom(FISHING_SEED),
      (x, z) => archipelagoHeight(layout, x, z) < -0.1,
    )
    // 漂流瓶指向的宝物点（规划 1.13.0 T6a）：五座布景岛边各一处。
    fishing.treasureSpots = treasureSpots(layout)
    fishing.groundSites = groundSites(layout)
    fishing.mapIslands = layout.islands.map((island) => ({
      x: island.center[0],
      z: island.center[1],
      r: island.radius,
    }))
    attachBoatFishing(root, fishing)
    const fishingVisuals = createFishingVisuals(ctx, root, fishing, time)
    const ecology = createArchipelagoEcology(ctx, root, layout)
    const reefLife = createReefLife(ctx, root, layout)
    // 钓场的布景（沉船礁等）：钓场开放以后才显示，没开放时隐藏、不占预算。
    const groundScenery = createGroundScenery(
      ctx,
      root,
      fishing.groundSites,
      (x, z) => archipelagoHeight(layout, x, z),
      (ground) => fishing.openGrounds.some((open) => open.id === ground),
    )
    let boatPose = ARCHIPELAGO_CRUISE.poseAt(0, CRUISE_SPEED)
    // 玩家的小艇：尾浪保持原样，只是老白沫（3 秒以后）每个采样少两片，碎片少一条边。
    const effects = createCoveWaterEffects(ctx, root, {
      heightAt: (x, z) => archipelagoHeight(layout, x, z),
      scale: BOAT_SCALE,
      foamSides: 6,
      thinAfter: 3,
    })
    const updates: ((t: number) => void)[] = []
    let angler: Angler | undefined
    for (const placement of definition.landmarks) {
      const group = new THREE.Group()
      group.name = placement.id
      group.userData.sceneElementId = placement.id
      group.position.set(...placement.position)
      group.rotation.y = placement.rotationY ?? 0
      group.scale.setScalar(placement.scale ?? 1)
      root.add(group)
      if (buildIslandScenery(ctx, group, layout)) continue
      if (placement.id !== 'archipelago-boat') continue
      const boat = new THREE.Group()
      boat.name = 'Motorboat'
      boat.scale.setScalar(BOAT_SCALE)
      group.add(boat)
      const updateFlag = buildBoat(ctx, boat)
      angler = createAngler(ctx, boat)
      const local = new THREE.Vector3()
      updates.push((t) => {
        const pose = navigation.active
          ? navigation.pose
          : ARCHIPELAGO_CRUISE.poseAt(t, CRUISE_SPEED)
        updateFlag(t, pose.speed, pose.heading)
        // 航行坐标是世界坐标；地标组可能被编辑器挪动，换回组内局部坐标。
        group.updateMatrixWorld(true)
        boat.position.copy(
          group.worldToLocal(local.set(pose.x, 0.045 + Math.sin(t * 1.7) * 0.025, pose.z)),
        )
        boat.rotation.set(
          Math.sin(t) * 0.02,
          pose.heading - group.rotation.y,
          Math.sin(t * 0.8) * 0.025,
        )
        effects.update(t, pose)
        boatPose = pose
      })
    }
    // 渡轮：珊瑚秘湾小艇放大 1.8 倍，加四根深木柱撑一个橙瓦遮阳棚（小屋屋瓦的两种橙），
    // 在建造岛码头和礁石滩、瞭望岛码头之间往返（游客坐它过海，见 `archipelagoFerry.ts`）。
    for (const ferry of archipelagoFerries(layout)) {
      const vessel = new THREE.Group()
      vessel.name = `Ferry · ${ferry.island}`
      root.add(vessel)
      const hull = new THREE.Group()
      hull.scale.setScalar(BOAT_SCALE)
      vessel.add(hull)
      const updatePennant = buildBoat(ctx, hull)
      for (const x of [-0.42, 0.42])
        for (const z of [-0.55, 0.55])
          ctx.add(hull, ctx.box, 0x785039, [x, 0.72, z], [0.06, 0.66, 0.06])
      for (let i = 0; i < 5; i++)
        ctx.add(
          hull,
          ctx.box,
          i % 2 ? 0xd7974b : 0xc17b36,
          [0, 1.08, -0.68 + i * 0.34],
          [1.08, 0.07, 0.36],
        )
      // 尾浪和船头浪：和小艇同一套（`createCoveWaterEffects`），按船身放大 1.8 倍。
      // 渡轮离玩家远、航线固定：尾浪每个采样 4 片、船头水花 32 颗（规划 1.14.0 N0b 省面数）。
      const wake = createCoveWaterEffects(ctx, root, {
        heightAt: (x, z) => archipelagoHeight(layout, x, z),
        scale: BOAT_SCALE,
        foamSides: 6,
        thinAfter: 3,
        discsPerSample: 4,
        sprayDrops: 32,
      })
      let heading = ferryPose(ferry, 0).heading,
        lastT = 0
      updates.push((t) => {
        const pose = ferryPose(ferry, t)
        // 航线是几段折线：船头在拐点上慢慢转过去，不一下子掉头。
        const dt = Math.min(0.1, Math.max(0, t - lastT))
        lastT = t
        const turn = Math.atan2(Math.sin(pose.heading - heading), Math.cos(pose.heading - heading))
        heading = dt > 0 ? heading + turn * (1 - Math.exp(-dt * 2.5)) : pose.heading
        vessel.position.set(pose.x, 0.045 + Math.sin(t * 1.5 + ferry.length) * 0.03, pose.z)
        vessel.rotation.set(
          Math.sin(t * 0.9) * 0.015,
          heading,
          Math.sin(t * 0.7) * 0.02 - turn * 0.06,
        )
        updatePennant(t, pose.speed, heading)
        wake.update(t, { x: pose.x, z: pose.z, heading, speed: pose.speed })
      })
    }
    const floating = createCoveFloatingProps(ctx, { origins: floatingPropOrigins(layout) })
    root.add(floating.root)
    updates.push(floating.update)
    // 灯笼和瞭望台挂灯：天色暗下来就亮（同珊瑚秘湾，`SceneManager` 写入 daylight）。
    updates.push(() => {
      const daylight =
        typeof root.userData.coveDaylight === 'number' ? root.userData.coveDaylight : 1
      ctx.glow.emissiveIntensity = 0.5 + (1 - daylight) * 2
    })
    ctx.flush()
    let disposed = false,
      lastTime = 0
    const runtime: WorldRuntime = {
      root,
      update(elapsed: number) {
        if (disposed || !Number.isFinite(elapsed)) return
        time.value = Math.max(0, elapsed)
        // 地标组被编辑器挪动后，接地的布景重新贴到新位置的地面上。
        root.updateMatrixWorld(true)
        ctx.updateGrounding()
        navigation.update(Math.max(0, time.value - lastTime))
        lastTime = time.value
        updates.forEach((update) => update(time.value))
        // 昼夜和天气（`SceneManager` 写的 `worldAmbient`）：夜间鱼、雨天鱼只在那时候咬钩、出现。
        const ambient = root.userData.worldAmbient as { daylight: number; rain: number } | undefined
        fishing.conditions.night = (ambient?.daylight ?? 1) < 0.35
        fishing.conditions.rain = (ambient?.rain ?? 0) > 0.3
        fishingVisuals.update(time.value, boatPose, angler)
        ecology.update(time.value, boatPose, navigation.active, fishing.spots.active)
        groundScenery.update(time.value)
        reefLife.update(
          time.value,
          navigation.active ? boatPose : null,
          fishing.conditions,
          fishing.spots.active,
        )
      },
      dispose() {
        if (disposed) return
        disposed = true
        navigation.clearInput()
        navigation.active = false
        fishing.cancel()
        ecology.dispose()
        root.traverse((object) => {
          if (object instanceof THREE.InstancedMesh) object.dispose()
        })
        ctx.dispose()
        root.removeFromParent()
        root.clear()
      },
    }
    runtime.update(0)
    return runtime
  }
}
