import { describe, expect, it } from 'vitest'

// `?raw` 而不是 `node:fs`：应用侧的 tsconfig 刻意不带 node 类型，免得业务代码
// 能顺手用上 node API 还能过类型检查。`src/vite-env.d.ts` 引的 `vite/client`
// 已经声明了 `*?raw`。
import atollLagoonSource from '../themes/atollLagoon/atollLagoonLandmarks.ts?raw'
import coralCoveSource from '../themes/coralCove/coralCoveLandmarks.ts?raw'
import coralArchipelagoSource from '../themes/coralArchipelago/coralArchipelagoLandmarks.ts?raw'
import blackSandCoastSource from '../themes/blackSandCoast/blackSandCoastLandmarks.ts?raw'
import cliffFortressSource from '../themes/cliffFortress/cliffFortressLandmarks.ts?raw'
import goldenPeakLakeSource from '../themes/goldenPeakLake/goldenPeakLakeLandmarks.ts?raw'
import jadePeakSource from '../themes/jadePeak/jadePeakLandmarks.ts?raw'
import egyptSource from '../themes/egypt/egyptLandmarks.ts?raw'
import guangzhouSource from '../themes/guangzhou/guangzhouLandmarks.ts?raw'
import glacierAuroraSource from '../themes/glacierAurora/glacierAuroraLandmarks.ts?raw'
import newZealandSource from '../themes/newZealand/newZealandLandmarks.ts?raw'
import parisSource from '../themes/paris/parisLandmarks.ts?raw'
import redRockCanyonSource from '../themes/redRockCanyon/redRockCanyonLandmarks.ts?raw'
import sydneySource from '../themes/sydney/sydneyLandmarks.ts?raw'
import tidalFlatsSource from '../themes/tidalFlats/tidalFlatsLandmarks.ts?raw'
import whaleIsleSource from '../themes/whaleIsle/whaleIsleLandmarks.ts?raw'
import { themeRegistry } from '../themes'
import { listThemesForTools } from '../themes/drafts'
import {
  LANDMARK_MODULE_PATHS,
  formatLandmarkModule,
  landmarkConstantName,
} from './landmarkModuleFormat'

const SOURCES: Readonly<Record<string, string>> = {
  sydney: sydneySource,
  guangzhou: guangzhouSource,
  paris: parisSource,
  egypt: egyptSource,
  'new-zealand': newZealandSource,
  'atoll-lagoon': atollLagoonSource,
  'red-rock-canyon': redRockCanyonSource,
  'glacier-aurora': glacierAuroraSource,
  'coral-cove': coralCoveSource,
  'cliff-fortress': cliffFortressSource,
  'jade-peak': jadePeakSource,
  'black-sand-coast': blackSandCoastSource,
  'golden-peak-lake': goldenPeakLakeSource,
  'coral-archipelago': coralArchipelagoSource,
  'tidal-flats': tidalFlatsSource,
  'whale-isle': whaleIsleSource,
}

/**
 * 防格式漂移：仓库里现存的每个地标模块，必须与 `formatLandmarkModule()` 现在
 * 生成的结果**逐字节相同**。
 *
 * 没有这条断言，第一次在编辑器里点保存就会把整个文件按新格式重排，产出一个
 * 淹没真实改动的噪声 diff；有了它，"手写的"和"编辑器写的"永远是同一种格式，
 * 保存后的 diff 里只会出现真正动过的那几个数字。
 *
 * 它同时守着保存端点的白名单：注册表里新增了主题却忘了给它建地标模块，或者
 * 忘了登记路径，这里会立刻报错。
 */
describe('landmark modules match the generator byte for byte', () => {
  // 遍历正式 + 草稿：保存端点两者都收，格式锁也必须两者都盖到。
  for (const theme of listThemesForTools(themeRegistry.list())) {
    it(`${theme.id} is up to date`, () => {
      expect(LANDMARK_MODULE_PATHS[theme.id], `主题 ${theme.id} 没有登记地标模块路径`).toBeDefined()
      const onDisk = SOURCES[theme.id]
      expect(onDisk, `主题 ${theme.id} 没有对应的地标模块`).toBeDefined()
      expect(onDisk).toBe(formatLandmarkModule(theme.id, theme.world.landmarks))
      expect(onDisk).toContain(`export const ${landmarkConstantName(theme.id)} =`)
    })
  }
})
