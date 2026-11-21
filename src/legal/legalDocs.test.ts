import { describe, expect, it } from 'vitest'

import {
  LEGAL_CONSENT_STORAGE_KEY,
  LEGAL_DOCS,
  LEGAL_VERSION,
  hasAcceptedCurrentLegal,
  recordLegalConsent,
} from './legalDocs'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => void (data[key] = value),
  }
}

describe('协议与同意记录', () => {
  it('两份文档都有标题和至少四节', () => {
    for (const doc of Object.values(LEGAL_DOCS)) {
      expect(doc.title).toBeTruthy()
      expect(doc.sections.length).toBeGreaterThanOrEqual(4)
    }
  })

  it('未同意 → 同意后为真；协议版本变了就要重新同意', () => {
    const storage = memoryStorage()
    expect(hasAcceptedCurrentLegal(storage)).toBe(false)
    recordLegalConsent(storage)
    expect(hasAcceptedCurrentLegal(storage)).toBe(true)
    storage.setItem(
      LEGAL_CONSENT_STORAGE_KEY,
      JSON.stringify({ version: `${LEGAL_VERSION}-old`, acceptedAt: 'x' }),
    )
    expect(hasAcceptedCurrentLegal(storage)).toBe(false)
  })

  it('存储里是坏数据时按未同意处理，不抛错', () => {
    expect(hasAcceptedCurrentLegal(memoryStorage({ [LEGAL_CONSENT_STORAGE_KEY]: '{' }))).toBe(false)
  })
})
