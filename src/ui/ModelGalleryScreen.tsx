import { useEffect, useRef, useState } from 'react'

import type { ModelGalleryHandle } from '../tools/modelGallery'

interface ModelGalleryScreenProps {
  onBack: () => void
}

/**
 * Admin-only in-app wrapper around `mountModelGallery()` — see
 * docs/planning/milestones/建模与场景审核工作台-实施计划.md. Gated the same way as
 * `AdminOverviewScreen`: a menu item in `AccountMenu` only an admin session
 * sees, plus a defence-in-depth `auth.isAdmin` check at the call site in
 * `App.tsx`.
 *
 * `../tools/modelGallery` is dynamically imported so the ~three.js-heavy
 * gallery code and every decoration builder it pulls in stay out of the
 * bundle regular players load — it only downloads once an admin actually
 * opens this screen.
 */
export function ModelGalleryScreen({ onBack }: ModelGalleryScreenProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let cancelled = false
    let handle: ModelGalleryHandle | undefined

    import('../tools/modelGallery')
      .then(({ mountModelGallery }) => {
        if (cancelled) return
        handle = mountModelGallery(container)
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
      {loading && !error && <p className="model-gallery-screen-loading">正在加载模型画廊…</p>}
      {error && <p className="model-gallery-screen-loading">模型画廊加载失败：{error}</p>}
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
    </div>
  )
}
