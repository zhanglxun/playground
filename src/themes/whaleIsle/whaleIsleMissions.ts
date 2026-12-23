import type { MissionDefinition } from '../../domain/missions/TutorialMissionSystem'
import { WAKE_MISSION } from './whaleStory'
import { WHALE_METRICS } from './whaleVoyage'

/**
 * 引导任务：头五条把鲸一点点逗醒，后面几条带着玩家见识它醒来之后的事。
 * 苏醒之前的文案不说破岛是什么，只给线索（石头是温的、地面在咚咚响）。
 */
export const WHALE_ISLE_MISSIONS = [
  {
    id: 'whale-isle-first-path',
    title: '铺第一条路',
    rewardLabel: '奖励：100 金币',
    reward: { coins: 100 },
    objectives: [
      {
        id: 'roads',
        label: '从鲸骨门旁的入口往草地上铺 6 格路',
        metric: 'park:roads-built',
        target: 6,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'whale-isle-first-ride',
    title: '第一座游乐设施',
    rewardLabel: '奖励：150 金币、1 颗快乐星星',
    reward: { coins: 150, happyStars: 1 },
    objectives: [
      {
        id: 'ride',
        label: '建一座游乐设施，让门口接上路',
        metric: 'park:connected-rides',
        target: 1,
      },
    ],
  },
  {
    id: 'whale-isle-first-guests',
    title: '岛上来客人了',
    rewardLabel: '奖励：150 金币',
    reward: { coins: 150 },
    objectives: [
      {
        id: 'guests',
        label: '接待 8 人次游客',
        metric: 'achv:rides',
        target: 8,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'whale-isle-warm-stone',
    title: '奇怪的石头',
    rewardLabel: '奖励：100 金币',
    reward: { coins: 100 },
    objectives: [
      {
        id: 'stone',
        label: '客人说岛尾那块月牙形的石头是温的，去点点看',
        metric: WHALE_METRICS.stone,
        target: 1,
      },
    ],
  },
  {
    id: WAKE_MISSION,
    title: '让大家笑出声来',
    rewardLabel: '奖励：200 金币、1 颗快乐星星',
    reward: { coins: 200, happyStars: 1 },
    objectives: [
      {
        id: 'smiles',
        label: '让 5 位游客同时玩得很开心——脚下的地面，好像在跟着咚咚响',
        metric: 'park:happy-visitors',
        target: 5,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'whale-isle-first-voyage',
    title: '给鲸指个方向',
    rewardLabel: '奖励：150 金币',
    reward: { coins: 150 },
    objectives: [
      {
        id: 'voyage',
        label: '选一条航线',
        metric: WHALE_METRICS.voyages,
        target: 1,
      },
    ],
  },
  {
    id: 'whale-isle-new-shore',
    title: '再把背抬高一点',
    rewardLabel: '奖励：300 金币、1 颗快乐星星',
    reward: { coins: 300, happyStars: 1 },
    objectives: [
      {
        id: 'shore',
        label: '把乐园升到二星，看看岛会怎么样',
        metric: WHALE_METRICS.stage,
        target: 1,
      },
    ],
  },
  {
    id: 'whale-isle-three-routes',
    title: '走过三条航线',
    rewardLabel: '奖励：400 金币、1 颗快乐星星',
    reward: { coins: 400, happyStars: 1 },
    objectives: [
      {
        id: 'routes',
        label: '每天清晨可以换一条航线，走满 3 条不同的',
        metric: WHALE_METRICS.routesSeen,
        target: 3,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'whale-isle-flight',
    title: '海面之上',
    rewardLabel: '奖励：1,000 金币、2 颗快乐星星',
    reward: { coins: 1000, happyStars: 2 },
    objectives: [
      {
        id: 'flight',
        label: '把乐园升到五星，然后等一个傍晚',
        metric: WHALE_METRICS.flights,
        target: 1,
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]
