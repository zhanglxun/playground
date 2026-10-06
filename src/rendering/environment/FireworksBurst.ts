import * as THREE from 'three'

/**
 * 入夜烟花：每个游戏日第一次入夜时放一场「三连发」。
 *
 * 一场 = 三枚礼花弹依次升空：左右两枚彩色的先放，压轴的金色大球最后、最高、最大。
 * 每枚都有「升空 → 炸开 → 慢慢垂落 → 闪烁熄灭」四段，升空那一秒是让玩家抬眼的预告。
 *
 * 和旧版（单发 40 粒、1.2 秒）相比，有三处是结构性的改动：
 *
 * - **尺寸按画幅走。** 各主题的 `viewHeight` 从 60 到 300 不等，
 *   固定世界尺寸的烟花在翡翠孤峰、黑沙火山岸里只剩一小撮。这里一切长度都以「当前可见画面高度」
 *   为单位，在哪个主题、缩放到多少，烟花在屏幕上都一样大，并且放在画面中线偏上的天空里。
 * - **按显示帧、墙钟时间推进。** 触发判定跟着天气走 `fixedUpdate`（`observe`），粒子运动挂在
 *   渲染帧上（`advance`）。20Hz 的固定步长会让粒子一格一格地跳；而且烟花是一场「秀」，
 *   不是模拟——暂停时不该冻在半空，4 倍速时也不该快进成一闪。
 * - **只用细小的圆点。** 曾试过把星点沿速度拉成菱形拖尾、炸点加一团光晕，目验是「太粗、
 *   片状物太夸张」，失去了烟花的颗粒感。星点直径约为画面高度的 0.5%（和最早单发版在悉尼
 *   画幅下的 0.18 半径一致），密度靠数量撑，不靠单颗变大。
 * - **发光而不是上色。** 加色混合、不受雾、不走色调映射，夜里才亮得起来；旧版的
 *   MeshBasicMaterial 吃了夜雾，看上去是暗黄绿色的小点。
 */

/** 每枚礼花弹的编排；长度单位都是「可见画面高度」的比例。 */
interface ShellPlan {
  /** 本场开始后多久点火（秒）。 */
  delay: number
  /** 沿屏幕水平方向的偏移。 */
  lateral: number
  /** 炸点在画面中线以上多高。 */
  height: number
  /** 炸开后的最大半径。 */
  radius: number
  count: number
  color: number
  /** 混进去的第二种颜色占比（其余为主色）。 */
  accent: number
  accentShare: number
  /** 闪烁熄灭的星点占比。 */
  crackleShare: number
  /** 星点寿命（秒），每粒再随机加最多 `lifeJitter`。 */
  life: number
  lifeJitter: number
}

const SHOW: readonly ShellPlan[] = [
  {
    delay: 0,
    lateral: -0.2,
    height: 0.17,
    radius: 0.1,
    count: 72,
    color: 0xff5f8f,
    accent: 0xfff1d6,
    accentShare: 0.2,
    crackleShare: 0.3,
    life: 2.1,
    lifeJitter: 0.7,
  },
  {
    delay: 0.65,
    lateral: 0.21,
    height: 0.2,
    radius: 0.1,
    count: 72,
    color: 0x52e0ff,
    accent: 0xb9ffd8,
    accentShare: 0.25,
    crackleShare: 0.3,
    life: 2.1,
    lifeJitter: 0.7,
  },
  {
    delay: 1.45,
    lateral: 0.01,
    height: 0.25,
    radius: 0.15,
    count: 132,
    color: 0xffc94d,
    accent: 0xfff6dc,
    accentShare: 0.3,
    crackleShare: 0.55,
    life: 2.7,
    lifeJitter: 0.9,
  },
]

const NIGHT_DAYLIGHT_THRESHOLD = 0.15
const ASCENT_SECONDS = 1
/** 炸开后的空气阻力：速度按 e^(-k·t) 衰减，半径收敛到 v0/k，形成先猛后缓的「绽放」。 */
const STAR_DRAG = 2.1
/** 重力很小——星点要「垂落」而不是「掉下去」。单位：画面高度/秒²。 */
const STAR_GRAVITY = 0.055
const SPARK_GRAVITY = 0.12
const SPARKS_PER_SECOND = 34
const SPARK_LIFE = 0.55
/** 粒子半径，单位是可见画面高度。 */
const STAR_SIZE = 0.0024
const FINALE_STAR_SIZE = 0.0027
const ROCKET_SIZE = 0.003
const SPARK_SIZE = 0.0016
const MAX_PARTICLES = 448
/** 掉帧或切回标签页时，一帧最多推进这么久，避免粒子瞬移。 */
const MAX_STEP_SECONDS = 1 / 20
/** 俯角太陡时，竖直抬升在屏幕上几乎不显高；夹住下限，免得炸点被抬到天上去。 */
const MIN_HORIZONTAL_FORWARD = 0.35

const KIND_ROCKET = 0
const KIND_STAR = 1
const KIND_SPARK = 2

const ROCKET_COLOR = new THREE.Color(0xffd9a0)
const SPARK_COLOR = new THREE.Color(0xffb46b)
const WHITE = new THREE.Color(0xffffff)
const UP = new THREE.Vector3(0, 1, 0)

interface PendingShell {
  at: number
  plan: ShellPlan
  ground: THREE.Vector3
  burst: THREE.Vector3
  unit: number
}

export class FireworksBurst {
  private readonly pool: THREE.InstancedMesh

  // 粒子数据按「结构数组」存；存活的粒子每帧被压实写进实例 0..n-1，`pool.count = n`。
  private readonly kind = new Uint8Array(MAX_PARTICLES)
  private readonly alive = new Uint8Array(MAX_PARTICLES)
  private readonly age = new Float32Array(MAX_PARTICLES)
  private readonly life = new Float32Array(MAX_PARTICLES)
  private readonly size = new Float32Array(MAX_PARTICLES)
  private readonly crackle = new Uint8Array(MAX_PARTICLES)
  private readonly seed = new Float32Array(MAX_PARTICLES)
  /** 本粒子的长度单位（触发时的可见画面高度）。 */
  private readonly unit = new Float32Array(MAX_PARTICLES)
  private readonly positions: THREE.Vector3[] = []
  private readonly velocities: THREE.Vector3[] = []
  private readonly colors: THREE.Color[] = []

  private readonly pending: PendingShell[] = []
  /** 升空中的礼花弹；`head` 是它头部亮点的粒子下标（池满时为 -1，只放尾焰）。 */
  private readonly rockets: (PendingShell & { head: number; sparkCarry: number })[] = []
  private showClock = 0
  private lastTriggeredDayIndex = -1

  private readonly dummy = new THREE.Object3D()
  private readonly tint = new THREE.Color()
  private readonly rocketHead = new THREE.Vector3()
  private readonly cameraRight = new THREE.Vector3()
  private readonly cameraForward = new THREE.Vector3()

  constructor(
    private readonly scene: THREE.Scene,
    private readonly random: () => number = Math.random,
  ) {
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    })
    this.pool = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), material, MAX_PARTICLES)
    // 粒子满天飞，几何自身的包围球不代表实例的位置。
    this.pool.frustumCulled = false
    this.pool.renderOrder = 10
    this.pool.count = 0
    this.pool.visible = false
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      this.positions.push(new THREE.Vector3())
      this.velocities.push(new THREE.Vector3())
      this.colors.push(new THREE.Color())
      this.pool.setColorAt(index, WHITE)
    }
    scene.add(this.pool)
  }

  /** 跟着天气在 `fixedUpdate` 里调用：只负责判断「该不该开场」，并按此刻的镜头定好炸点。 */
  observe(
    daylight: number,
    dayIndex: number,
    viewTarget: THREE.Vector3,
    camera: THREE.OrthographicCamera,
  ): void {
    if (daylight >= NIGHT_DAYLIGHT_THRESHOLD || dayIndex === this.lastTriggeredDayIndex) return
    this.lastTriggeredDayIndex = dayIndex
    this.startShow(viewTarget, camera)
  }

  /** 每个渲染帧调用，传墙钟时间。 */
  advance(realDeltaSeconds: number): void {
    const busy = this.pending.length > 0 || this.rockets.length > 0 || this.pool.count > 0
    if (!busy) return

    const dt = Math.min(Math.max(realDeltaSeconds, 0), MAX_STEP_SECONDS)
    this.showClock += dt

    while (this.pending.length > 0 && this.pending[0]!.at <= this.showClock) {
      const shell = this.pending.shift()!
      this.launch(shell)
    }

    this.stepRockets(dt)
    this.stepParticles(dt)
  }

  /** 当前在画的粒子数（测试与调试用）。 */
  get activeParticleCount(): number {
    return this.pool.count
  }

  /** 当前存活粒子离 `center` 最远的距离（测试用，验证尺寸跟画幅走）。 */
  measureSpread(center: THREE.Vector3): number {
    let max = 0
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      if (this.alive[index] && this.kind[index] === KIND_STAR) {
        max = Math.max(max, this.positions[index]!.distanceTo(center))
      }
    }
    return max
  }

  private startShow(viewTarget: THREE.Vector3, camera: THREE.OrthographicCamera): void {
    const unit = (camera.top - camera.bottom) / Math.max(camera.zoom, 0.01)
    camera.updateMatrixWorld()
    camera.getWorldDirection(this.cameraForward)
    const horizontal = Math.max(
      Math.hypot(this.cameraForward.x, this.cameraForward.z),
      MIN_HORIZONTAL_FORWARD,
    )
    // 屏幕水平方向在地面上的投影：镜头前向与世界上方的叉积。
    this.cameraRight.crossVectors(this.cameraForward, UP)
    if (this.cameraRight.lengthSq() < 1e-6) this.cameraRight.set(1, 0, 0)
    this.cameraRight.normalize()

    this.showClock = 0
    this.pending.length = 0
    for (const plan of SHOW) {
      const ground = viewTarget.clone().addScaledVector(this.cameraRight, plan.lateral * unit)
      // 正交镜头下，竖直抬升 h 在屏幕上显高 h·cos(俯角)；反过来除掉，炸点才落在想要的屏幕高度。
      const burst = ground.clone().addScaledVector(UP, (plan.height * unit) / horizontal)
      this.pending.push({ at: plan.delay, plan, ground, burst, unit })
    }
  }

  private launch(shell: PendingShell): void {
    const index = this.allocate()
    if (index >= 0) {
      this.kind[index] = KIND_ROCKET
      this.age[index] = 0
      this.life[index] = ASCENT_SECONDS
      this.size[index] = ROCKET_SIZE * shell.unit
      this.unit[index] = shell.unit
      this.crackle[index] = 0
      this.positions[index]!.copy(shell.ground)
      this.velocities[index]!.set(0, 0, 0)
      this.colors[index]!.copy(ROCKET_COLOR)
    }
    this.rockets.push({ ...shell, at: this.showClock, head: index, sparkCarry: 0 })
  }

  private stepRockets(dt: number): void {
    for (let r = this.rockets.length - 1; r >= 0; r -= 1) {
      const rocket = this.rockets[r]!
      const t = Math.min((this.showClock - rocket.at) / ASCENT_SECONDS, 1)
      // 先快后慢的减速上升，到顶时几乎停住——那一瞬的停顿就是「要炸了」的预告。
      const eased = 1 - (1 - t) ** 3
      const head = this.rocketHead.lerpVectors(rocket.ground, rocket.burst, eased)
      if (rocket.head >= 0) this.positions[rocket.head]!.copy(head)

      rocket.sparkCarry += SPARKS_PER_SECOND * dt * (1 - t * 0.6)
      while (rocket.sparkCarry >= 1) {
        rocket.sparkCarry -= 1
        this.spawnSpark(head, rocket.unit)
      }

      if (t >= 1) {
        if (rocket.head >= 0) this.alive[rocket.head] = 0
        this.explode(rocket)
        this.rockets.splice(r, 1)
      }
    }
  }

  private spawnSpark(origin: THREE.Vector3, unit: number): void {
    const index = this.allocate()
    if (index < 0) return
    this.kind[index] = KIND_SPARK
    this.age[index] = 0
    this.life[index] = SPARK_LIFE * (0.6 + this.random() * 0.6)
    this.size[index] = SPARK_SIZE * unit * (0.7 + this.random() * 0.6)
    this.unit[index] = unit
    this.crackle[index] = this.random() < 0.5 ? 1 : 0
    this.seed[index] = this.random() * 1000
    this.positions[index]!.copy(origin)
    this.velocities[index]!.set(
      (this.random() - 0.5) * 0.03 * unit,
      -0.02 * unit * this.random(),
      (this.random() - 0.5) * 0.03 * unit,
    )
    this.colors[index]!.copy(SPARK_COLOR)
  }

  private explode(rocket: PendingShell): void {
    const { plan, burst, unit } = rocket
    const finale = plan === SHOW[SHOW.length - 1]
    const main = new THREE.Color(plan.color)
    const accent = new THREE.Color(plan.accent)
    const speed = plan.radius * unit * STAR_DRAG
    for (let n = 0; n < plan.count; n += 1) {
      const index = this.allocate()
      if (index < 0) break
      // 球面均匀分布：正交镜头下投成一个实心的圆盘，读作一朵「球花」。
      const z = this.random() * 2 - 1
      const phi = this.random() * Math.PI * 2
      const ring = Math.sqrt(1 - z * z)
      const v0 = speed * (0.88 + this.random() * 0.12)
      this.kind[index] = KIND_STAR
      this.age[index] = 0
      this.life[index] = plan.life + this.random() * plan.lifeJitter
      this.size[index] = (finale ? FINALE_STAR_SIZE : STAR_SIZE) * unit
      this.unit[index] = unit
      this.crackle[index] = this.random() < plan.crackleShare ? 1 : 0
      this.seed[index] = this.random() * 1000
      this.positions[index]!.copy(burst)
      this.velocities[index]!.set(ring * Math.cos(phi) * v0, z * v0, ring * Math.sin(phi) * v0)
      this.colors[index]!.copy(this.random() < plan.accentShare ? accent : main)
    }
  }

  private stepParticles(dt: number): void {
    const drag = Math.exp(-STAR_DRAG * dt)
    let drawn = 0
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      if (!this.alive[index]) continue
      const kind = this.kind[index]!
      const unit = this.unit[index]!
      const position = this.positions[index]!
      const velocity = this.velocities[index]!

      if (kind !== KIND_ROCKET) {
        this.age[index] = this.age[index]! + dt
        if (this.age[index]! >= this.life[index]!) {
          this.alive[index] = 0
          continue
        }
        if (kind === KIND_STAR) velocity.multiplyScalar(drag)
        velocity.y -= (kind === KIND_STAR ? STAR_GRAVITY : SPARK_GRAVITY) * unit * dt
        position.addScaledVector(velocity, dt)
      }

      const f = kind === KIND_ROCKET ? 0 : this.age[index]! / this.life[index]!
      const brightness = this.brightness(index, kind, f)
      const shrink = kind === KIND_STAR ? 1 - 0.45 * f : 1 - 0.6 * f

      this.dummy.position.copy(position)
      this.dummy.scale.setScalar(this.size[index]! * shrink)
      this.dummy.updateMatrix()
      this.pool.setMatrixAt(drawn, this.dummy.matrix)

      // 刚炸开的一瞬白热，随后显出本色。
      this.tint.copy(this.colors[index]!)
      if (kind === KIND_STAR && f < 0.06) this.tint.lerp(WHITE, 1 - f / 0.06)
      this.tint.multiplyScalar(brightness)
      this.pool.setColorAt(drawn, this.tint)
      drawn += 1
    }

    this.pool.count = drawn
    this.pool.visible = drawn > 0
    this.pool.instanceMatrix.needsUpdate = true
    if (this.pool.instanceColor) this.pool.instanceColor.needsUpdate = true
  }

  private brightness(index: number, kind: number, f: number): number {
    if (kind === KIND_ROCKET) return 1.4
    // 前半段满亮，后段按 1.5 次幂渐暗；加色混合下「变暗」就是「变透明」。
    let value = f < 0.5 ? 1 : (1 - (f - 0.5) / 0.5) ** 1.5
    if (kind === KIND_STAR) value *= 1.25
    // 一部分星点在后半程闪烁着熄灭——这是烟花「噼啪」感的来源。
    if (this.crackle[index] && f > 0.55) {
      const step = Math.floor(this.age[index]! * 16)
      value *= hash(this.seed[index]! + step) > 0.45 ? 1.6 : 0.12
    }
    return value
  }

  private allocate(): number {
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      if (!this.alive[index]) {
        this.alive[index] = 1
        return index
      }
    }
    return -1
  }

  dispose(): void {
    this.scene.remove(this.pool)
    this.pool.geometry.dispose()
    ;(this.pool.material as THREE.Material).dispose()
    this.pool.dispose()
  }
}

/** 0~1 的确定性伪随机，给闪烁用：同一粒子同一时间片结果固定，不会每帧乱跳。 */
function hash(value: number): number {
  const x = Math.sin(value * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
