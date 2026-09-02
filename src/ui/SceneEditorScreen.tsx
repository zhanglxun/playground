import { useEffect, useRef, useState } from 'react'

import type { SceneLayoutEditorHandle } from '../tools/sceneLayoutEditor'

interface SceneEditorScreenProps {
  onBack: () => void
}

/**
 * Admin-only in-app wrapper around `mountSceneLayoutEditor()` — see
 * docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二.
 * Gated exactly like `ModelGalleryScreen`: a menu item in `AccountMenu` only an
 * admin session sees, plus a defence-in-depth `auth.isAdmin` check at the call
 * site in `App.tsx`.
 *
 * `../tools/sceneLayoutEditor` is dynamically imported so the editor and the
 * five theme worlds it instantiates stay out of the bundle regular players
 * load.
 */
export function SceneEditorScreen({ onBack }: SceneEditorScreenProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let cancelled = false
    let handle: SceneLayoutEditorHandle | undefined

    import('../tools/sceneLayoutEditor')
      .then(({ mountSceneLayoutEditor }) => {
        if (cancelled) return
        handle = mountSceneLayoutEditor(container)
        setLoading(false)
      })
      .catch((caught) => {
        if (cancelled) return
        setError(caught instanceof Error ? caught.message : String(caught))
        setLoading(false)
      })

    return () => {
      cancelled = true
      handle?.dispose()
    }
  }, [])

  return (
    <div className="model-gallery-screen">
      <button type="button" className="model-gallery-back" onClick={onBack}>
        ← 返回
      </button>
      {loading && !error && <p className="model-gallery-screen-loading">正在加载场景编辑器…</p>}
      {error && <p className="model-gallery-screen-loading">场景编辑器加载失败：{error}</p>}
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
    </div>
  )
}
