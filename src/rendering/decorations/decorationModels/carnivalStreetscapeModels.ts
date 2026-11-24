import type { DecorationModelBuilder } from './decorationModelRegistry'
import {
  CARNIVAL_STREET_KIT_PALETTE,
  createLowFence,
  createQueueRail,
  createStringLights,
} from '../../../themes/shared/streetKit'

export const CARNIVAL_STREETSCAPE_MODELS: Record<string, DecorationModelBuilder> = {
  'carnival-string-lights': () =>
    createStringLights(
      {
        post: CARNIVAL_STREET_KIT_PALETTE.post,
        bulb: CARNIVAL_STREET_KIT_PALETTE.bulb,
        bulbEmissive: CARNIVAL_STREET_KIT_PALETTE.bulbEmissive,
        roughness: CARNIVAL_STREET_KIT_PALETTE.roughness,
      },
      'carnival-string-lights',
    ),
  'carnival-low-fence': () =>
    createLowFence(
      {
        post: CARNIVAL_STREET_KIT_PALETTE.post,
        accent: CARNIVAL_STREET_KIT_PALETTE.accent,
        secondary: CARNIVAL_STREET_KIT_PALETTE.secondary,
        roughness: CARNIVAL_STREET_KIT_PALETTE.roughness,
      },
      'carnival-low-fence',
    ),
  'carnival-queue-rail': () =>
    createQueueRail(
      {
        post: CARNIVAL_STREET_KIT_PALETTE.post,
        rope: CARNIVAL_STREET_KIT_PALETTE.accent,
        roughness: CARNIVAL_STREET_KIT_PALETTE.roughness,
      },
      'carnival-queue-rail',
    ),
}
