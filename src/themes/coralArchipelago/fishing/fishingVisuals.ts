import { CATCH_PRESENTATION } from '../../shared/boatFishing'
import * as THREE from 'three'
import type { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import type { FishingCatch, FishingSnapshot } from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { FISHING_TUNING } from './fishingRules'
import { BLIND_BOX_TUNING } from '../blindBox/blindBoxRules'
import type { Angler, AnglerCue } from './angler'
import { createCatchFish } from './fishModels'
import type { FishingSession } from './fishingSession'

/**
 * 钓鱼的画面：钓点涟漪圈、鱼线、浮标，以及驱动船上钓鱼人（`angler.ts`）的动作。
 *
 * 涟漪圈对标参考视频 探索8/9：白色细圈从圈心慢慢往外扩、越扩越淡，三道错开。
 * 所有钓点共用一个实例化网格，一次绘制；浮标的假咬水花（白）和真咬水花（橙红，
 * 视频里咬钩时的红圈）是同一个网格里多出来的一个实例。
 *
 * 抛竿那一下浮标从竿梢沿弧线飞到落点；收线时鱼往画面左右冲，浮标被拖向那一侧。
 */

const MAX_SPOTS = 8
const RING_SCALE = FISHING_TUNING.spotRadius * 1.25
/**
 * 涟漪实例的种类（着色器里的 `aGlow`）：钓点、正在钓的钓点、假咬水花、真咬水花、
 * 鱼汛钓点（金色、转得快，T5）、已揭开的宝物点（淡金、慢慢地亮，T6a）。
 */
const RING_SPOT = 0,
  RING_FOCUS = 1,
  RING_NIBBLE = 2,
  RING_BITE = 3,
  RING_FRENZY = 4,
  RING_TREASURE = 5
/** 涟漪网格的实例上限：钓点 + 水花两圈 + 宝物点。 */
const MAX_RINGS = MAX_SPOTS + 8
/** 浮标从竿梢飞到落点的秒数；钓鱼人甩竿的姿势也持续这么久。 */
const CAST_FLIGHT = 0.5
/** 鱼冲的时候浮标被拖开多远。 */
const RUN_DRAG = 1.6
/**
 * 钓上来那一下：鱼从浮标处跃出水面（一圈白水花），沿弧线落进钓鱼人手里（`LEAP_SECONDS`），
 * 再举过头顶 `HOLD_SECONDS`。两段时长由统一庆祝时间线决定，与 `Game` 钓上鱼时镜头推近停留的时长一致。
 */
const LEAP_SECONDS = CATCH_PRESENTATION.leap
const HOLD_SECONDS = CATCH_PRESENTATION.duration - LEAP_SECONDS
/**
 * 多大的鱼改成抱在胸前：手里的鱼按体长放大（约 0.9～1.3 米，和坐着的人一样高），
 * 60 厘米往上的鱼、以及竖着比人还高的翻车鱼，举过头就把帽子和头整个吞进去。魟是扁的，
 * 多大都举过头（抱在胸前像端着一张桌面）。
 */
export const HUG_SIZE_CM = 60
export const hugsCatch = (fish: Pick<FishingCatch, 'sizeCm' | 'look'>) =>
  fish.look.shape !== 'ray' && (fish.sizeCm >= HUG_SIZE_CM || fish.look.shape === 'disc')

function createRings(ctx: LowPolyModelContext, time: { value: number }) {
  const geometry = ctx.geometry(new THREE.PlaneGeometry(2, 2))
  geometry.rotateX(-Math.PI / 2)
  const phase = new Float32Array(MAX_RINGS)
  const glow = new Float32Array(MAX_RINGS)
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1))
  geometry.setAttribute('aGlow', new THREE.InstancedBufferAttribute(glow, 1))
  const material = ctx.material(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: time },
      vertexShader: `
        attribute float aPhase;
        attribute float aGlow;
        varying vec2 vUv;
        varying float vPhase;
        varying float vGlow;
        void main() {
          vUv = uv * 2.0 - 1.0;
          vPhase = aPhase;
          vGlow = aGlow;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying float vPhase;
        varying float vGlow;
        void main() {
          float r = length(vUv);
          if (r > 1.0) discard;
          float treasure = step(4.5, vGlow);
          float frenzy = step(3.5, vGlow) * (1.0 - treasure);
          float splash = step(1.5, vGlow) * (1.0 - step(3.5, vGlow));
          float bite = step(2.5, vGlow) * (1.0 - step(3.5, vGlow));
          // 水花圈比钓点圈快五倍；鱼汛圈快一倍多；宝物圈慢慢地扩。
          float speed = mix(mix(mix(0.22, 1.1, splash), 0.5, frenzy), 0.14, treasure);
          float alpha = 0.0;
          for (int k = 0; k < 3; k++) {
            float p = fract(uTime * speed + float(k) / 3.0 + vPhase);
            float width = mix(0.022, 0.06, splash) + p * 0.02 + frenzy * 0.012;
            alpha += smoothstep(width, 0.0, abs(r - p)) * (1.0 - p) * smoothstep(0.0, 0.12, p);
          }
          // 圈心一点淡淡的亮：水下有鱼群的那种若隐若现；宝物点的亮更明显，一呼一吸。
          float core = (1.0 - smoothstep(0.0, 0.35, r));
          alpha += core * 0.08 * (1.0 - splash) * (1.0 - treasure);
          alpha += core * treasure * (0.35 + 0.2 * sin(uTime * 2.4));
          vec3 tint = mix(vec3(1.0), vec3(0.96, 0.42, 0.3), bite);
          tint = mix(tint, vec3(1.0, 0.78, 0.3), frenzy);
          tint = mix(tint, vec3(1.0, 0.9, 0.55), treasure);
          float strength = mix(mix(0.55, 0.95, min(vGlow, 1.0)), 1.0, max(splash, max(frenzy, treasure)));
          gl_FragColor = vec4(tint, alpha * strength);
        }`,
    }),
  )
  const mesh = new THREE.InstancedMesh(geometry, material, MAX_RINGS)
  mesh.name = 'Fishing spot ripples'
  mesh.renderOrder = 5
  mesh.frustumCulled = false
  mesh.count = 0
  return { mesh, phase, glow }
}

function createTackle(ctx: LowPolyModelContext) {
  const group = new THREE.Group()
  group.name = 'Fishing tackle'
  group.visible = false
  const bobber = new THREE.Group()
  const top = new THREE.Mesh(
    ctx.geometry(new THREE.SphereGeometry(0.16, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)),
    ctx.material(new THREE.MeshStandardMaterial({ color: 0xe5483b, roughness: 0.5 })),
  )
  const bottom = new THREE.Mesh(
    ctx.geometry(new THREE.SphereGeometry(0.16, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)),
    ctx.material(new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.5 })),
  )
  bobber.add(top, bottom)
  const linePoints = new Float32Array(16 * 3)
  const lineGeometry = ctx.geometry(new THREE.BufferGeometry())
  lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePoints, 3))
  const line = new THREE.Line(
    lineGeometry,
    ctx.material(
      new THREE.LineBasicMaterial({ color: 0xf4f1e6, transparent: true, opacity: 0.85 }),
    ),
  )
  line.frustumCulled = false
  group.add(bobber, line)
  return { group, bobber, line, linePoints }
}

export function createFishingVisuals(
  ctx: LowPolyModelContext,
  root: THREE.Object3D,
  session: FishingSession,
  time: { value: number },
) {
  const rings = createRings(ctx, time)
  const tackle = createTackle(ctx)
  // 跃出水面的那条鱼：和钓鱼人手里举的是同一套按鱼种的模型（`fishModels.ts`）。
  const leap = createCatchFish(ctx, 'Leaping catch')
  const alongside = createCatchFish(ctx, 'Whale shark encounter')
  root.add(rings.mesh, tackle.group, leap.group, alongside.group)
  const matrix = new THREE.Matrix4()
  const tip = new THREE.Vector3()
  const float = new THREE.Vector3()
  /** 浮标最后在水面上的位置：鱼从这里跃出来。 */
  const lastFloat = new THREE.Vector3()
  const hands = new THREE.Vector3()
  const previousLeap = new THREE.Vector3()
  const drag = { x: 0, z: 0 }
  let lastTime = 0,
    flight = Infinity,
    holding = Infinity,
    hadBobber = false,
    facing = 0
  return {
    /**
     * `angler` 是船上的钓鱼人（挂在船体里）；没有的话只画钓点圈和浮标。
     * 先推钓鱼人的动作，再从它的竿梢拉鱼线。
     */
    update(t: number, boat: BoatPose, angler?: Angler) {
      const visualTime = session.elapsedSeconds
      const dt = Math.min(0.1, Math.max(0, visualTime - lastTime))
      lastTime = visualTime
      // 普通钓点、钓场钓点，加上跟船钓点（规划 1.15.0）。
      const spots = session.visibleSpots.slice(0, MAX_SPOTS)
      const focus = session.activeSpot
      spots.forEach((spot, i) => {
        // 新钓点在一秒半里淡入地长出来，不是凭空出现。
        const grow = Math.min(1, spot.age / 1.5)
        matrix.makeScale(RING_SCALE * (0.6 + 0.4 * grow), 1, RING_SCALE * (0.6 + 0.4 * grow))
        matrix.setPosition(spot.x, 0.06, spot.z)
        rings.mesh.setMatrixAt(i, matrix)
        rings.phase[i] = (spot.id * 0.37) % 1
        rings.glow[i] = spot.kind === 'frenzy' ? RING_FRENZY : spot === focus ? RING_FOCUS : RING_SPOT
      })
      let count = spots.length
      // 漂流瓶揭开的宝物点：一圈淡金色的光，提醒孩子开船过去。
      for (const treasure of session.revealedTreasures) {
        if (count >= MAX_RINGS - 2) break
        matrix.makeScale(RING_SCALE * 0.8, 1, RING_SCALE * 0.8)
        matrix.setPosition(treasure.x, 0.07, treasure.z)
        rings.mesh.setMatrixAt(count, matrix)
        rings.phase[count] = 0
        rings.glow[count] = RING_TREASURE
        count++
      }
      // 开着、还没去过的钓场：一大圈淡金色的光，海上远远看得见（到过以后就由它自己的钓点代替）。
      for (const site of session.pendingGrounds) {
        if (count >= MAX_RINGS - 1) break
        matrix.makeScale(RING_SCALE * 2.6, 1, RING_SCALE * 2.6)
        matrix.setPosition(site.x, 0.07, site.z)
        rings.mesh.setMatrixAt(count, matrix)
        rings.phase[count] = 0
        rings.glow[count] = RING_TREASURE
        count++
      }

      const bobber = session.bobber
      const snapshot = session.snapshot()
      const box = session.boxScene
      const hook = box ? boxHookPoint(session, box, boat) : null
      // 浮标刚出现 = 刚抛出去：开始飞行；刚钓到 = 开始举鱼。
      if (bobber && !hadBobber) flight = 0
      hadBobber = Boolean(bobber)
      flight += dt
      holding = snapshot?.phase === 'result' ? (snapshot.elapsed ?? Infinity) : Infinity

      // 钓鱼人朝浮标（没抛出去时朝钓点）转身；开船时朝船头。开箱时朝箱子。
      const target = bobber ?? focus
      if (box) facing = Math.atan2(box.side.x - boat.x, box.side.z - boat.z) - boat.heading
      else if (snapshot?.phase === 'result' && snapshot.outcome === 'caught')
        facing = session.presentationFacing - boat.heading
      else if (target && (session.engaged || snapshot?.phase === 'ready'))
        facing = Math.atan2(target.x - boat.x, target.z - boat.z) - boat.heading
      else facing = 0
      if (angler) {
        angler.update(
          visualTime,
          dt,
          anglerCue(snapshot, flight, holding),
          facing,
          snapshot?.phase === 'result' ? snapshot.catch?.look : undefined,
          snapshot?.phase === 'result' && snapshot.catch
            ? THREE.MathUtils.clamp(0.85 + snapshot.catch.sizeCm / 250, 0.9, 1.3)
            : undefined,
        )
        angler.rodTip(tip)
      }

      tackle.group.visible =
        (session.engaged && snapshot?.phase !== 'result' && snapshot?.phase !== 'box') ||
        hook !== null
      if (hook) {
        // 开箱（规划 1.15.0 §12.4）：先收线（浮标从落点拉回竿梢）、再把钩子甩到箱子上、钩住以后
        // 收杆把箱子拉到船边。鱼线从竿梢拉到钩子；没有浮标。
        tackle.bobber.visible = false
        drag.x = drag.z = 0
        const sag = hook.slack
        for (let i = 0; i < 16; i++) {
          const s = i / 15
          tackle.linePoints.set(
            [
              THREE.MathUtils.lerp(tip.x, hook.x, s),
              THREE.MathUtils.lerp(tip.y, hook.y, s) - Math.sin(Math.PI * s) * sag,
              THREE.MathUtils.lerp(tip.z, hook.z, s),
            ],
            i * 3,
          )
        }
        if (hook.flying) {
          // 钩子在空中：从竿梢沿弧线飞向箱子。
          const s = hook.flight
          for (let i = 0; i < 16; i++) {
            const k = (i / 15) * s
            tackle.linePoints.set(
              [
                THREE.MathUtils.lerp(tip.x, hook.targetX, k),
                THREE.MathUtils.lerp(tip.y, hook.targetY, k) + Math.sin(Math.PI * k) * 1.2,
                THREE.MathUtils.lerp(tip.z, hook.targetZ, k),
              ],
              i * 3,
            )
          }
        }
      } else if (session.engaged && bobber) {
        const reel = bobber.progress
        // 鱼冲的时候浮标被拖向那一侧，冲完慢慢回来。
        const style = RUN_STYLE[bobber.behavior]
        const k = 1 - Math.exp(-dt * (bobber.runX || bobber.runZ ? 2.5 * style.snap : 1.2))
        drag.x += (bobber.runX * RUN_DRAG * style.reach - drag.x) * k
        drag.z += (bobber.runZ * RUN_DRAG * style.reach - drag.z) * k
        const jitter = bobber.clamped ? 0 : bobber.struggling ? 0.25 * style.shake : 0.04
        const toward = Math.atan2(bobber.x - boat.x, bobber.z - boat.z)
        float.set(
          THREE.MathUtils.lerp(bobber.x + drag.x, boat.x + Math.sin(toward) * 1.1, reel) +
            Math.sin(t * 9.1) * jitter,
          0,
          THREE.MathUtils.lerp(bobber.z + drag.z, boat.z + Math.cos(toward) * 1.1, reel) +
            Math.cos(t * 7.3) * jitter,
        )
        const dip =
          bobber.motion === 'bite'
            ? -0.22
            : bobber.motion === 'nibble'
              ? nibbleDip(bobber.nibbleKind, bobber.nibbleT)
              : bobber.motion === 'reeling'
                ? bobber.clamped
                  ? -0.18
                  : -0.12
                : 0
        float.y = 0.06 + Math.sin(t * 2.3) * 0.03 + dip
        if (flight < CAST_FLIGHT && angler) {
          // 从竿梢沿抛物线飞出去。
          const s = flight / CAST_FLIGHT
          float.set(
            THREE.MathUtils.lerp(tip.x, float.x, s),
            THREE.MathUtils.lerp(tip.y, float.y, s) + Math.sin(Math.PI * s) * 1.2,
            THREE.MathUtils.lerp(tip.z, float.z, s),
          )
        }
        tackle.bobber.visible = true
        tackle.bobber.position.copy(float)
        lastFloat.set(float.x, 0, float.z)
        // 假咬一圈白水花，真咬一圈橙红水花。
        if (bobber.motion === 'nibble' || bobber.motion === 'bite') {
          const splash =
            bobber.motion === 'nibble' ? (NIBBLE_SPLASH[bobber.nibbleKind ?? 'dip'] ?? 1.4) : 1.4
          matrix.makeScale(splash, 1, splash)
          matrix.setPosition(float.x, 0.07, float.z)
          rings.mesh.setMatrixAt(count, matrix)
          rings.phase[count] = 0
          rings.glow[count] = bobber.motion === 'bite' ? RING_BITE : RING_NIBBLE
          count++
        }
        // 鱼线：竿梢到浮标，收线时绷直、漂着时有一点下垂、飞行中拉直。
        const sag = flight < CAST_FLIGHT || bobber.motion === 'reeling' ? 0.05 : 0.35
        for (let i = 0; i < 16; i++) {
          const s = i / 15
          tackle.linePoints.set(
            [
              THREE.MathUtils.lerp(tip.x, float.x, s),
              THREE.MathUtils.lerp(tip.y, float.y + 0.12, s) - Math.sin(Math.PI * s) * sag,
              THREE.MathUtils.lerp(tip.z, float.z, s),
            ],
            i * 3,
          )
        }
      } else {
        tackle.bobber.visible = false
        drag.x = drag.z = 0
        for (let i = 0; i < 16; i++)
          tackle.linePoints.set([tip.x, tip.y - (i / 15) * 0.8, tip.z], i * 3)
      }
      tackle.line.geometry.getAttribute('position').needsUpdate = true

      // 钓上来：鱼从浮标处跃出水面，沿弧线落进钓鱼人手里，接着由钓鱼人举过头顶。
      const leaping =
        angler &&
        holding < LEAP_SECONDS &&
        snapshot?.phase === 'result' &&
        snapshot.catch?.look.shape !== 'shark'
          ? snapshot.catch
          : null
      leap.show(leaping?.look ?? null)
      if (leaping && angler) {
        angler.hands(hands)
        const s = holding / LEAP_SECONDS
        previousLeap.copy(leap.group.position)
        leap.group.position.set(
          THREE.MathUtils.lerp(lastFloat.x, hands.x, s),
          THREE.MathUtils.lerp(0, hands.y, s) + Math.sin(Math.PI * s) * 1.6,
          THREE.MathUtils.lerp(lastFloat.z, hands.z, s),
        )
        // 头朝飞行方向，身子一路扑腾。
        if (s > 0)
          leap.group.lookAt(leap.group.position.clone().multiplyScalar(2).sub(previousLeap))
        leap.animate(t * 16, 1.4)
        matrix.makeScale(2, 1, 2)
        matrix.setPosition(lastFloat.x, 0.07, lastFloat.z)
        rings.mesh.setMatrixAt(count, matrix)
        rings.phase[count] = 0
        rings.glow[count] = RING_NIBBLE
        count++
      }

      const giant =
        snapshot?.phase === 'result' &&
        snapshot.outcome === 'caught' &&
        snapshot.catch?.look.shape === 'shark' &&
        holding < CATCH_PRESENTATION.duration
          ? snapshot.catch
          : null
      alongside.show(giant?.look ?? null, 5)
      if (giant) {
        const heading = session.presentationFacing + Math.PI / 2
        const away = Math.max(0, holding - (CATCH_PRESENTATION.duration - 0.9))
        const offset = 5 + away * 4
        alongside.group.position.set(
          boat.x + Math.sin(heading) * offset,
          -0.7 - Math.max(0, 0.8 - holding) * 2 - away * 3,
          boat.z + Math.cos(heading) * offset,
        )
        alongside.group.rotation.y = heading + Math.PI
        alongside.animate(visualTime * 1.8, 0.5)
      }
      rings.mesh.count = count
      rings.mesh.instanceMatrix.needsUpdate = true
      rings.mesh.geometry.getAttribute('aPhase').needsUpdate = true
      rings.mesh.geometry.getAttribute('aGlow').needsUpdate = true
    },
  }
}

/**
 * 假咬时浮标往下的位移（规划 1.13.0 T3）：小鱼快速轻点一下就弹回，中鱼点一下（原来的样子），
 * 大鱼慢慢往下拖、拖到底再弹回来。`t` 是这一下假咬走到哪了（0～1）。真咬（-0.22）三档一样，
 * 大鱼最深也只拖到 -0.17，不会被看成真咬。
 */
export function nibbleDip(kind: 'tap' | 'dip' | 'drag' | null, t: number): number {
  switch (kind) {
    case 'tap':
      return -0.06 * Math.sin(Math.PI * t)
    case 'drag': {
      // 前 75% 慢慢沉下去，最后 25% 弹回来。
      const sink = t < 0.75 ? Math.sin((t / 0.75) * (Math.PI / 2)) : 1 - (t - 0.75) / 0.25
      return -0.17 * sink
    }
    default:
      return -0.09 * Math.sin(Math.PI * t)
  }
}

/**
 * 收线时浮标被鱼拖动的样子按性格区分（规划 1.13.0 T2）：`reach` 拖多远、`snap` 跟着换向多快、
 * `shake` 抖多凶。长冲拖得远而稳，急转换向快，沉重抖得凶。扒住礁石时浮标沉着、不抖。
 */
const RUN_STYLE: Record<
  'default' | 'glider' | 'clinger' | 'darter' | 'heavy',
  { reach: number; snap: number; shake: number }
> = {
  default: { reach: 1, snap: 1, shake: 1 },
  glider: { reach: 1.45, snap: 0.7, shake: 0.6 },
  clinger: { reach: 0.7, snap: 1, shake: 0.8 },
  darter: { reach: 1, snap: 2.4, shake: 1.1 },
  heavy: { reach: 0.9, snap: 1, shake: 1.8 },
}

/** 假咬水花圈的大小：小鱼小而淡、大鱼大一圈；真咬的橙红圈不变（1.4）。 */
const NIBBLE_SPLASH: Record<'tap' | 'dip' | 'drag', number> = { tap: 0.85, dip: 1.4, drag: 2.1 }

/** 钓鱼状态 → 钓鱼人的动作。`flight` 是抛竿后的秒数，`holding` 是钓到后的秒数。 */
export function anglerCue(
  snapshot: FishingSnapshot | null,
  flight: number,
  holding: number,
): AnglerCue {
  if (!snapshot) return { kind: 'rest' }
  switch (snapshot.phase) {
    case 'ready':
    case 'box-ready':
      return { kind: 'ready' }
    case 'box':
      // 开箱复用钓鱼的动作（规划 §12.4）：收线 → 甩杆 → 收杆拉箱 → 等着看 → 开出来挥手。
      switch (snapshot.stage) {
        case 'retract':
          return { kind: 'reel' }
        case 'hook':
          return { kind: snapshot.elapsed < CAST_FLIGHT ? 'cast' : 'bite' }
        case 'pull':
          return { kind: 'reel' }
        case 'shake':
        case 'pop':
          return { kind: 'ready' }
        case 'reveal':
          return { kind: snapshot.reveal?.tier === 'empty' ? 'ready' : 'wave' }
        case 'card':
          return { kind: 'ready' }
      }
      return { kind: 'ready' }
    case 'casting':
      return { kind: 'windup', power: snapshot.power }
    case 'waiting':
      if (flight < CAST_FLIGHT) return { kind: 'cast' }
      return { kind: snapshot.biting ? 'bite' : snapshot.nibble ? 'nibble' : 'wait' }
    case 'reeling':
      if (snapshot.clamped) return { kind: 'clamp' }
      return snapshot.run !== 0
        ? {
            kind: 'run',
            run: snapshot.run,
            countering: snapshot.countering,
            ...(snapshot.behavior ? { behavior: snapshot.behavior } : {}),
          }
        : { kind: 'reel' }
    case 'found':
      // 找到宝物：朝镜头挥挥手。
      return { kind: 'wave' }
    case 'result':
      if (snapshot.outcome === 'caught' && snapshot.catch?.look.shape === 'shark')
        return { kind: holding < CATCH_PRESENTATION.duration ? 'wave' : 'ready' }
      if (snapshot.outcome === 'caught')
        // 鱼还在空中时人用力一拽、伸手去接；落到手里就举起来——大鱼举不过头，抱在胸前。
        return {
          kind:
            holding < LEAP_SECONDS
              ? 'heave'
              : holding < LEAP_SECONDS + HOLD_SECONDS
                ? snapshot.catch && hugsCatch(snapshot.catch)
                  ? 'hug'
                  : 'hold'
                : 'ready',
        }
      return { kind: snapshot.outcome === 'gave-up' ? 'ready' : 'slump' }
  }
}

/**
 * 开箱时鱼线另一头在哪（规划 1.15.0）：收线时从浮标落点拉回船边；甩杆时钩子飞向箱子；拉箱时
 * 跟着箱子从水里拉到船边。之后（抖箱、开箱）鱼线收起来，返回 null。
 */
export function boxHookPoint(
  session: FishingSession,
  box: NonNullable<FishingSession['boxScene']>,
  boat: BoatPose,
): {
  x: number
  y: number
  z: number
  slack: number
  flying: boolean
  flight: number
  targetX: number
  targetY: number
  targetZ: number
} | null {
  const stages = BLIND_BOX_TUNING.stages
  const at = boxWorldPosition(session, box)
  const base = { slack: 0.05, flying: false, flight: 1, targetX: at.x, targetY: 0.7, targetZ: at.z }
  if (box.stage === 'retract' && box.landing) {
    const s = Math.min(1, box.elapsed / stages.retract)
    return {
      ...base,
      x: THREE.MathUtils.lerp(box.landing.x, boat.x, s),
      y: 0.1 + s * 0.6,
      z: THREE.MathUtils.lerp(box.landing.z, boat.z, s),
    }
  }
  if (box.stage === 'hook') {
    const flight = Math.min(1, box.elapsed / Math.min(stages.hook, CAST_FLIGHT))
    return { ...base, x: at.x, y: 0.7, z: at.z, flying: flight < 1, flight, slack: 0.3 }
  }
  if (box.stage === 'pull') return { ...base, x: at.x, y: 0.7, z: at.z }
  return null
}

/**
 * 正在开的那只箱子此刻在世界里的位置：钩住之前漂在货轮旁边；收杆时从那里拉到船边
 * （`side`）；拉到以后就停在船边。
 */
export function boxWorldPosition(
  session: FishingSession,
  box: NonNullable<FishingSession['boxScene']>,
): { x: number; z: number } {
  const floating = session.freighter?.boxPosition(box.box) ?? box.side
  if (box.stage === 'retract' || box.stage === 'hook') return floating
  if (box.stage === 'pull') {
    const t = Math.min(1, box.elapsed / BLIND_BOX_TUNING.stages.pull)
    const s = t * t * (3 - 2 * t)
    return {
      x: THREE.MathUtils.lerp(floating.x, box.side.x, s),
      z: THREE.MathUtils.lerp(floating.z, box.side.z, s),
    }
  }
  return box.side
}
