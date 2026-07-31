export const DEFAULT_SAVE_DATABASE_NAME = 'sydney-junior-park-manager'
export const SAVE_DATABASE_VERSION = 3
export const GAME_SAVES_STORE = 'game-saves'
export const SAVE_SLOTS_STORE = 'save-slots'
export const SAVE_SLOTS_BY_OWNER_THEME_INDEX = 'by-owner-theme'
export const SAVE_SLOTS_BY_OWNER_LEGACY_INDEX = 'by-owner-legacy-slot'
export const RECOVERY_CANDIDATES_STORE = 'recovery-candidates'
export const RECOVERY_CANDIDATES_BY_OWNER_SLOT_INDEX = 'by-owner-slot'

interface OpenSaveDatabaseOptions {
  databaseName?: string
  indexedDB?: IDBFactory
}

export function openSaveDatabase(options: OpenSaveDatabaseOptions = {}): Promise<IDBDatabase> {
  const databaseName = options.databaseName ?? DEFAULT_SAVE_DATABASE_NAME
  const factory = options.indexedDB ?? globalThis.indexedDB
  if (!factory) throw new Error('当前环境不支持 IndexedDB')

  return new Promise((resolve, reject) => {
    const request = factory.open(databaseName, SAVE_DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(GAME_SAVES_STORE)) {
        database.createObjectStore(GAME_SAVES_STORE, { keyPath: 'slotId' })
      }
      if (!database.objectStoreNames.contains(SAVE_SLOTS_STORE)) {
        const store = database.createObjectStore(SAVE_SLOTS_STORE, {
          keyPath: ['ownerScope', 'id'],
        })
        store.createIndex(SAVE_SLOTS_BY_OWNER_THEME_INDEX, ['ownerScope', 'themeId'])
        store.createIndex(SAVE_SLOTS_BY_OWNER_LEGACY_INDEX, ['ownerScope', 'legacySlotId'])
      }
      if (!database.objectStoreNames.contains(RECOVERY_CANDIDATES_STORE)) {
        const store = database.createObjectStore(RECOVERY_CANDIDATES_STORE, { keyPath: 'id' })
        store.createIndex(RECOVERY_CANDIDATES_BY_OWNER_SLOT_INDEX, ['ownerScope', 'slotId'])
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开存档数据库'))
    request.onblocked = () =>
      reject(new Error('存档数据库升级被其他页面阻塞，请关闭其他游戏标签页后重试'))
  })
}
