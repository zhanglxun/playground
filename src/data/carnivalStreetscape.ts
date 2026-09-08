import type { DecorationDefinition } from '../domain/decorations/Decoration'
import type { FacilitySkinOverride } from '../themes/types'

/** Roadside furnishings only: shops/rides remain facility definitions. No ZonePack is created. */
export const CARNIVAL_STREETSCAPE: Readonly<Record<string, DecorationDefinition>> =
  Object.fromEntries(
    (
      [
        [
          'string-lights',
          '嘉年华路边灯串',
          '💡',
          30,
          '沿道路侧面布置的暖色灯串，夜间发光，不占用道路通行格。',
        ],
        ['low-fence', '嘉年华矮围栏', '🚩', 15, '低矮彩旗围栏，用于划分主街边界，请放在道路旁。'],
        [
          'queue-rail',
          '嘉年华排队栏',
          '🎟️',
          20,
          '红绒绳与金色立柱标记候客边界；不改变游客寻路与排队容量。',
        ],
      ] as const
    ).map(([key, name, menuIcon, buildCost, description]) => {
      const id = `carnival-${key}`
      return [
        id,
        {
          id,
          name,
          menuIcon,
          buildCost,
          description,
          category: 'decoration',
          refundRate: 0.8,
          footprint: { width: 2, height: 1 },
          charm: 0,
          charmRadius: 0,
          interaction: 'none',
          nightGlow: key === 'string-lights',
          modelKey: id,
        },
      ]
    }),
  )

export const CARNIVAL_RAINBOW_SKIN: FacilitySkinOverride = {
  id: 'carnival-rainbow-wheel',
  baseFacilityType: 'ferris-wheel',
  activation: 'manual',
  name: '摩天轮彩虹夜光',
  modelKey: 'ferris-wheel-harbour-low-poly',
  palette: 'coral-lake-gold-rainbow',
  visual: {
    primaryColor: 0xef7c78,
    secondaryColor: 0x52b9cf,
    accentColor: 0xffcc5c,
    detail: 'rainbow-wheel',
  },
}
