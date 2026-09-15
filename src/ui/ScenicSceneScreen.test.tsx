import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ScenicSceneScreen } from './ScenicSceneScreen'
import { ThemeSelectionScreen } from './ThemeSelectionScreen'
import { THEME_CATALOG } from '../themes/themeCatalog'
import { createDefaultPlayerProfile } from '../profile'
import { themeRegistry } from '../themes'

describe('scenic-only entry boundary', () => {
  it('shows the direct scenic entry without registering a management theme', () => {
    const markup = renderToStaticMarkup(
      <ThemeSelectionScreen
        entries={THEME_CATALOG}
        profile={createDefaultPlayerProfile()}
        saveSlots={{}}
        onContinue={() => {}}
        onNew={() => {}}
        onRename={async () => {}}
        onDelete={() => {}}
        onResolveConflict={() => {}}
        onCopy={() => {}}
        onEnterScenic={() => {}}
      />,
    )
    expect(markup).toContain('珊瑚秘湾')
    expect(markup).toContain('不创建经营档案')
    expect(themeRegistry.list().some((theme) => theme.id === 'coral-cove')).toBe(false)
  })
  it('renders only scenic controls, not management or saving panels', () => {
    const markup = renderToStaticMarkup(<ScenicSceneScreen onBack={() => {}} />)
    expect(markup).toContain('返回场景列表')
    expect(markup).toContain('回到小艇')
    expect(markup).toContain('退出驾驶')
    expect(markup).not.toContain('新建档案')
    expect(markup).not.toContain('建造面板')
  })
})
