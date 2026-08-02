import * as THREE from 'three'

const MAX_PARTICLES = 40
const GRAVITY = 9.8
const PARTICLE_LIFETIME_SECONDS = 1.2
const NIGHT_DAYLIGHT_THRESHOLD = 0.15

export class FireworksBurst {
  private readonly pool: THREE.InstancedMesh
  private readonly velocities: THREE.Vector3[] = []
  private readonly lives: number[] = []
  private readonly dummy = new THREE.Object3D()
  private lastTriggeredDayIndex = -1

  constructor(
    private readonly scene: THREE.Scene,
    private readonly groundY: number,
  ) {
    const geometry = new THREE.SphereGeometry(0.18, 5, 4)
    const material = new THREE.MeshBasicMaterial({
      color: 0xfff2b0,
      transparent: true,
      opacity: 0.9,
    })
    this.pool = new THREE.InstancedMesh(geometry, material, MAX_PARTICLES)
    this.pool.visible = false
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      this.velocities.push(new THREE.Vector3())
      this.lives.push(0)
    }
    scene.add(this.pool)
  }

  update(deltaSeconds: number, daylight: number, dayIndex: number): void {
    if (daylight < NIGHT_DAYLIGHT_THRESHOLD && dayIndex !== this.lastTriggeredDayIndex) {
      this.lastTriggeredDayIndex = dayIndex
      this.burst(new THREE.Vector3(0, this.groundY + 18, -50))
    }

    let anyAlive = false
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      if ((this.lives[index] ?? 0) <= 0) continue
      anyAlive = true
      this.lives[index] = (this.lives[index] ?? 0) - deltaSeconds
      const velocity = this.velocities[index]
      if (!velocity) continue
      velocity.y -= GRAVITY * deltaSeconds
      this.pool.getMatrixAt(index, this.dummy.matrix)
      this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale)
      this.dummy.position.addScaledVector(velocity, deltaSeconds)
      const scale = Math.max(0, (this.lives[index] ?? 0) / PARTICLE_LIFETIME_SECONDS)
      this.dummy.scale.setScalar(scale)
      this.dummy.updateMatrix()
      this.pool.setMatrixAt(index, this.dummy.matrix)
    }
    this.pool.visible = anyAlive
    this.pool.instanceMatrix.needsUpdate = true
  }

  private burst(origin: THREE.Vector3): void {
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      const angle = Math.random() * Math.PI * 2
      const speed = 6 + Math.random() * 4
      this.velocities[index]?.set(
        Math.cos(angle) * speed,
        8 + Math.random() * 4,
        Math.sin(angle) * speed,
      )
      this.lives[index] = PARTICLE_LIFETIME_SECONDS
      this.dummy.position.copy(origin)
      this.dummy.scale.setScalar(1)
      this.dummy.updateMatrix()
      this.pool.setMatrixAt(index, this.dummy.matrix)
    }
  }

  dispose(): void {
    this.scene.remove(this.pool)
    this.pool.geometry.dispose()
    ;(this.pool.material as THREE.Material).dispose()
  }
}
