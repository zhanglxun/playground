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
}

export const AUDIO_EFFECTS = {
  buildComplete: '/audio/effects/build-complete.mp3',
  coin: '/audio/effects/coin.mp3',
  missionComplete: '/audio/effects/mission-complete.mp3',
  fishingCast: '/audio/effects/fishing-cast.wav',
  fishingReel: '/audio/effects/fishing-reel.wav',
  fishingSplash: '/audio/effects/fishing-splash.wav',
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
