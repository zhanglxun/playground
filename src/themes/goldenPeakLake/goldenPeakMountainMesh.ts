import * as THREE from 'three'
import { type AlpenglowUniforms, patchAlpenglow } from './goldenPeakAlpenglow'
import { GROUND_Y, goldenPeakHeight } from './goldenPeakLakeTerrain'
import {
  HORN_APEX_POINT,
  HORN_PAD,
  hornPyramid,
  MASSIF_CENTRE,
  type MountainSurface,
  hornCouloir,
  massifFlute,
  massifBackness,
  massifFoot,
  massifPillar,
  massifPillarPhase,
} from './goldenPeakMountainShape'
import { hashUnit } from '../shared/proceduralMath'
import { tunnelCutGlsl } from './goldenPeakTunnels'
import { forestDensity } from './goldenPeakForest'
import { RAIL_Y, TUNNELS } from '../../data/alpineTransit'

/** 网格步长。1.2 足够让 smoothstep 崖面的圆肩、圆脚各落三四个点，读得出"圆"。 */
export const MOUNTAIN_STEP = 1.2
/** 山体网格略高于谷底网格，山脚处两张网格不打架。 */
export const MOUNTAIN_LIFT = 0.035

const PALETTE = {
  massif: {
    rock: new THREE.Color(0xbfae93),
    rockShade: new THREE.Color(0x8f8473),
    grass: new THREE.Color(0x86a656),
    moss: new THREE.Color(0x6f9150),
    forest: new THREE.Color(0x587a45),
  },
  horn: {
    rock: new THREE.Color(0xa8a49c),
    rockShade: new THREE.Color(0x8b8780),
    grass: new THREE.Color(0x8fae5e),
    moss: new THREE.Color(0x7c9a5c),
    forest: new THREE.Color(0x5b7d48),
  },
}

/**
 * 一座山的网格：规则网格按同一个高度函数取样，平滑法线，山外贴地的格子丢掉。
 *
 * 顶点色在 CPU 里一次算好——岩面、台面草、林下、雪，按坡度 / 高度 / 雪槽**连续**过渡，
 * 不按三角形各给一色。雪另存一个通道，片元里收一道干净的边（雪的边要清楚，岩草交界要柔）。
 */
export function createMountainMesh(
  surface: MountainSurface,
  kind: 'massif' | 'horn',
  glow: AlpenglowUniforms,
) {
  const { minX, maxX, minZ, maxZ } = surface.bounds
  const nx = Math.ceil((maxX - minX) / MOUNTAIN_STEP) + 1
  const nz = Math.ceil((maxZ - minZ) / MOUNTAIN_STEP) + 1
  const heights = new Float32Array(nx * nz)
  const positions = new Float32Array(nx * nz * 3)
  const colors = new Float32Array(nx * nz * 3)
  const snows = new Float32Array(nx * nz)
  const rocks = new Float32Array(nx * nz)
  const palette = PALETTE[kind]
  const colour = new THREE.Color()
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = Math.min(maxX, minX + i * MOUNTAIN_STEP),
        z = Math.min(maxZ, minZ + j * MOUNTAIN_STEP)
      const k = j * nx + i
      const s = surface.sample(x, z)
      heights[k] = s.height
      // 山脚低处跟着湖底与河床下沉：墙脚直接没进水里，不在水面上留一圈山体网格的边。
      const y = s.height < 3 ? Math.min(GROUND_Y + s.height, goldenPeakHeight(x, z)) : GROUND_Y + s.height
      positions.set([x, y + MOUNTAIN_LIFT, z], k * 3)
      const [snow, rock] = surfaceColour(colour, kind, surface, palette, x, z, s.height, s.slope, s.dx, s.dz)
      snows[k] = snow
      rocks[k] = rock
      colors.set([colour.r, colour.g, colour.b], k * 3)
    }
  const indices: number[] = []
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i,
        b = a + 1,
        c = a + nx,
        d = c + 1
      // 四角都贴地的格子不画（谷底网格在下面）。
      if (Math.max(heights[a]!, heights[b]!, heights[c]!, heights[d]!) < 0.02) continue
      // 对角线顺着高差小的一边切，山脊上不出锯齿。
      if (Math.abs(heights[a]! - heights[d]!) < Math.abs(heights[b]! - heights[c]!))
        indices.push(a, c, d, a, d, b)
      else indices.push(a, c, b, b, c, d)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setAttribute('snow', new THREE.BufferAttribute(snows, 1))
  geometry.setAttribute('rock', new THREE.BufferAttribute(rocks, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 })
  const east = TUNNELS.find((t) => t.id === 'east')!
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float snow;\nattribute float rock;\nvarying float vSnow;\nvarying float vRock;\nvarying vec3 mountainP;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nmountainP = position;\nvSnow = snow;\nvRock = rock;',
      )
    shader.fragmentShader =
      /* glsl */ `
      varying vec3 mountainP;
      varying float vSnow;
      varying float vRock;
      float gpHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float gpNoise(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(gpHash(i), gpHash(i + vec3(1,0,0)), f.x), mix(gpHash(i + vec3(0,1,0)), gpHash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(gpHash(i + vec3(0,0,1)), gpHash(i + vec3(1,0,1)), f.x), mix(gpHash(i + vec3(0,1,1)), gpHash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      // 圆鼓岩块：细胞噪声的 F2-F1——块心为大、块缝为 0。竖向拉长，读成柱状节理的花岗岩块。
      float gpBlocks(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        float f1 = 8.0, f2 = 8.0;
        for (int x = -1; x <= 1; x++)
          for (int y = -1; y <= 1; y++)
            for (int z = -1; z <= 1; z++) {
              vec3 g = vec3(float(x), float(y), float(z));
              vec3 o = vec3(gpHash(i + g), gpHash(i + g + 17.3), gpHash(i + g + 41.7));
              vec3 r = g + o - f;
              float d = dot(r, r);
              if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
            }
        return sqrt(f2) - sqrt(f1);
      }
    ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
      #include <color_fragment>
      // 低对比的矿物斑与细颗粒：大面上有呼吸感，但不读成噪点。
      float mineral = gpNoise(mountainP * vec3(0.16, 0.22, 0.16));
      float grain = gpNoise(mountainP * 1.3);
      diffuseColor.rgb *= 0.95 + 0.08 * mineral + 0.04 * grain;
      // 岩块之间的暗缝：只在岩面上。
      float blockEdge = gpBlocks(mountainP * BLOCK_SCALE);
      diffuseColor.rgb *= mix(1.0, BLOCK_SEAM + (1.0 - BLOCK_SEAM) * smoothstep(0.02, 0.24, blockEdge), vRock * (1.0 - smoothstep(0.4, 0.6, vSnow)));
      // 雪：边缘收清楚，雪线随小尺度噪声打散。
      float snowEdge = 0.5 + 0.12 * (gpNoise(mountainP * 0.35) - 0.5);
      float snowCover = smoothstep(snowEdge - 0.06, snowEdge + 0.06, vSnow);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98) * (0.97 + 0.03 * grain), snowCover);
      ${tunnelCutGlsl('mountainP', kind === 'massif' ? ['west'] : ['east'], kind === 'massif' ? 14 : 0.6)}
      ${
        kind === 'horn'
          ? /* glsl */ `{
        vec2 rel = mountainP.xz - vec2(${east.portal[0]}, ${east.portal[1]});
        float along = dot(rel, vec2(${east.inward[0]}, ${east.inward[1]}));
        float across = abs(dot(rel, vec2(${-east.inward[1]}, ${east.inward[0]})));
        if (along < 0.0 && along > -14.0 && across < 2.4 + max(0.0, mountainP.y - ${RAIL_Y.toFixed(2)}) * 0.55 + 0.3) discard;
      }`
          : ''
      }
    `,
      )
    // 岩块鼓起：块心高、块缝低，用屏幕导数扰动法线（同 three 的 bump map 做法），不加三角形。
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `
      #include <normal_fragment_maps>
      {
        float bump = smoothstep(0.0, 0.5, gpBlocks(mountainP * BLOCK_SCALE)) * ${kind === 'massif' ? '1.5' : '0.9'} * vRock * (1.0 - smoothstep(0.4, 0.6, vSnow));
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2));
      }`,
    )
    shader.fragmentShader =
      `#define BLOCK_SCALE ${kind === 'massif' ? 'vec3(0.12, 0.065, 0.12)' : 'vec3(0.11, 0.075, 0.11)'}\n` +
      `#define BLOCK_SEAM ${kind === 'massif' ? '0.78' : '0.88'}\n` +
      shader.fragmentShader
    patchAlpenglow(shader, glow, 'mountainP.y')
  }
  material.customProgramCacheKey = () => `golden-${kind}-heightfield-v4`
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.name = kind === 'massif' ? '巨墙 · 退台圆顶' : '尖峰 · 主脊与雪槽'
  return { mesh, geometry, material }
}

const SHAPE_LIGHT = new THREE.Vector3(0.45, 0.62, 0.64).normalize()
const SHAPE_NORMAL = new THREE.Vector3()
const SHAPE_TINT = new THREE.Color()

/** 按坡度 / 高度 / 侵蚀沟给一个顶点上色，返回积雪量（0～1，0.5 是雪线）与露岩程度。 */
function surfaceColour(
  target: THREE.Color,
  kind: 'massif' | 'horn',
  _surface: MountainSurface,
  palette: (typeof PALETTE)['massif'],
  x: number,
  z: number,
  h: number,
  slope: number,
  dx: number,
  dz: number,
): [snow: number, rock: number] {
  // 造型光：按岩面法线对一个固定的东南偏上光向烘一层明暗。实时日光高、从镜头背后来，
  // 正对镜头的崖面与台面几乎一样亮，一级级岩带会读成一整面斜坡；岩柱的亮面暗面也出不来。
  const n = SHAPE_NORMAL.set(-dx, 1, -dz).normalize()
  const lit = THREE.MathUtils.smoothstep(n.dot(SHAPE_LIGHT), -0.15, 0.85)
  // 受光面偏暖、背光面偏冷（天光是蓝的）：岩面有冷暖，不是一整片土黄。
  const shape = SHAPE_TINT.setRGB(0.76 + 0.4 * lit, 0.79 + 0.33 * lit, 0.86 + 0.22 * lit)
  // 林下暗绿、草地亮绿：和种树用同一份密度，树底下就是林下的颜色。
  const vegetation = target
    .copy(palette.grass)
    .lerp(palette.forest, THREE.MathUtils.smoothstep(forestDensity(x, z, slope), 0.1, 0.6))
  if (kind === 'massif') {
    const angle = Math.atan2(z - MASSIF_CENTRE.z, x - MASSIF_CENTRE.x)
    // 花岗岩：坡度过 1 开始露岩，过 1.9 全是岩面；台面的圆肩是草慢慢爬上岩沿。
    const back = massifBackness(x, z)
    const rock = THREE.MathUtils.smoothstep(slope, 0.95 + 1.0 * back, 1.9 + 1.2 * back)
    // 岩柱之间的窄缝压暗（体积感）；再叠一点竖向水痕（优胜美地墙上那种深色条纹）。
    const rho = Math.hypot(x - MASSIF_CENTRE.x, z - MASSIF_CENTRE.z) / massifFoot(angle)
    const tier = rho > 0.86 ? 0 : rho > 0.72 ? 1 : rho > 0.58 ? 2 : 3
    const seam = 1 - THREE.MathUtils.smoothstep(massifPillar(angle, tier), -3.1, -1.4)
    const streak = Math.max(THREE.MathUtils.smoothstep(massifFlute(angle), 0.4, 1) * 0.35, seam)
    // 每块岩垛各自偏暖或偏冷、偏亮或偏暗：大墙读成一块块岩垛，不是一整片抹灰。
    const block = Math.floor(massifPillarPhase(angle, tier) / Math.PI) + tier * 17
    const tone = hashUnit(block, tier, 3),
      warmth = hashUnit(block, tier, 5)
    const stone = new THREE.Color()
      .copy(palette.rock)
      .lerp(palette.rockShade, 0.12 + 0.55 * streak + 0.18 * THREE.MathUtils.smoothstep(h, 50, 20))
      .multiplyScalar(0.86 + 0.2 * tone)
      .multiply(new THREE.Color(1 + 0.06 * warmth, 1, 1 - 0.08 * warmth))
    // 山脚碎石裙偏苔绿，台面高处偏暖草色。
    vegetation.lerp(palette.moss, THREE.MathUtils.smoothstep(h, 12, 2) * 0.5)
    target.copy(vegetation).lerp(stone.multiply(shape), rock)
    return [0, rock]
  }
  // 尖峰：低处绿山裙，高处灰岩；沟里积雪，沟脊露岩。
  const { mask, groove } = hornCouloir(x, z, h)
  // 山肩上是一片高山草甸（站房坐在草坡上，背靠雪峰）；其余按高度与坡度露岩。
  const meadow =
    (1 - THREE.MathUtils.smoothstep(Math.hypot(x - HORN_PAD.x, z - HORN_PAD.z), 9, 17)) *
    (1 - THREE.MathUtils.smoothstep(slope, 1.2, 1.9))
  const alpine = Math.max(
    1 - THREE.MathUtils.smoothstep(h + Math.max(0, slope - 1.5) * 5, 40, 60),
    meadow,
  )
  const rock = Math.max(1 - alpine, THREE.MathUtils.smoothstep(slope, 2.3, 3.3))
  // 岩层：几道不等距的水平色带，略随方位起伏；沟里偏暗、脊上偏亮。
  const strata =
    Math.sin(h * 0.42 + Math.sin(x * 0.05 + z * 0.04) * 1.4) * 0.5 +
    Math.sin(h * 0.97 + 1.3) * 0.25
  const stone = new THREE.Color()
    .copy(palette.rock)
    .lerp(palette.rockShade, THREE.MathUtils.clamp(0.3 + 0.4 * groove * mask + 0.18 * strata, 0, 1))
  target.copy(vegetation).lerp(palette.moss, THREE.MathUtils.smoothstep(h, 20, 40) * 0.6)
  target.lerp(stone.multiply(shape), rock)
  // 雪：角峰的面上整片积雪，雪线随面朝向变——东面（背阳的冷侧）雪原一直铺到 46，南面到 62，
  // 西面最陡只留高处一点；四条棱与陡于 2.6 的地方露灰岩，读成"雪峰的骨架"。
  // 不再按凹凸逐点判断（那样雪是一块块破洞）。
  const pyr = hornPyramid(x, z)
  const near = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - HORN_APEX_POINT.x, z - HORN_APEX_POINT.z), 26, 36)
  const faceLine = [62, 46, 58, 72][pyr.face]!
  const subLine = 60 + 4 * Math.sin(x * 0.21 + z * 0.13)
  const line = near > 0.5 ? faceLine : subLine
  const above = THREE.MathUtils.smoothstep(h, line - 4, line + 3)
  const hold = 1 - THREE.MathUtils.smoothstep(slope, 2.2, 3)
  const edgeRock = near * THREE.MathUtils.smoothstep(pyr.edge, 0.55, 0.95) * THREE.MathUtils.smoothstep(h, 60, 70) * 0.7
  const gully = mask * groove * THREE.MathUtils.smoothstep(h, line - 12, line - 2) * 0.8
  const snow = THREE.MathUtils.clamp(
    (Math.max(above, gully) * hold - edgeRock) * (1 - meadow) + 0.5 * THREE.MathUtils.smoothstep(h, 84, 90),
    0,
    1,
  )
  return [snow, rock]
}
