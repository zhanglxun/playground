import * as THREE from 'three'

import type { AnimalPopulationSystem } from '../../domain/extensions/AnimalPopulationSystem'
import type { AnimalPopulationExtension } from '../../domain/extensions/ThemeExtensionTypes'
import type { GridCoordinate } from '../../domain/world/MapGrid'
import { MapGrid } from '../../domain/world/MapGrid'
import { buildAnimalModel } from './animalModels/animalModelCtx'
import { getAnimalModelBuilder } from './animalModels/animalModelRegistry'
import type { AnimalModelParts } from './animalModels/animalModelTypes'

export interface AnimalHabitatRuntime {
  anchor: GridCoordinate
  movementRadius: number
}

interface AnimalPart {
  mesh: THREE.InstancedMesh
  localPosition: THREE.Vector3
  localRotation: THREE.Quaternion
  localScale: THREE.Vector3
}

interface PopulationBatch {
  extension: AnimalPopulationExtension
  model: AnimalModelParts
  parts: AnimalPart[]
}

const up = new THREE.Vector3(0, 1, 0)

/**
 * 通用动物群渲染器：把 `AnimalPopulationSystem` 算出的个体位置铺成实例化网格。
 *
 * **物种的造型与每帧行为全部来自 `ANIMAL_MODEL_REGISTRY`**，本类不含任何
 * `speciesId` 判断。改造前它是 L2 之前的内联 if 分派（每物种一条 `if` + 一个私有
 * 建造方法，兜底是 `createSheepBatch`），M12 §13 D-2 拍板清掉；理由与
 * [L2 §10](../../../docs/planning/milestones/L2-设施模型注册表化-实施计划.md) 一致。
 *
 * 每帧行为一共四条，都由物种的数据字段描述，在下面 `update()` 里统一驱动：
 * `hover`（悬停高度与锚定面）、`nightGlow`（夜间发光）、`yawOffset`（朝向偏置）、
 * `viewScale`（相对主题画幅的整体大小）。往这里加的任何新公共行为，注册表里的物种
 * 全部自动获得。
 */
export class AnimalPopulationRenderer {
  private readonly batches: PopulationBatch[]
  private readonly rootMatrix = new THREE.Matrix4()
  private readonly partMatrix = new THREE.Matrix4()
  private readonly resultMatrix = new THREE.Matrix4()
  private readonly rootPosition = new THREE.Vector3()
  private readonly rootRotation = new THREE.Quaternion()
  // 每批开始时按物种的 `viewScale` 重设——各物种的倍数不同，不能只初始化一次
  private readonly rootScale = new THREE.Vector3(1, 1, 1)

  constructor(
    private readonly scene: THREE.Scene,
    private readonly grid: MapGrid,
    private readonly groundSurfaceY: number,
    private readonly system: AnimalPopulationSystem,
    extensions: readonly AnimalPopulationExtension[],
    /**
     * 水位。水生物种（`hover.anchor === 'water'`）挂在这个高度上而不是地面上——
     * 水位是主题参数，物种自己不该知道，所以由调用方从
     * `WorldDefinition.environment.waterLevel` 传进来。缺省退化为地面高度，
     * 让不涉及水的主题不必关心它。
     */
    private readonly waterLevel = groundSurfaceY,
  ) {
    this.batches = extensions.map((extension) => this.createBatch(extension))
  }

  update(
    elapsedGameSeconds: number,
    daylight: number,
    habitats: ReadonlyMap<string, AnimalHabitatRuntime>,
  ): void {
    for (const batch of this.batches) {
      const habitat = habitats.get(batch.extension.id)
      const positions = habitat
        ? this.system.getIndividualPositions(
            batch.extension.id,
            habitat.anchor,
            elapsedGameSeconds,
            habitat.movementRadius,
          )
        : []
      const nextPositions = habitat
        ? this.system.getIndividualPositions(
            batch.extension.id,
            habitat.anchor,
            elapsedGameSeconds + 0.4,
            habitat.movementRadius,
          )
        : []
      batch.parts.forEach(({ mesh }) => {
        mesh.count = positions.length
      })
      const { hover, yawOffset = 0, viewScale = 1 } = batch.model
      this.rootScale.setScalar(viewScale)
      const anchorY = hover?.anchor === 'water' ? this.waterLevel : this.groundSurfaceY
      positions.forEach((position, index) => {
        const next = nextPositions[index] ?? position
        const worldX = this.grid.originWorldX + (position.x + 0.5) * this.grid.cellSize
        const worldZ = this.grid.originWorldZ + (position.y + 0.5) * this.grid.cellSize
        const yaw = Math.atan2(next.x - position.x, next.y - position.y) + yawOffset
        // 每个个体的相位错开（`+ index`），否则整群会像一块板子一样同步上下浮动
        const lift = hover
          ? hover.base + Math.sin(elapsedGameSeconds * hover.speed + index) * hover.amplitude
          : 0
        this.rootPosition.set(worldX, anchorY + lift, worldZ)
        this.rootRotation.setFromAxisAngle(up, yaw)
        this.rootMatrix.compose(this.rootPosition, this.rootRotation, this.rootScale)
        for (const part of batch.parts) {
          this.partMatrix.compose(part.localPosition, part.localRotation, part.localScale)
          this.resultMatrix.multiplyMatrices(this.rootMatrix, this.partMatrix)
          part.mesh.setMatrixAt(index, this.resultMatrix)
        }
      })
      batch.parts.forEach(({ mesh }) => {
        mesh.instanceMatrix.needsUpdate = true
      })
      const { nightGlow } = batch.model
      if (nightGlow) {
        const night = 1 - daylight
        const lerp = (range: { day: number; night: number }) =>
          range.day + (range.night - range.day) * night
        nightGlow.material.emissiveIntensity = lerp(nightGlow.emissiveIntensity)
        nightGlow.material.opacity = lerp(nightGlow.opacity)
      }
    }
  }

  dispose(): void {
    for (const batch of this.batches) {
      batch.parts.forEach(({ mesh }) => mesh.removeFromParent())
      batch.model.geometries.forEach((geometry) => geometry.dispose())
      batch.model.materials.forEach((material) => material.dispose())
    }
  }

  private createBatch(extension: AnimalPopulationExtension): PopulationBatch {
    // 未登记的 `speciesId` 在这里抛错，不再静默渲染成羊——见 `getAnimalModelBuilder()`
    const model = buildAnimalModel(getAnimalModelBuilder(extension.speciesId))
    const parts = model.parts.map((spec) => {
      const mesh = new THREE.InstancedMesh(spec.geometry, spec.material, extension.maximumCount)
      mesh.count = 0
      mesh.castShadow = model.castShadow ?? true
      // 个体位置每帧重写实例矩阵，包围盒永远是过期的——关掉视锥剔除，否则动物会
      // 在镜头边缘整群闪现/消失
      mesh.frustumCulled = false
      this.scene.add(mesh)
      const localRotation = new THREE.Quaternion()
      if (spec.rotation) {
        localRotation.setFromEuler(new THREE.Euler(...spec.rotation))
      }
      return {
        mesh,
        localPosition: new THREE.Vector3(...spec.position),
        localRotation,
        localScale: new THREE.Vector3(...(spec.scale ?? [1, 1, 1])),
      }
    })
    return { extension, model, parts }
  }
}
