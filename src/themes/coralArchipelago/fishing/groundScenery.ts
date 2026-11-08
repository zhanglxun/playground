import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rigGeometry, rigBlocks } from './rigGeometry'
import { wreckGeometry, wreckShoalGeometry, wreckWaterline } from './wreckGeometry'
import { applySeabedShading } from '../seabedShading'
import { WRECK_HEADING, wreckHullBlocks } from './wreckShape'
export { wreckGeometry } from './wreckGeometry'
import type { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import type { GroundId } from './fishingRules'
import type { GroundSite } from './fishingGrounds'

/**
 * 发光湾（规划 1.14.0 A2）：一张贴着水面的、会呼吸的蓝绿色光。圆形，边缘淡出；光里有细碎的
 * 小亮点慢慢流动，像水里的发光浮游生物。叠加发光、不受光照，夜里才开放所以白天不会出现。
 * 只有两个三角面，面数几乎为零；用自己的着色器，所以多一种材质。
 */
const GLOW_RADIUS = 17

function glowBay(ctx: LowPolyModelContext): { mesh: THREE.Mesh; tick(time: number): void } {
  const uniforms = { uTime: { value: 0 } }
  const material = ctx.material(
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p) * 2.0;
          float edge = 1.0 - smoothstep(0.45, 1.0, r);
          float breathe = 0.5 + 0.5 * sin(uTime * 0.7 + r * 5.0);
          float haze = edge * (0.07 + 0.07 * breathe);
          // 细碎的发光浮游生物：把水面分成小格，一部分格子里有一粒小圆点，各自闪烁。
          vec2 cell = p * 40.0 + vec2(uTime * 0.05, uTime * 0.03);
          vec2 id = floor(cell);
          vec2 local = fract(cell) - 0.5;
          float seed = hash(id);
          vec2 jitter = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.5;
          float dist = length(local - jitter);
          float dot = (1.0 - smoothstep(0.08, 0.2, dist)) * step(0.82, seed);
          float twinkle = 0.45 + 0.55 * sin(uTime * (1.2 + seed * 2.0) + seed * 40.0);
          float spark = dot * twinkle * edge;
          // 雾是同一个蓝绿色（不按格子变色，不然会出方块）；只有小圆点各自偏蓝或偏绿。
          vec3 dotColour = mix(vec3(0.1, 0.65, 0.85), vec3(0.45, 1.0, 0.8), hash(id + 1.7));
          vec3 colour = (vec3(0.08, 0.55, 0.75) * haze + dotColour * spark * 0.9) / max(haze + spark * 0.9, 0.001);
          float alpha = clamp(haze + spark * 0.9, 0.0, 1.0);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(colour, alpha);
        }`,
    }),
  )
  const plane = new THREE.PlaneGeometry(GLOW_RADIUS * 2, GLOW_RADIUS * 2)
  plane.rotateX(-Math.PI / 2)
  // 光面比水面高 0.05：抬在几何里，物体本身 y = 0（场景编辑器里钓场位置和地标数据一致）。
  plane.translate(0, 0.05, 0)
  const mesh = new THREE.Mesh(ctx.geometry(plane), material)
  mesh.renderOrder = 6
  return {
    mesh,
    tick(time) {
      uniforms.uTime.value = time
    },
  }
}

/**
 * 沉船吃水线上的浪花和向外扩散的涟漪（规划 1.14.0 §16）：一块几何、一个着色器。
 * 浪花是沿船身与海面交线的一条宽带，白沫随时间翻动；涟漪是两圈贴着交线向外扩的椭圆，边扩边淡。
 */
function wreckSeaEffects(ctx: LowPolyModelContext): { mesh: THREE.Mesh; tick(time: number): void } {
  const uniforms = { uTime: { value: 0 } }
  const positions: number[] = []
  const kinds: number[] = [] // 0 = 浪花，1 = 涟漪
  const edges: number[] = [] // 浪花带的内(0)外(1)；涟漪环的内外
  const along: number[] = [] // 沿线位置，给噪声用
  const phases: number[] = []
  const centres: number[] = []
  const lines = wreckWaterline()
  // 浪花：左右舷各一条带，向外 0.6。
  for (const { side, points } of lines) {
    let length = 0
    for (let k = 0; k + 1 < points.length; k++) {
      const a = points[k]!,
        b = points[k + 1]!
      const s0 = length
      length += Math.hypot(b.x - a.x, b.z - a.z)
      const quad: [number, number, number, number, number][] = [
        [a.x, a.z, 0, s0, 0],
        [b.x, b.z, 0, length, 0],
        [b.x, b.z + side * 0.95, 1, length, 0],
        [a.x, a.z + side * 0.95, 1, s0, 0],
      ]
      for (const index of [0, 1, 2, 0, 2, 3]) {
        const [x, z, edge, s] = quad[index]!
        positions.push(x, 0.045, z)
        kinds.push(0)
        edges.push(edge)
        along.push(s)
        phases.push(side)
        centres.push(0, 0)
      }
    }
  }
  // 涟漪：以交线的范围为椭圆，两圈错开相位。
  const all = lines.flatMap((line) => line.points)
  if (all.length) {
    const minX = Math.min(...all.map((p) => p.x)),
      maxX = Math.max(...all.map((p) => p.x))
    const cx = (minX + maxX) / 2,
      cz = all.reduce((sum, p) => sum + p.z, 0) / all.length
    const rx = (maxX - minX) / 2 + 0.6,
      rz = Math.max(...all.map((p) => Math.abs(p.z - cz))) + 0.4
    const SEG = 28
    for (const phase of [0, 0.5]) {
      for (let j = 0; j < SEG; j++) {
        const a0 = (j / SEG) * Math.PI * 2,
          a1 = ((j + 1) / SEG) * Math.PI * 2
        const ring = (angle: number, inner: number) =>
          [
            cx + Math.cos(angle) * (rx * (0.9 + 0.1 * inner)),
            cz + Math.sin(angle) * (rz * (0.9 + 0.1 * inner)),
          ] as const
        const corners = [
          [...ring(a0, 0), 0, a0],
          [...ring(a1, 0), 0, a1],
          [...ring(a1, 1), 1, a1],
          [...ring(a0, 1), 1, a0],
        ] as const
        for (const index of [0, 1, 2, 0, 2, 3]) {
          const [x, z, edge, angle] = corners[index]!
          positions.push(x, 0.04, z)
          kinds.push(1)
          edges.push(edge)
          along.push(angle * 3)
          phases.push(phase)
          centres.push(cx, cz)
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aKind', new THREE.Float32BufferAttribute(kinds, 1))
  geometry.setAttribute('aEdge', new THREE.Float32BufferAttribute(edges, 1))
  geometry.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1))
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1))
  geometry.setAttribute('aCentre', new THREE.Float32BufferAttribute(centres, 2))
  const material = ctx.material(
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uTime;
        attribute float aKind;
        attribute float aEdge;
        attribute float aAlong;
        attribute float aPhase;
        attribute vec2 aCentre;
        varying float vKind;
        varying float vEdge;
        varying float vAlong;
        varying float vFade;
        void main() {
          vKind = aKind; vEdge = aEdge; vAlong = aAlong; vFade = 1.0;
          vec3 p = position;
          if (aKind > 0.5) {
            // 涟漪：从船身交线的椭圆向外扩 70%，边扩边淡。
            float t = fract(uTime * 0.16 + aPhase);
            p.xz = aCentre + (p.xz - aCentre) * (1.0 + t * 0.7);
            vFade = (1.0 - t) * smoothstep(0.0, 0.12, t);
          }
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        varying float vKind;
        varying float vEdge;
        varying float vAlong;
        varying float vFade;
        float hash(float n) { return fract(sin(n) * 43758.5453); }
        float noise(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
        void main() {
          float alpha;
          if (vKind < 0.5) {
            // 浪花：贴船身一侧最白，往外碎成断续的白沫，沿线不停翻动。
            float lump = noise(vAlong * 2.6 - uTime * 0.7) * 0.6 + noise(vAlong * 6.5 + uTime * 0.9) * 0.4;
            alpha = (1.0 - smoothstep(0.0, 1.0, vEdge)) * (0.6 + 0.4 * lump);
            alpha *= smoothstep(0.15, 0.35, lump + (1.0 - vEdge) * 0.45);
          } else {
            // 涟漪：一圈细线，断续，更淡。
            float ring = 1.0 - abs(vEdge - 0.5) * 2.0;
            float broken = smoothstep(0.35, 0.6, noise(vAlong * 1.4 + uTime * 0.2));
            alpha = ring * broken * vFade * 0.75;
          }
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(0.93, 0.99, 0.97, alpha);
        }`,
    }),
  )
  const mesh = new THREE.Mesh(ctx.geometry(geometry), material)
  mesh.renderOrder = 5
  return {
    mesh,
    tick(time) {
      uniforms.uTime.value = time
    },
  }
}

const BUILDERS: Partial<Record<GroundId, (floor: number) => THREE.BufferGeometry>> = {
  wreck: wreckGeometry,
}

/**
 * 把各钓场的布景摆到钓场中心上。`isOpen` 每帧问一次：开放了才显示（发光湾夜里才开放）。
 */
/** 离钓场中心比这远，就收掉它的浪花 / 水面光（两个钓场相隔约 194，必须小于一半）。 */
export const DISTANT_DETAIL_RANGE = 95


export function createGroundScenery(
  ctx: LowPolyModelContext,
  root: THREE.Object3D,
  sites: readonly GroundSite[],
  floorAt: (x: number, z: number) => number,
  isOpen: (ground: GroundId) => boolean,
  /** 场景编辑器里要把所有钓场都摆出来看位置：为真时不合并网格（合并后挪不动）。 */
  showAll: () => boolean = () => false,
) {
  const material = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }),
  )
  // 沙洲：和群岛的海床同一种材质与光影（焦散、沙粒、顶点色按水深渐变），平滑着色。
  const shoalTime = { value: 0 }
  const shoalMaterial = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
  )
  applySeabedShading(shoalMaterial, shoalTime, 0.4)
  // The shared sea is intentionally almost transparent. Apply depth absorption only to
  // this prop so submerged timber reads as underwater without recoloring the whole sea.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying float wreckWorldY;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nwreckWorldY = (modelMatrix * vec4(transformed, 1.0)).y;',
    )
    shader.fragmentShader = 'varying float wreckWorldY;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float depth = max(0.0, 0.02 - wreckWorldY);
      float wet = smoothstep(0.015, 0.22, depth);
      float absorption = wet * (0.10 + 0.55 * (1.0 - exp(-depth * 0.32)));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.93, 1.05), wet);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.003, 0.105, 0.135), absorption);
      `,
    )
  }
  material.customProgramCacheKey = () => 'archipelago-wreck-depth-v2'
  const group = new THREE.Group()
  group.name = 'archipelago-ground-scenery'
  const hulls: GroundSite[] = []
  const pieces: {
    id: GroundId
    object: THREE.Object3D
    tick?: (time: number) => void
    distant?: THREE.Object3D
    x: number
    z: number
  }[] = []
  // 沉船的船体和钻井平台用同一种材质：两处都开放以后合成**一张网格、一次绘制**（省下的一次绘制
  // 让平台可以一直画，不用按距离收掉；合不成就各画各的）。开放状态变了才重新合。
  let wreckPart: { mesh: THREE.Mesh; site: GroundSite } | null = null
  let rigPart: { mesh: THREE.Mesh; site: GroundSite } | null = null
  const combined = { mesh: null as THREE.Mesh | null, key: '' }
  for (const site of sites) {
    let object: THREE.Object3D | undefined
    let tick: ((time: number) => void) | undefined
    /** 远处可以收掉的那一层（沉船的浪花涟漪、发光湾的水面光）。 */
    let distant: THREE.Object3D | undefined
    const build = BUILDERS[site.ground.id]
    if (site.ground.id === 'rig') {
      object = new THREE.Mesh(ctx.geometry(rigGeometry((x, z) => floorAt(site.x + x, site.z + z))), material)
      hulls.push(site)
      rigPart = { mesh: object as THREE.Mesh, site }
    } else if (build) {
      const mesh = new THREE.Mesh(ctx.geometry(build(floorAt(site.x, site.z))), material)
      // 朝向固定（船头往屏幕右上翘），见 `WRECK_HEADING`；浪花和涟漪跟着船一起转。
      const wreck = new THREE.Group()
      wreck.rotation.y = WRECK_HEADING
      const sea = wreckSeaEffects(ctx)
      const shoal = new THREE.Mesh(
        ctx.geometry(wreckShoalGeometry(floorAt(site.x, site.z))),
        shoalMaterial,
      )
      shoal.receiveShadow = true
      for (const child of [mesh, shoal, sea.mesh]) child.frustumCulled = false
      wreck.add(shoal, mesh, sea.mesh)
      object = wreck
      distant = sea.mesh
      tick = (time) => {
        shoalTime.value = time
        sea.tick(time)
      }
      if (site.ground.id === 'wreck') {
        hulls.push(site)
        wreckPart = { mesh, site }
      }
    } else if (site.ground.id === 'glow') {
      const bay = glowBay(ctx)
      object = bay.mesh
      distant = bay.mesh
      tick = bay.tick
    }
    if (!object) continue
    object.name = `Ground · ${site.ground.name}`
    // 场景编辑器按这个 id 找到它、挪它（位置存在 `coralArchipelagoLandmarks.ts` 的 `ground-<id>`）。
    object.userData.sceneElementId = `ground-${site.ground.id}`
    object.position.x = site.x
    object.position.z = site.z
    object.visible = false
    object.frustumCulled = false
    root.add(object)
    pieces.push({ id: site.ground.id, object, tick, distant, x: site.x, z: site.z })
  }
  root.add(group)
  /** 沉船、平台都开放了就合成一张网格（返回合成了没有）；状态变了才重合。 */
  function updateCombined(): boolean {
    if (!wreckPart || !rigPart) return false
    const both = isOpen('wreck') && isOpen('rig')
    const key = both ? 'both' : 'apart'
    if (key !== combined.key) {
      combined.key = key
      if (combined.mesh) {
        group.remove(combined.mesh)
        combined.mesh.geometry.dispose()
        combined.mesh = null
      }
      if (both) {
        const place = (part: { mesh: THREE.Mesh; site: GroundSite }, heading: number) => {
          // 两边的属性不一样（有的带索引、带 uv）：都转成无索引，只留位置、法线、颜色再合。
          const source = part.mesh.geometry
          const geometry = source.index ? source.toNonIndexed() : source.clone()
          for (const name of Object.keys(geometry.attributes))
            if (!['position', 'normal', 'color'].includes(name)) geometry.deleteAttribute(name)
          if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
          geometry.applyMatrix4(
            new THREE.Matrix4()
              .makeTranslation(part.site.x, 0, part.site.z)
              .multiply(new THREE.Matrix4().makeRotationY(heading)),
          )
          return geometry
        }
        const geometries = [place(wreckPart, WRECK_HEADING), place(rigPart, 0)]
        const geometry = mergeGeometries(geometries)
        geometries.forEach((one) => one.dispose())
        if (geometry) {
          const mesh = new THREE.Mesh(geometry, wreckPart.mesh.material)
          mesh.name = 'Ground · 沉船礁 + 废弃钻井平台'
          mesh.frustumCulled = false
          mesh.castShadow = wreckPart.mesh.castShadow
          mesh.receiveShadow = wreckPart.mesh.receiveShadow
          group.add(mesh)
          combined.mesh = mesh
        }
      }
    }
    if (combined.mesh) combined.mesh.visible = true
    return combined.mesh !== null
  }
  return {
    group,
    /** 开船不能穿过沉船：船体周围这一圈不可通行（沉船露出来了才算）。 */
    blocks(x: number, z: number) {
      return hulls.some(
        (site) =>
          isOpen(site.ground.id) &&
          (site.ground.id === 'rig' ? rigBlocks(site, x, z) : wreckHullBlocks(site, x, z)),
      )
    },
    /**
     * 每帧：开放了的钓场显示布景。`boat` 是小艇的位置：离得比 `DISTANT_DETAIL_RANGE` 远，就收掉
     * 沉船的浪花涟漪、发光湾的水面光（规划 1.15.0 第二轮省绘制：两处相隔约 194，比两倍距离还远，
     * 所以任何时候最多只画其中一处）。不给就都画（预览）。
     */
    update(time = 0, boat?: { x: number; z: number } | null) {
      const rig = pieces.find((piece) => piece.id === 'rig')
      const rigNearby = Boolean(boat && rig && isOpen('rig') && Math.hypot(boat.x - rig.x, boat.z - rig.z) < DISTANT_DETAIL_RANGE)
      const editing = showAll()
      const merged = editing ? false : updateCombined()
      if (editing && combined.mesh) combined.mesh.visible = false
      for (const piece of pieces) {
        piece.object.visible = isOpen(piece.id)
        if (piece.distant && piece.distant !== piece.object)
          piece.distant.visible =
            !boat || (!rigNearby && Math.hypot(boat.x - piece.x, boat.z - piece.z) < DISTANT_DETAIL_RANGE)
        piece.tick?.(time)
      }
      // 合成一张网格以后，原来两个单独的网格不画。
      if (merged && wreckPart && rigPart) {
        wreckPart.mesh.visible = false
        rigPart.mesh.visible = false
      } else if (wreckPart) wreckPart.mesh.visible = true
    },
  }
}
