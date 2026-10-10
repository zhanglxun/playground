import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { readWorldAmbient } from '../shared/softMist'

import type { WorldDefinition, WorldRuntime } from '../types'
import { createGoldenPeakScenery } from './goldenPeakScenery'
import { wobble } from '../shared/proceduralMath'
import { placeLandmark } from '../shared/landmarkPlacement'
import {
  GROUND_Y,
  LAKE_Y,
  MASSIF,
  goldenPeakHeight,
  hornRelief,
  massifFootZ,
  massifRelief,
  rimRelief,
  spurRelief,
  talusRelief,
} from './goldenPeakLakeTerrain'

/** Shared terrain sampling plus contour-aligned wall topology and batched alpine scenery. */

function sampleAxis(): number[] {
  const fine: number[] = []
  for (let v = -180; v <= 180; v += 3) fine.push(v)
  const outer: number[] = []
  for (let v = 186; v <= 300; v += 6) outer.push(v)
  return [-860, -560, -420, ...outer.map((v) => -v).reverse(), ...fine, ...outer, 420, 560, 860]
}

const COLOURS = {
  meadow: new THREE.Color(0x86b552),
  forest: new THREE.Color(0x688050),
  granite: new THREE.Color(0xc8bd9f),
  graniteTop: new THREE.Color(0xb1ad94),
  talus: new THREE.Color(0x8f8b84),
  hornRock: new THREE.Color(0x777f85),
  snow: new THREE.Color(0xf4f6f8),
  shore: new THREE.Color(0x9b8f74),
  bed: new THREE.Color(0x4f5a4c),
}

/** 地表坡度（高度梯度的模长）。 */
function slopeAt(x: number, z: number): number {
  const e = 0.75
  const gx = (goldenPeakHeight(x + e, z) - goldenPeakHeight(x - e, z)) / (2 * e)
  const gz = (goldenPeakHeight(x, z + e) - goldenPeakHeight(x, z - e)) / (2 * e)
  return Math.hypot(gx, gz)
}

/** 分区底色：哪个地貌件最高就归谁，再按坡度分岩面与林坡。 */
function terrainColour(target: THREE.Color, x: number, z: number, h: number): THREE.Color {
  if (h < GROUND_Y - 0.05) {
    // 湖岸与河床：水面以上是卵石滩，以下压暗（湖面是半透明的）。
    return target
      .copy(COLOURS.shore)
      .lerp(COLOURS.bed, THREE.MathUtils.smoothstep(LAKE_Y - h, 0, 1.5))
  }
  const massif = massifRelief(x, z),
    talus = talusRelief(x, z),
    horn = hornRelief(x, z),
    spur = spurRelief(x, z),
    rim = rimRelief(x, z)
  const top = Math.max(massif, talus, horn, spur, rim)
  if (top < 0.25) return target.copy(COLOURS.meadow).multiplyScalar(1 + 0.025 * wobble(x, z, 0.11))
  const slope = slopeAt(x, z)
  if (top === horn) {
    // 尖峰：缓的棱面、凹槽积雪，陡面露岩；雪线以下是林坡。
    const groove = 0.5 + 0.5 * Math.sin(Math.atan2(z + 114, x - 84) * 4 + 0.4)
    const snowy = THREE.MathUtils.smoothstep(horn,30,55) * THREE.MathUtils.smoothstep(groove + wobble(x,z,.13)*.22,.25,.7)
    const rocky = THREE.MathUtils.smoothstep(horn, 14, 24)
    target.copy(COLOURS.forest).lerp(COLOURS.hornRock, rocky)
    return target.lerp(COLOURS.snow, snowy)
  }
  if (top === massif) {
    // 巨墙：墙面花岗岩；穹顶是花岗岩上的稀疏松林，背坡往下越来越绿。
    const steep = THREE.MathUtils.smoothstep(slope, 0.9, 2.2)
    target
      .copy(COLOURS.forest)
      .lerp(COLOURS.graniteTop, 0.9 * THREE.MathUtils.smoothstep(massif, 24, 52))
    return target.lerp(COLOURS.granite, steep)
  }
  if (top === talus) {
    // 碎石坡：上半截灰碎石，下半截被森林吃掉。
    return target
      .copy(COLOURS.forest)
      .lerp(COLOURS.talus, THREE.MathUtils.smoothstep(talus, 3, 6.5))
  }
  // 支脊与四周的森林坡；坡脚一圈过渡回草甸。
  return target.copy(COLOURS.meadow).lerp(COLOURS.forest, THREE.MathUtils.smoothstep(top, 0.3, 2.5))
}

function createTerrain() {
  const axis = sampleAxis()
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const colour = new THREE.Color()
  for (const gridZ of axis)
    for (const x of axis) {
      // Align rows with the steep wall instead of intersecting it with a Cartesian staircase.
      const foot = massifFootZ(x)
      let z = gridZ
      if (x >= MASSIF.west - 45 && x <= MASSIF.east + 3 && gridZ >= -120 && gridZ <= -48) {
        const knots = [
          [-120, -120],
          [-90, foot - 7],
          [-87, foot - 5.6],
          [-84, foot - 3.8],
          [-81, foot - 1.7],
          [-78, foot],
          [-48, -48],
        ]
        for (let k = 0; k < knots.length - 1; k++) {
          const a = knots[k]!,
            b = knots[k + 1]!
          if (gridZ >= a[0]! && gridZ <= b[0]!) {
            z = THREE.MathUtils.lerp(a[1]!, b[1]!, (gridZ - a[0]!) / (b[0]! - a[0]!))
            break
          }
        }
      }
      const h = goldenPeakHeight(x, z)
      positions.push(x, h, z)
      terrainColour(colour, x, z, h)
      colors.push(colour.r, colour.g, colour.b)
    }
  const n = axis.length
  for (let row = 0; row < n - 1; row++)
    for (let col = 0; col < n - 1; col++) {
      const a = row * n + col,
        b = a + 1,
        c = a + n,
        d = c + 1
      if ((row + col) % 2) indices.push(a, c, d, a, d, b)
      else indices.push(a, c, b, b, c, d)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    flatShading: true,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 alpineP;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nalpineP=position;',
      )
    shader.fragmentShader =
      'varying vec3 alpineP;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      // The tunnel is a bounded volume, matching the visible portal and inner lining.
      float tunnelRoof=16.3+sqrt(max(0.,2.7225-pow(alpineP.z+92.,2.)));
      if(alpineP.x>-15. && alpineP.x<0. && abs(alpineP.z+92.)<1.65 && alpineP.y>13.55 && alpineP.y<tunnelRoof) discard;
      float face=smoothstep(.5,.85,1.-abs(normalize(cross(dFdx(alpineP),dFdy(alpineP))).y));
      float streak=pow(.5+.5*sin(alpineP.x*.64+sin(alpineP.x*.23)*2.),6.);
      float wallMask=(1.-step(-1.,alpineP.x))*smoothstep(14.,30.,alpineP.y);
      diffuseColor.rgb*=1.-.13*streak*wallMask*face;
    `,
      )
  }
  material.customProgramCacheKey = () => 'golden-terrain-v2'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  mesh.name = '金峰镜湖 · 谷底、巨墙、尖峰与森林坡'
  mesh.userData.sceneElementId = 'golden-peak-terrain'
  return { mesh, geometry, material }
}

/** Half-resolution planar reflection; terrain depth clips the surface to the basin. */
function createLake() {
  const geometry = new THREE.PlaneGeometry(1720, 1720)
  const mesh = new Reflector(geometry, {
    textureWidth: 512,
    textureHeight: 512,
    multisample: 0,
    clipBias: 0.002,
    shader: {
      uniforms: {
        color: { value: new THREE.Color(0x447f84) },
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        uTime: { value: 0 },
        uDay: { value: 1 },
      },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vReflection; varying vec2 waterP;
      #include <logdepthbuf_pars_vertex>
      void main(){vReflection=textureMatrix*vec4(position,1.);waterP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      #include <logdepthbuf_vertex>
      }`,
      fragmentShader: `uniform sampler2D tDiffuse;uniform vec3 color;uniform float uTime;uniform float uDay;varying vec4 vReflection;varying vec2 waterP;
      #include <logdepthbuf_pars_fragment>
      void main(){
      #include <logdepthbuf_fragment>
      vec4 uv=vReflection;uv.x+=sin(waterP.y*1.8+uTime*.8)*.00065*uv.w;uv.y+=sin(waterP.x*.8+waterP.y*.5+uTime*.6)*.0004*uv.w;
      vec3 reflection=texture2DProj(tDiffuse,uv).rgb;
      gl_FragColor=vec4(mix(color*(.25+.75*uDay),reflection,.48),.91);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    },
  })
  mesh.rotateX(-Math.PI / 2)
  mesh.position.y = LAKE_Y
  const material = mesh.material as THREE.ShaderMaterial
  material.transparent = true
  material.depthWrite = false
  mesh.renderOrder = 3
  mesh.name = '湖面'
  mesh.userData.sceneElementId = 'golden-peak-water'
  return { mesh, geometry, material }
}

export function createGoldenPeakLakeWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '金峰镜湖'
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  const lake = createLake()
  for (const part of [createTerrain(), lake]) {
    root.add(part.mesh)
    geometries.push(part.geometry)
    materials.push(part.material)
  }
  const scenery = createGoldenPeakScenery()
  root.add(scenery.root)
  for (const id of ['golden-peak-wall', 'golden-peak-horn']) {
    const anchor = new THREE.Group()
    anchor.name = id === 'golden-peak-wall' ? '花岗岩巨墙' : '尖峰'
    placeLandmark(anchor, definition, id)
    root.add(anchor)
  }

  let disposed = false
  return {
    root,
    update(elapsed) {
      scenery.update(elapsed)
      lake.material.uniforms.uTime!.value = elapsed
      lake.material.uniforms.uDay!.value = readWorldAmbient(root).daylight
    },
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((g) => g.dispose())
      materials.filter((m) => m !== lake.material).forEach((m) => m.dispose())
      lake.mesh.dispose()
      scenery.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
