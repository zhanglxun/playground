import { useGameStore } from '../store/gameStore'

interface StoryHudProps {
  onCommand: (id: string) => void
}

/**
 * 主题剧情线的浮层（目前只有鲸屿）：演出字幕、每天一次的航线卡、几枚常驻小标。
 * 内容全部来自 `ThemeStoryView`，这里不认识具体主题。
 */
export function StoryHud({ onCommand }: StoryHudProps) {
  const story = useGameStore((state) => state.story)
  if (!story) return null
  if (story.scene)
    return (
      <div className="story-scene">
        <p key={story.scene.caption} className="story-caption" role="status" aria-live="polite">
          {story.scene.caption}
        </p>
        <button type="button" onClick={() => onCommand('skip')}>
          跳过
        </button>
      </div>
    )
  const { choice, chips, actions } = story
  return (
    <>
      {choice && (
        <section className="story-choice" aria-label={choice.title}>
          <header>
            <strong>{choice.title}</strong>
            <span>{choice.hint}</span>
            {choice.options.some(({ current }) => current) && (
              <button type="button" aria-label="保持原来的航向" onClick={() => onCommand('keep')}>
                ×
              </button>
            )}
          </header>
          <div className="story-options">
            {choice.options.map((option) => (
              <button
                key={option.id}
                type="button"
                className={option.current ? 'is-current' : undefined}
                onClick={() => onCommand(option.id)}
              >
                <span className="story-option-icon" aria-hidden="true">
                  {option.icon}
                </span>
                <strong>{option.name}</strong>
                <small>{option.detail}</small>
              </button>
            ))}
          </div>
        </section>
      )}
      {(chips.length > 0 || actions.length > 0) && (
        <div className="story-chips" role="group" aria-label="鲸的近况">
          {actions.map(({ id, label }) => (
            <button key={id} type="button" onClick={() => onCommand(id)}>
              {label}
            </button>
          ))}
          {chips.map(({ id, icon, text, title }) => (
            <span key={id} title={title}>
              <span aria-hidden="true">{icon}</span> {text}
            </span>
          ))}
        </div>
      )}
    </>
  )
}
