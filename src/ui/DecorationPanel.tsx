import type { DecorationDefinition } from '../domain/decorations/Decoration'
import { useGameStore } from '../store/gameStore'

export function DecorationPanel({
  definitions = {},
  onClose,
  onMove,
  onRotate,
  onInteract,
  onDemolish,
}: {
  definitions?: Readonly<Record<string, DecorationDefinition>>
  onClose: () => void
  onMove: (id: string) => void
  onRotate: (id: string, direction: number) => void
  onInteract: (id: string) => void
  onDemolish: (id: string) => void
}) {
  const { selectedDecorationId, decorations, activeDefinitionId, activeDecorationDefinitionId } =
    useGameStore()
  if (!selectedDecorationId || activeDefinitionId || activeDecorationDefinitionId) return null
  const instance = decorations.find(({ id }) => id === selectedDecorationId)
  const definition = instance ? definitions[instance.definitionId] : undefined
  if (!definition) return null
  return (
    <section className="object-panel decoration-panel" aria-label="装饰详情">
      <button
        className="icon-button"
        type="button"
        aria-label="关闭装饰详情"
        onClick={() => onClose()}
      >
        ×
      </button>
      <span className="panel-label">主题装饰</span>
      <strong>{definition.name}</strong>
      <p>{definition.description}</p>
      <div className="object-panel-actions">
        <button type="button" onClick={() => onMove(selectedDecorationId)}>
          移动
        </button>
      </div>
      <div className="object-panel-actions rotation-actions" aria-label="旋转">
        <button type="button" onClick={() => onRotate(selectedDecorationId, -1)}>
          ↶ 左转 90°
        </button>
        <button type="button" onClick={() => onRotate(selectedDecorationId, 1)}>
          ↻ 右转 90°
        </button>
      </div>
      <small>
        魅力 +{definition.charm ?? 0} · 半径 {definition.charmRadius ?? 0} 格
      </small>
      {definition.interaction && definition.interaction !== 'none' && (
        <button
          className="secondary-button"
          type="button"
          onClick={() => onInteract(selectedDecorationId)}
        >
          {definition.interaction === 'photo' ? '📷 拍照留念' : '✨ 许下心愿'}
        </button>
      )}
      <button
        className="danger-button"
        type="button"
        onClick={() => onDemolish(selectedDecorationId)}
      >
        拆除装饰
      </button>
    </section>
  )
}
