import { getThemeCover } from './themeCovers'

interface ParkTravelOverlayProps {
  themeId: string
  title: string
  /** 没载入成功时的说明；为空表示还在路上。 */
  failure: string | null
  onRetry: () => void
  onCancel: () => void
}

/** 点进乐园后盖在书架上的「在路上」：立刻给反馈，断网或版本更新时给出能走通的下一步。 */
export function ParkTravelOverlay({
  themeId,
  title,
  failure,
  onRetry,
  onCancel,
}: ParkTravelOverlayProps) {
  const cover = getThemeCover(themeId)
  return (
    <div className="park-travel" role="dialog" aria-modal="true" aria-label={`前往${title}`}>
      <div className="park-travel-card">
        {cover && <img className="park-travel-cover" src={cover} alt="" />}
        {failure ? (
          <div className="park-travel-body" role="alert">
            <strong>暂时没能到达{title}</strong>
            <p>{failure}</p>
            <div className="park-travel-actions">
              <button type="button" className="home-cta" onClick={onRetry} autoFocus>
                重试
              </button>
              <button type="button" className="park-travel-back" onClick={onCancel}>
                返回书架
              </button>
            </div>
          </div>
        ) : (
          <div className="park-travel-body" role="status">
            <strong>正在前往{title}…</strong>
            <span className="park-travel-bar" aria-hidden="true" />
            <div className="park-travel-actions">
              <button type="button" className="park-travel-back" onClick={onCancel}>
                返回书架
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
