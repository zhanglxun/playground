import type { BoxReveal, ToyCatalog, ToyCatalogEntry } from '../../shared/boatFishing'
import type { BoxDraw } from './blindBoxRules'
import { BOX_EGGS, MECHA_ROBOTS, SERIES_EMOJI, TOYS, type Toy } from './toyCatalog'
import {
  BLIND_BOX_BOOK_LABEL,
  FACTION_NAMES,
  PART_NAMES,
  SERIES_NAMES,
  VEHICLE_FORM_NAMES,
} from './toyNames'

/**
 * 图鉴「盲盒」的目录（规划 1.15.0 B3）和开箱结果的卡片数据：从玩具表转成界面认的通用结构
 * （`boatFishing.ts` 的 `ToyCatalog` / `BoxReveal`），界面不认主题的玩具表。
 */

function toyEntry(toy: Toy): ToyCatalogEntry {
  return {
    id: toy.id,
    name: toy.name,
    series: toy.series,
    tier: toy.tier,
    emoji: toy.emoji,
    color: toy.palette.primary,
    accent: toy.palette.secondary,
    hint: toy.hint,
    ...(toy.mecha ? { robot: toy.mecha.robot.id, partLabel: PART_NAMES[toy.mecha.part] } : {}),
  }
}

export const TOY_BOOK: ToyCatalog = {
  label: BLIND_BOX_BOOK_LABEL,
  shelves: [
    ...(['mecha', 'car', 'dino', 'space'] as const).map((series) => ({
      id: series,
      label: SERIES_NAMES[series],
      icon: SERIES_EMOJI[series],
      entries: TOYS.filter((toy) => toy.series === series).map(toyEntry),
    })),
    {
      id: 'egg' as const,
      label: SERIES_NAMES.egg,
      icon: SERIES_EMOJI.egg,
      entries: BOX_EGGS.map((egg) => ({
        id: egg.id,
        name: egg.name,
        series: 'egg' as const,
        tier: 'empty' as const,
        emoji: egg.emoji,
        color: egg.color,
        accent: egg.color,
        hint: egg.line,
      })),
    },
  ],
  robots: MECHA_ROBOTS.map((robot) => ({
    id: robot.id,
    name: robot.robotName,
    faction: robot.faction,
    factionLabel: FACTION_NAMES[robot.faction],
    vehicleLabel: VEHICLE_FORM_NAMES[robot.vehicleForm],
    color: robot.palette.primary,
    parts: TOYS.filter((toy) => toy.mecha?.robot === robot).map((toy) => toy.id),
  })),
  total: TOYS.length,
}

/** 开出来的东西 → 卡片数据。 */
export function boxReveal(draw: BoxDraw): BoxReveal {
  if (draw.kind === 'empty')
    return {
      id: draw.egg.id,
      collection: 'boxeggs',
      name: draw.egg.name,
      tier: 'empty',
      series: 'egg',
      seriesLabel: SERIES_NAMES.egg,
      emoji: draw.egg.emoji,
      color: draw.egg.color,
      line: draw.egg.line,
    }
  const { toy } = draw
  return {
    id: toy.id,
    collection: 'toys',
    name: toy.name,
    tier: toy.tier,
    series: toy.series,
    seriesLabel: SERIES_NAMES[toy.series],
    emoji: toy.emoji,
    color: toy.palette.primary,
  }
}
