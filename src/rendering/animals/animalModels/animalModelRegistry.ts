import { buildDairyCow } from './dairyCowModel'
import { buildGlowworm } from './glowwormModel'
import { buildHermitCrab } from './hermitCrabModel'
import { buildMerinoSheep } from './sheepModel'
import { buildReefFish } from './reefFishModel'
import { buildSeabird } from './seabirdModel'
import type { AnimalModelBuilder } from './animalModelTypes'

/**
 * `speciesId` → 建造函数。**新增物种只改这张表 + 加一个文件**，不要再回到
 * `AnimalPopulationRenderer` 里加分支（M12 §13 D-2 / L2 §10）。
 */
export const ANIMAL_MODEL_REGISTRY: Record<string, AnimalModelBuilder> = {
  'merino-sheep': buildMerinoSheep,
  'dairy-cow': buildDairyCow,
  glowworm: buildGlowworm,
  'hermit-crab': buildHermitCrab,
  'reef-fish': buildReefFish,
  seabird: buildSeabird,
}

/**
 * 取一个物种的建造函数，**未登记就抛错**。
 *
 * ⚠ 这里刻意没有兜底。迁移前 `createBatch()` 的兜底是 `createSheepBatch`——
 * `speciesId` 打错一个字母不会报错，会在海滩上静默渲染出一群羊。静默的错误比崩溃
 * 难查得多，尤其这类"看着不对但说不出哪不对"的视觉问题。
 */
export function getAnimalModelBuilder(speciesId: string): AnimalModelBuilder {
  const builder = ANIMAL_MODEL_REGISTRY[speciesId]
  if (!builder) {
    throw new Error(
      `未登记的动物物种: ${speciesId}。请在 src/rendering/animals/animalModels/animalModelRegistry.ts 登记。`,
    )
  }
  return builder
}
