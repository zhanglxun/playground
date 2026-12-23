import * as THREE from 'three'

import { seedUnit } from '../shared/proceduralMath'
import { createMistTexture } from '../shared/softMist'
import { POOL, POOL_Y, poolEdge } from './whaleIslePlaces'
import type { WhaleActing } from './whaleDirector'
import { facingCove } from './whaleIsleLayout'
import { BLOWHOLE, bodyTop, planToWorld, whalePoint } from './whaleShape'

/**
 * 温泉的热气。两处同源：林间的汤池，和岛外那口"海上温泉"——后来你才知道那是喷水孔。
 *
 * 两边随同一次呼吸变浓变淡，不说破，但盯着看的人会发现它们是一起喘的。
 */
const POOL_PUFFS = 34,
  VENT_PUFFS = 16,
  BUBBLES = 22

export interface WhaleSteam {
  group: THREE.Group
  update(acting: Readonly<WhaleActing>, time: number, night: number): void
  dispose(): void
}

export function createWhaleSteam(): WhaleSteam {
  const group = new THREE.Group()
  group.name = '温泉与热气'

  // —— 汤池水面 ——
  const pool = new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2)
  const p = pool.getAttribute('position')
  for (let i = 1; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)),
      r = poolEdge(a)
    p.setXYZ(i, Math.cos(a) * r * POOL.rx, 0, Math.sin(a) * r * POOL.rz)
  }
  const poolUniforms = { poolTime: { value: 0 }, poolNight: { value: 0 } }
  const poolMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
  poolMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, poolUniforms)
    shader.vertexShader = ('varying vec2 vPool;\n' + shader.vertexShader).replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvPool=position.xz;',
    )
    shader.fragmentShader = (
      'uniform float poolTime; uniform float poolNight; varying vec2 vPool;\n' +
      shader.fragmentShader
    )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float r=length(vPool/vec2(${POOL.rx.toFixed(2)},${POOL.rz.toFixed(2)}));
        vec3 water=mix(vec3(.13,.52,.53),vec3(.47,.83,.75),smoothstep(.25,1.,r));
        float ring=sin(length(vPool-vec2(1.1,-.5))*5.-poolTime*1.6)*sin(vPool.x*1.7+poolTime*.5);
        diffuseColor.rgb=water+vec3(.07,.09,.08)*smoothstep(.55,.95,ring);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(.55,.62,.5)*poolNight*.55;`,
      )
  }
  poolMaterial.customProgramCacheKey = () => 'whale-pool-v1'
  const water = new THREE.Mesh(pool, poolMaterial)
  water.name = '林间汤池'
  const [px, pz] = planToWorld(POOL.s, POOL.n)
  water.position.set(px, POOL_Y, pz)
  water.rotation.y = facingCove(POOL.s)
  water.receiveShadow = true
  group.add(water)

  // —— 热气与气泡：始终面向镜头的软圆片 ——
  const total = POOL_PUFFS + VENT_PUFFS + BUBBLES
  const puff = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(1, 1)
  puff.setIndex(quad.index)
  puff.setAttribute('position', quad.getAttribute('position'))
  puff.setAttribute('uv', quad.getAttribute('uv'))
  puff.instanceCount = total
  const spot = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4),
    look = new THREE.InstancedBufferAttribute(new Float32Array(total * 2), 2)
  spot.setUsage(THREE.DynamicDrawUsage)
  look.setUsage(THREE.DynamicDrawUsage)
  puff.setAttribute('spot', spot)
  puff.setAttribute('look', look)
  const map = createMistTexture()
  const uniforms = { map: { value: map }, tone: { value: new THREE.Color(1, 1, 1) } }
  const steamMaterial = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute vec4 spot; attribute vec2 look; varying vec2 vUv; varying vec2 vLook;
      void main(){ vUv=uv; vLook=look;
        vec4 at=viewMatrix*vec4(spot.xyz,1.); at.xy+=position.xy*spot.w;
        gl_Position=projectionMatrix*at; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 tone; varying vec2 vUv; varying vec2 vLook;
      void main(){ float r=length(vUv-.5)*2.;
        // look.y：0 = 软雾团，1 = 边缘清楚的小气泡。
        float a=mix(texture2D(map,vUv).a,1.-smoothstep(.7,1.,r),vLook.y)*vLook.x; if(a<.004)discard;
        gl_FragColor=vec4(tone,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const steam = new THREE.Mesh(puff, steamMaterial)
  steam.name = '热气'
  steam.frustumCulled = false
  steam.renderOrder = 7
  group.add(steam)

  /** 与 `whaleActing` 的睡眠呼吸同一个相位：呼气时浓。 */
  const exhale = (time: number) => 0.62 + 0.38 * Math.sin(time * 0.55 + 1)

  return {
    group,
    update(acting, time, night) {
      poolUniforms.poolTime.value = time
      poolUniforms.poolNight.value = night
      uniforms.tone.value.setRGB(1, 1, 1).multiplyScalar(1 - 0.32 * night)
      const [vx, vy, vz] = whalePoint(BLOWHOLE.s, bodyTop(BLOWHOLE.s), 0, acting)
      const surface = Math.max(0.1, vy)
      // 走起来以后风把热气吹散；喷水那几秒让给水柱。
      const calm =
        (1 - 0.55 * acting.speed) * (acting.spoutAge >= 0 && acting.spoutAge < 5 ? 0.2 : 1)
      for (let i = 0; i < total; i++) {
        const bubble = i >= POOL_PUFFS + VENT_PUFFS
        const atVent = i >= POOL_PUFFS
        const life = bubble ? 1.6 + seedUnit(i * 3.1) : 5 + seedUnit(i * 3.1) * 3
        const shifted = time + seedUnit(i * 5.7) * life
        const round = Math.floor(shifted / life)
        const u = shifted / life - round
        // 每一轮换个冒头的地方。
        const seed = i * 13.7 + (round % 97) * 3.3
        const a = seedUnit(seed) * Math.PI * 2,
          r = Math.sqrt(seedUnit(seed + 1.9))
        const [cx, cy, cz] = atVent ? [vx, surface, vz] : [px, POOL_Y, pz]
        const [rx, rz] = atVent ? [4.6, 3] : [POOL.rx * 0.8, POOL.rz * 0.75]
        const rise = bubble ? 0 : u * (atVent ? 7 : 6.5)
        spot.setXYZW(
          i,
          cx + Math.cos(a) * r * rx - (bubble ? 0 : u * u * (1.6 + acting.speed * 9)),
          cy + rise + 0.1,
          cz + Math.sin(a) * r * rz,
          bubble ? 0.3 + 0.55 * u : (atVent ? 3 : 2.2) + u * (atVent ? 5 : 3.6),
        )
        const born = time - u * life
        look.setXY(
          i,
          bubble
            ? (1 - acting.awake) * 0.7 * Math.sin(Math.PI * Math.min(1, u * 1.15))
            : Math.sin(Math.PI * Math.pow(u, 0.6)) * exhale(born) * (atVent ? 0.5 * calm : 1),
          bubble ? 1 : 0,
        )
      }
      spot.needsUpdate = look.needsUpdate = true
    },
    dispose() {
      for (const item of [pool, poolMaterial, puff, quad, steamMaterial, map]) item.dispose()
    },
  }
}
