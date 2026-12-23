import * as THREE from 'three'

import { seedUnit } from '../shared/proceduralMath'
import type { WhaleActing } from './whaleDirector'
import {
  BLOWHOLE,
  FLUKE_SPAN,
  RESTING_POSE,
  bodyHalfWidth,
  bodyTop,
  flukePoint,
  whalePoint,
} from './whaleShape'

/**
 * 水花：喷水柱、尾鳍淌下的水帘、拍尾的溅射。
 *
 * 全是细圆点，靠数量撑密度（用户在烟花与火山上定下的口味）。位置是"离上次事件多少秒"的
 * 闭式函数，不逐帧累加——冻结在任意一秒截图都一样。
 */
const SPOUT = 1700,
  DRIP = 300,
  SPLASH = 1100
/** 花汛航线上随风飘的花瓣。 */
const PETALS = 420
const GRAVITY = 15

export interface WhaleSpray {
  points: THREE.Points
  /** `petals`：花瓣的多少 0..1。 */
  update(acting: Readonly<WhaleActing>, time: number, daylight: number, petals: number): void
  dispose(): void
}

export function createWhaleSpray(): WhaleSpray {
  const total = SPOUT + DRIP + SPLASH + PETALS
  const position = new Float32Array(total * 3),
    look = new Float32Array(total * 2)
  const geometry = new THREE.BufferGeometry()
  const positionAttribute = new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage),
    lookAttribute = new THREE.BufferAttribute(look, 2).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', positionAttribute)
  geometry.setAttribute('look', lookAttribute)
  const uniforms = { viewportHeight: { value: 1000 }, tone: { value: new THREE.Color(1, 1, 1) } }
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute vec2 look; uniform float viewportHeight; varying float vAlpha; varying float vPetal;
      void main(){ vAlpha=abs(look.y); vPetal=step(look.y,-.0001);
        gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);
        gl_PointSize=clamp(look.x*projectionMatrix[1][1]*viewportHeight*.5,1.5,14.); }`,
    fragmentShader: `uniform vec3 tone; varying float vAlpha; varying float vPetal;
      void main(){ float r=length(gl_PointCoord-.5)*2.;
        float a=(1.-smoothstep(.55,1.,r))*vAlpha; if(a<.01)discard;
        gl_FragColor=vec4(tone*mix(vec3(1.),vec3(1.,.55,.7),vPetal),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const points = new THREE.Points(geometry, material)
  points.name = '喷水与水花'
  points.frustumCulled = false
  points.renderOrder = 6
  const size = new THREE.Vector2()
  points.onBeforeRender = (renderer) => {
    uniforms.viewportHeight.value = renderer.getDrawingBufferSize(size).y
  }

  const put = (i: number, x: number, y: number, z: number, scale: number, alpha: number) => {
    position[i * 3] = x
    position[i * 3 + 1] = y
    position[i * 3 + 2] = z
    look[i * 2] = scale
    look[i * 2 + 1] = alpha
  }

  return {
    points,
    update(acting, time, daylight, petals) {
      const spouting = acting.spoutAge >= 0 && acting.spoutAge < 5
      const dripping = acting.tail > 0.25
      const splashing = acting.slapAge >= 0 && acting.slapAge < 4 && acting.lift < 0.1
      // 整头鲸出水、落水：水花沿着身体两侧一起炸开。
      const breaching = acting.breachAge >= 0 && acting.breachAge < 5.5
      points.visible = spouting || dripping || splashing || breaching || petals > 0
      if (!points.visible) return
      look.fill(0)
      uniforms.tone.value.setRGB(1, 1, 1).multiplyScalar(0.5 + 0.5 * daylight)

      if (spouting) {
        const [ox, oy, oz] = whalePoint(BLOWHOLE.s, bodyTop(BLOWHOLE.s), 0, acting)
        for (let i = 0; i < SPOUT; i++) {
          // 一口气分两股：先猛后弱，共 1.5 秒。
          const birth = Math.pow(seedUnit(i * 1.7), 1.5) * 1.5
          const age = acting.spoutAge - birth
          if (age < 0) continue
          const life = 2.2 + seedUnit(i * 3.3) * 1.7
          if (age > life) continue
          const jet = i % 2 ? 1 : -1
          const angle = seedUnit(i * 5.1) * Math.PI * 2
          const loose = Math.pow(seedUnit(i * 7.9), 1.6)
          const vy =
            (112 - loose * 26) * (0.55 + 0.45 * Math.sqrt(seedUnit(i * 2.7))) * (1 - birth * 0.2)
          // 空气阻力：很快冲到顶，然后飘散、慢慢落。
          const drag = 1.7
          const reach = (1 - Math.exp(-drag * age)) / drag
          const spread = 2 + loose * 26
          const y = oy + vy * reach - 0.5 * GRAVITY * 0.42 * age * age
          if (y < 0.1) continue
          put(
            i,
            ox + Math.cos(angle) * spread * reach - (0.8 + 5.5 * acting.speed) * age * age * 0.28,
            y,
            oz + jet * 5 * reach + Math.sin(angle) * spread * reach,
            0.5 + seedUnit(i * 9.7) * 0.6 + age * 0.42,
            0.86 * Math.min(1, age * 9) * Math.pow(1 - age / life, 0.9),
          )
        }
      }
      if (dripping) {
        for (let i = 0; i < DRIP; i++) {
          const v = (seedUnit(i * 2.3) * 2 - 1) * 0.96
          const life = 1.5
          const age = (time * 0.8 + seedUnit(i * 4.9) * life) % life
          const [s, y, n] = flukePoint(v, 0.94 - seedUnit(i * 6.1) * 0.5, 1)
          const [wx, wy, wz] = whalePoint(s, y, n, acting)
          const fall = wy - 0.5 * GRAVITY * age * age
          if (fall < 0.1) continue
          put(
            DRIP_AT + i,
            wx,
            fall,
            wz,
            0.34 + seedUnit(i * 8.3) * 0.26,
            0.8 * Math.min(1, (acting.tail - 0.25) * 4),
          )
        }
      }
      if (breaching) {
        for (let i = 0; i < SPLASH; i++) {
          const s = -104 + seedUnit(i * 1.9) * 226
          const side = i % 3 ? 1 : -1
          const [wx, , wz] = whalePoint(s, -8, side * (bodyHalfWidth(s) + 14), STRAIGHT)
          const age = acting.breachAge - seedUnit(i * 4.3) * 0.9
          if (age < 0) continue
          const vy = 14 + Math.pow(seedUnit(i * 7.1), 1.5) * 34
          const y = vy * age - 0.5 * GRAVITY * age * age
          if (y < 0) continue
          const out = 3 + seedUnit(i * 9.9) * 13
          put(
            SPLASH_AT + i,
            wx + (seedUnit(i * 5.3) - 0.5) * 9 * age,
            y,
            wz + side * out * age,
            0.7 + seedUnit(i * 8.7) * 1.1,
            0.92 * (1 - THREE.MathUtils.smoothstep(age, 2.2, 4.4)),
          )
        }
      } else if (splashing) {
        const flat = { ...acting, tail: 0, fluke: 0 }
        for (let i = 0; i < SPLASH; i++) {
          const v = (seedUnit(i * 1.9) * 2 - 1) * 1.02
          const [s, , n] = flukePoint(Math.max(-1, Math.min(1, v)), seedUnit(i * 3.7), 1)
          const [wx, , wz] = whalePoint(s, -7, n, flat)
          const a = seedUnit(i * 5.3) * Math.PI * 2
          const vy = 10 + Math.pow(seedUnit(i * 7.1), 1.8) * 30
          const age = acting.slapAge
          const y = vy * age - 0.5 * GRAVITY * age * age
          if (y < 0) continue
          const out = 2.5 + seedUnit(i * 9.9) ** 2 * 11 + (Math.abs(v) * FLUKE_SPAN) / 14
          put(
            SPLASH_AT + i,
            wx + Math.cos(a) * out * age,
            y,
            wz + Math.sin(a) * out * age,
            0.6 + seedUnit(i * 8.7) * 0.95,
            0.9 * (1 - THREE.MathUtils.smoothstep(age, 1.4, 3.2)),
          )
        }
      }
      if (petals > 0) {
        for (let i = 0; i < PETALS; i++) {
          // 从船头方向吹来，边走边打旋、慢慢落。
          const life = 15 + seedUnit(i * 3.7) * 9
          const u = THREE.MathUtils.euclideanModulo(time / life + seedUnit(i * 1.3), 1)
          const sway = time * (0.8 + seedUnit(i * 2.9)) + i
          put(
            PETALS_AT + i,
            150 - u * 300 + Math.sin(sway) * 3,
            4 + (1 - u) * 26 * seedUnit(i * 6.1) + Math.sin(sway * 1.7) * 1.2,
            -52 + seedUnit(i * 8.9) * 160 + Math.cos(sway * 0.7) * 4,
            0.62 + seedUnit(i * 4.1) * 0.4,
            -0.9 * petals * Math.sin(Math.PI * u),
          )
        }
      }
      positionAttribute.needsUpdate = true
      lookAttribute.needsUpdate = true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
const DRIP_AT = SPOUT,
  SPLASH_AT = SPOUT + DRIP,
  PETALS_AT = SPLASH_AT + SPLASH
const STRAIGHT = RESTING_POSE
