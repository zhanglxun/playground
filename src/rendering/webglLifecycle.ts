/** Release a temporary preview context immediately instead of waiting for browser GC. */
export function disposePreviewRenderer(renderer: { dispose(): void; forceContextLoss(): void }): void {
  renderer.dispose()
  renderer.forceContextLoss()
}

/** Three.js restores its resources after the browser restores the main context. */
export function watchWebGLContext(canvas: EventTarget, onLost: () => void, onRestored: () => void): () => void {
  const lost = (event: Event) => {
    event.preventDefault()
    onLost()
  }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', onRestored)
  return () => {
    canvas.removeEventListener('webglcontextlost', lost)
    canvas.removeEventListener('webglcontextrestored', onRestored)
  }
}
