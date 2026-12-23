import * as THREE from 'three'

import { DEEP_SEA } from './whaleBody'
import type { WhaleActing } from './whaleDirector'
import { BODY_FROM, BODY_TO, EYE, bodyBottom, bodySection, bodyTop, flukePoint } from './whaleShape'

/**
 * 小鲸：乐园里的人开心的时候，它会游到海湾外面来作伴；飞天时也跟着飞。
 *
 * 形体沿用大鲸的剖面函数，换成幼崽的比例（头大、身短、鳍短），合成一个网格一次绘制。
 */
const SCALE = 0.15
/** 海湾正前方：默认镜头里看得见的地方。 */
const HOME = { x: -20, z: 126 } as const

function calfGeometry(): THREE.BufferGeometry {
  const position: number[] = [],
    colour: number[] = [],
    index: number[] = []
  const back = new THREE.Color(0x55809b),
    belly = new THREE.Color(0xe4e9e2),
    tint = new THREE.Color()
  const patch = (
    rows: number,
    cols: number,
    at: (i: number, j: number) => [number, number, number],
    paint: (p: [number, number, number], i: number, j: number) => void,
    flip = false,
  ) => {
    const base = position.length / 3
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        const p = at(i / rows, j / cols)
        position.push(...p)
        paint(p, i / rows, j / cols)
        colour.push(tint.r, tint.g, tint.b)
        if (i < rows && j < cols) {
          const a = base + i * (cols + 1) + j,
            b = a + 1,
            c = a + cols + 1,
            d = c + 1
          if (flip) index.push(a, c, b, b, c, d)
          else index.push(a, b, c, b, d, c)
        }
      }
  }
  /** 幼崽：身子收短一截，高度整体提到以 y = 0 为中线。 */
  const baby = ([s, y, n]: readonly [number, number, number]): [number, number, number] => [
    s * 0.82,
    (y + 14) * 0.92,
    n * 0.96,
  ]
  patch(
    64,
    26,
    (i, j) => baby(bodySection(BODY_FROM + (BODY_TO - BODY_FROM) * i, j * Math.PI * 2)),
    (_p, i, j) => {
      const s = BODY_FROM + (BODY_TO - BODY_FROM) * i
      const y = bodySection(s, j * Math.PI * 2)[1]
      const down = (bodyTop(s) - y) / Math.max(1, bodyTop(s) - bodyBottom(s))
      tint.copy(back).lerp(belly, THREE.MathUtils.smoothstep(down, 0.4, 0.58))
      // 眼睛：两侧各一个小黑点，离得近才看得到。
      const n = bodySection(s, j * Math.PI * 2)[2]
      if (Math.hypot(s - EYE.s, y - EYE.y - 2) < 3.4 && Math.abs(n) > 12) tint.setHex(0x0d141b)
    },
  )
  for (const side of [1, -1] as const)
    patch(
      24,
      5,
      (i, j) => {
        const [s, y, n] = flukePoint(i * 2 - 1, j, side)
        return baby([s, y - 1, n * 0.8])
      },
      () => tint.copy(back).multiplyScalar(0.92),
      side < 0,
    )
  // 短短的胸鳍，两面都画。
  for (const flank of [1, -1] as const)
    for (const side of [1, -1] as const)
      patch(
        10,
        4,
        (i, j) => [
          (58 - 26 * i + (0.5 - j) * 15 * (1 - i * 0.75)) * 0.82,
          -5 - 7 * i + side * 1.1 * (1 - i) * Math.sin(Math.PI * j),
          flank * (24 + 30 * i),
        ],
        (_p, i) => tint.copy(back).lerp(belly, 0.3 + 0.5 * i),
        side * flank < 0,
      )
  // 小小的背鳍。
  patch(
    8,
    10,
    (i, j) => {
      const a = j * Math.PI * 2
      const r = Math.sqrt(Math.max(0, 1 - i * i))
      return [-38 - 9 * i * i + Math.cos(a) * 6 * r, 10 + i * 11, Math.sin(a) * 1.8 * r]
    },
    () => tint.copy(back).multiplyScalar(0.9),
    true,
  )
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export interface WhaleCalf {
  mesh: THREE.Mesh
  update(acting: Readonly<WhaleActing>, time: number, here: number): void
  dispose(): void
}

export function createWhaleCalf(): WhaleCalf {
  const geometry = calfGeometry()
  const uniforms = {
    calfBeat: { value: 0 },
    calfLevel: { value: 0 },
    calfDeep: { value: new THREE.Color(DEEP_SEA) },
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = (
      'uniform float calfBeat; varying float vCalfY;\n' + shader.vertexShader
    ).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      // 越靠尾巴摆得越大；胸鳍跟着轻轻划。
      float calfTail=clamp((20.-position.x)/120.,0.,1.);
      transformed.y+=13.*calfTail*calfTail*sin(calfBeat-calfTail*1.7);
      transformed.y+=5.*smoothstep(24.,54.,abs(position.z))*step(20.,position.x)*sin(calfBeat*.6);
      vCalfY=(modelMatrix*vec4(transformed,1.)).y;`,
    )
    shader.fragmentShader = (
      'uniform float calfLevel; uniform vec3 calfDeep; varying float vCalfY;\n' +
      shader.fragmentShader
    ).replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float under=max(0.,calfLevel-vCalfY);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.55,.94,1.02),smoothstep(0.,3.,under));
      diffuseColor.rgb=mix(diffuseColor.rgb,calfDeep,1.-exp(-under*.13));`,
    )
  }
  material.customProgramCacheKey = () => 'whale-calf-v1'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '小鲸'
  mesh.scale.setScalar(SCALE * 1.5)
  mesh.frustumCulled = false
  mesh.visible = false
  return {
    mesh,
    update(acting, time, here) {
      mesh.visible = here > 0.002
      if (!mesh.visible) return
      uniforms.calfBeat.value = time * 2.4
      uniforms.calfLevel.value = acting.level
      const air = THREE.MathUtils.smoothstep(acting.lift, 0.02, 0.3)
      // 海里：贴着水面起伏，隔一会儿拱出背来；来去都从船尾方向的深处。
      const surge = Math.sin(time * 0.42)
      const swimY = -2.6 + 1.9 * surge - (1 - here) * 16
      // 天上：绕着大鲸的胸鳍外侧慢慢画圈。
      const loop = time * 0.13
      const x = HOME.x + Math.sin(time * 0.09) * 12 - (1 - here) * 46
      const z = HOME.z + Math.sin(time * 0.17) * 3
      mesh.position.set(
        x + air * Math.sin(loop) * 34,
        swimY * (1 - air) + air * (-8 + 9 * Math.sin(loop * 2.3)),
        z + air * (10 + 10 * Math.cos(loop)),
      )
      const pitch = 0.14 * Math.cos(time * 0.42) * (1 - air) + air * 0.2 * Math.cos(loop * 2.3)
      mesh.rotation.set(air * 0.24 * Math.sin(loop), 0.1 * Math.cos(time * 0.17), pitch)
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
