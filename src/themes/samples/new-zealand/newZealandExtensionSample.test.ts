import { describe, expect, it } from 'vitest'

import type { ThemeExtensionDefinition } from '../../types'
import { validateThemeExtensionDefinitions } from '../../validateThemeExtensions'
import {
  NEW_ZEALAND_EXTENSION_SAMPLE,
  NEW_ZEALAND_EXTENSION_SCENE_SAMPLE,
} from './newZealandExtensionSample'

describe('NEW_ZEALAND_EXTENSION_SAMPLE', () => {
  it('validates animal population, ecology and exploration extensions independently of Game', () => {
    expect(() =>
      validateThemeExtensionDefinitions(
        'new-zealand-sample',
        NEW_ZEALAND_EXTENSION_SCENE_SAMPLE,
        NEW_ZEALAND_EXTENSION_SAMPLE,
      ),
    ).not.toThrow()
    expect(NEW_ZEALAND_EXTENSION_SAMPLE.map(({ kind }) => kind)).toEqual([
      'animal-population',
      'environmental-modifier',
      'exploration-site',
    ])
  })

  it('rejects extension references to missing scene elements', () => {
    const invalidExtension: ThemeExtensionDefinition = {
      ...NEW_ZEALAND_EXTENSION_SAMPLE[0],
      habitatElementId: 'missing-pasture',
    }
    expect(() =>
      validateThemeExtensionDefinitions('new-zealand-sample', NEW_ZEALAND_EXTENSION_SCENE_SAMPLE, [
        invalidExtension,
      ]),
    ).toThrow('动物群扩展')
  })

  it('rejects duplicate extension and discovery ids', () => {
    expect(() =>
      validateThemeExtensionDefinitions('new-zealand-sample', NEW_ZEALAND_EXTENSION_SCENE_SAMPLE, [
        NEW_ZEALAND_EXTENSION_SAMPLE[0],
        NEW_ZEALAND_EXTENSION_SAMPLE[0],
      ]),
    ).toThrow('id 重复')

    const exploration: ThemeExtensionDefinition = {
      ...NEW_ZEALAND_EXTENSION_SAMPLE[2],
      discoveries: [
        { id: 'same', label: '发现一' },
        { id: 'same', label: '发现二' },
      ],
    }
    expect(() =>
      validateThemeExtensionDefinitions('new-zealand-sample', NEW_ZEALAND_EXTENSION_SCENE_SAMPLE, [
        exploration,
      ]),
    ).toThrow('发现项无效')
  })
})
