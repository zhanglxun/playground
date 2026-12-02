import type { ThemeAudioScene } from './types'

const scene = (themeId: string, title: string): ThemeAudioScene => ({
  themeId,
  music: {
    title,
    day: `/audio/themes/${themeId}/day.mp3`,
  },
})

export const THEME_AUDIO_SCENES: Readonly<Record<string, ThemeAudioScene>> = {
  sydney: scene('sydney', '悉尼港 · 海风启航'),
  guangzhou: scene('guangzhou', '珠江 · 晨风'),
  paris: scene('paris', '塞纳河 · 旋舞'),
  egypt: scene('egypt', '尼罗河 · 金色微风'),
  'new-zealand': scene('new-zealand', '南岛 · 原野'),
  'atoll-lagoon': scene('atoll-lagoon', '潟湖 · 晴浪'),
  'coral-cove': scene('coral-cove', '珊瑚秘湾 · 潮歌'),
  'coral-archipelago': scene('coral-archipelago', '珊瑚群岛 · 扬帆潮声'),
  'jade-peak': scene('jade-peak', '翡翠孤峰 · 山岚碧潮'),
  'red-rock-canyon': scene('red-rock-canyon', '红岩峡谷 · 日落回声'),
  'glacier-aurora': scene('glacier-aurora', '冰川极光 · 寒光'),
  // 还没有专属编曲：先借冰川极光那首冷色调的，标题照实写出处。
  'black-sand-coast': {
    themeId: 'black-sand-coast',
    music: { title: '冰川极光 · 寒光（暂借）', day: '/audio/themes/glacier-aurora/day.mp3' },
  },
  // 还没有专属编曲：先借翡翠孤峰那首山岚曲，标题照实写出处。
  'golden-peak-lake': {
    themeId: 'golden-peak-lake',
    music: { title: '翡翠孤峰 · 山岚碧潮（暂借）', day: '/audio/themes/jade-peak/day.mp3' },
  },
  // 开发中主题，还没有专属编曲：先借珊瑚秘湾那首「潮歌」，标题照实写出处。
  'tidal-flats': {
    themeId: 'tidal-flats',
    music: { title: '珊瑚秘湾 · 潮歌（暂借）', day: '/audio/themes/coral-cove/day.mp3' },
  },
}

export const AUDIO_EFFECTS = {
  buildComplete: '/audio/effects/build-complete.mp3',
  coin: '/audio/effects/coin.mp3',
  missionComplete: '/audio/effects/mission-complete.mp3',
  fishingCast: '/audio/effects/fishing-cast.wav',
  /** 假咬的轻点声（合成），按鱼的大小分三档：小鱼清脆偏高、大鱼低沉拖长（规划 1.13.0 T3）。 */
  fishingNibbleSmall: '/audio/effects/fishing-nibble-small.wav',
  fishingNibbleMedium: '/audio/effects/fishing-nibble-medium.wav',
  fishingNibbleLarge: '/audio/effects/fishing-nibble-large.wav',
  /** 水声（Mixkit 真实录音）：catch = 钓上鱼出水，struggle = 鱼挣扎，thrash = 张力高时的激烈搅水。 */
  fishingWaterCatch: '/audio/effects/fishing-water-catch.wav',
  fishingWaterStruggle: '/audio/effects/fishing-water-struggle.wav',
  fishingWaterThrash: '/audio/effects/fishing-water-thrash.wav',
  /** 钓到鱼、镜头推近举鱼时的上扬「噔噔～」，按稀有度分三档（音符越多越稀有）。 */
  fishingCatchCommon: '/audio/effects/fishing-catch-common.wav',
  fishingCatchUncommon: '/audio/effects/fishing-catch-uncommon.wav',
  fishingCatchRare: '/audio/effects/fishing-catch-rare.wav',
} as const

export function getThemeMusicSource(themeId: string): string | null {
  return THEME_AUDIO_SCENES[themeId]?.music.day ?? null
}

export function getThemeMusicTitle(themeId: string): string | null {
  return THEME_AUDIO_SCENES[themeId]?.music.title ?? null
}

export const PARADE_MUSIC = {
  source: '/audio/parade/flower-fairy-march.mp3',
  title: '花间环游 · 花车巡游',
} as const

export function getParkMusic(themeId: string, paradeStatus: string) {
  return paradeStatus === 'running' || paradeStatus === 'performing'
    ? PARADE_MUSIC
    : { source: getThemeMusicSource(themeId), title: getThemeMusicTitle(themeId) }
}
