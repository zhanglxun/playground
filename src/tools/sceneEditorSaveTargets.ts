/**
 * 场景编辑器保存端点的白名单——**刻意不 import 任何东西**。
 *
 * 覆盖两类可保存模块：**地标摆放**与**台地区域**。两者结构相同（主题 id → 文件路径
 * + 一行内容标记），保存端点因此只有一套逻辑。
 *
 * 它同时被应用侧（`landmarkModuleFormat.ts`）和构建侧（`vite/sceneEditorSavePlugin.ts`）
 * 引用。构建侧那个 tsconfig 只有 `lib: ES2023`、没有 DOM——如果这里 import 了
 * 主题层的类型，整条依赖链（`themes/types` → three → `GameSave` …）都会被拖进
 * 那个没有 DOM 的项目里编译并报一堆莫名其妙的错。保持零依赖是刻意的，别加 import。
 *
 * 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
 */

/** 主题 id → 它的地标模块路径（仓库根目录起算）。 */
export const LANDMARK_MODULE_PATHS: Readonly<Record<string, string>> = {
  sydney: 'src/themes/sydney/sydneyLandmarks.ts',
  guangzhou: 'src/themes/guangzhou/guangzhouLandmarks.ts',
  paris: 'src/themes/paris/parisLandmarks.ts',
  egypt: 'src/themes/egypt/egyptLandmarks.ts',
  'new-zealand': 'src/themes/newZealand/newZealandLandmarks.ts',
  // 草稿主题（`src/themes/drafts.ts`）同样要能保存——它们正是最需要在编辑器里
  // 反复调地标位置的那一批。
  'atoll-lagoon': 'src/themes/atollLagoon/atollLagoonLandmarks.ts',
  'red-rock-canyon': 'src/themes/redRockCanyon/redRockCanyonLandmarks.ts',
  'glacier-aurora': 'src/themes/glacierAurora/glacierAuroraLandmarks.ts',
  'coral-cove': 'src/themes/coralCove/coralCoveLandmarks.ts',
  'cliff-fortress': 'src/themes/cliffFortress/cliffFortressLandmarks.ts',
  'jade-peak': 'src/themes/jadePeak/jadePeakLandmarks.ts',
  'black-sand-coast': 'src/themes/blackSandCoast/blackSandCoastLandmarks.ts',
  'golden-peak-lake': 'src/themes/goldenPeakLake/goldenPeakLakeLandmarks.ts',
  'coral-archipelago': 'src/themes/coralArchipelago/coralArchipelagoLandmarks.ts',
  'tidal-flats': 'src/themes/tidalFlats/tidalFlatsLandmarks.ts',
  'whale-isle': 'src/themes/whaleIsle/whaleIsleLandmarks.ts',
}

/**
 * 主题 id → 它的台地区域模块路径。
 *
 * 只有真正带地形的主题才在这里；六个已上线主题是单层平地，没有台地区域可存。
 */
export const TERRACE_MODULE_PATHS: Readonly<Record<string, string>> = {
  'red-rock-canyon': 'src/themes/redRockCanyon/redRockCanyonTerraceRegions.ts',
}

/** 生成文件的首行标记——保存端点用它确认收到的确实是一份地标模块。 */
export const LANDMARK_MODULE_MARKER = '// 本文件由「场景编辑器」'

/** 台地区域模块的首行标记。与地标的不同，免得两种内容互相写错文件。 */
export const TERRACE_MODULE_MARKER = '// 台地区域：本文件由「场景编辑器」'

/** 海防布局：主题 id → 布局文件。只有崖岛要塞有。 */
export const DEFENSE_LAYOUT_PATHS: Readonly<Record<string, string>> = {
  'cliff-fortress': 'src/themes/cliffFortress/defense/defenseLayout.ts',
}

/** 海防布局文件的首行标记。 */
export const DEFENSE_LAYOUT_FILE_MARKER = '// 海防布局：本文件由「场景编辑器」'
