/**
 * 用户协议与隐私政策（内测草案）。
 *
 * ⚠ 这是按本产品实际数据流写的**草案**，用于内测前把「同意」流程和入口搭起来。
 * 面向 6–12 岁用户的产品涉及未成年人个人信息保护，**正式上线前必须由法务审阅并改定**；
 * 改定后更新 `LEGAL_VERSION`，登录页会据此要求用户重新同意。
 */
export const LEGAL_VERSION = '2026-11-draft-1'
export const LEGAL_CONSENT_STORAGE_KEY = 'wonder-park:legal-consent'

export type LegalDocId = 'terms' | 'privacy'

export interface LegalDoc {
  id: LegalDocId
  title: string
  sections: { heading: string; body: string }[]
}

export const LEGAL_DOCS: Record<LegalDocId, LegalDoc> = {
  terms: {
    id: 'terms',
    title: '用户协议',
    sections: [
      {
        heading: '1. 关于奇境乐园',
        body: '奇境乐园是一款在浏览器中运行的轻量经营与探索游戏。使用游客模式无需注册；注册账号后，你的乐园档案可以同步到云端，方便换设备继续游玩。',
      },
      {
        heading: '2. 账号与安全',
        body: '注册需要提供邮箱并设置密码。请妥善保管密码，不要把账号借给他人。如发现账号异常，请通过游戏内的反馈入口联系我们。',
      },
      {
        heading: '3. 未成年人',
        body: '本游戏适合儿童在家长陪伴下游玩。未满 14 周岁的用户请在监护人同意并陪同下注册和使用。监护人可以随时要求我们删除孩子的账号与档案。',
      },
      {
        heading: '4. 游戏内容与虚拟物品',
        body: '游戏内的金币、星星等均为游戏内虚拟数值，不可兑换现金。内测期间我们可能调整数值、清理测试数据或重置部分进度，会尽量提前告知。',
      },
      {
        heading: '5. 行为规范',
        body: '请勿利用漏洞、外挂或其他不正当方式获取游戏进度，不要尝试干扰服务运行。违反规范的账号可能被限制使用。',
      },
      {
        heading: '6. 协议更新',
        body: '协议更新后会在登录页提示，并在你再次注册或登录时请你确认。',
      },
    ],
  },
  privacy: {
    id: 'privacy',
    title: '隐私政策',
    sections: [
      {
        heading: '1. 我们收集什么',
        body: '账号信息：邮箱（用于登录与找回密码）。游戏数据：乐园档案、金币、任务进度、图鉴与到访记录。设备本地数据：游客档案与偏好只保存在你的浏览器里。',
      },
      {
        heading: '2. 为什么收集',
        body: '仅用于提供登录、云端同步与找回密码，以及改进游戏体验（例如发现崩溃与卡顿）。我们不会出售你的个人信息，也不做面向儿童的定向广告。',
      },
      {
        heading: '3. 数据存放在哪里',
        body: '游客数据保存在本设备浏览器中，清除浏览器数据会丢失。注册用户的档案存放在云端数据库，按账号隔离。',
      },
      {
        heading: '4. 你的权利',
        body: '你可以随时在账号设置中修改资料，或联系我们查询、导出、删除你的数据。监护人可代未成年人行使这些权利。',
      },
      {
        heading: '5. 未成年人保护',
        body: '我们不会主动收集与游戏无关的儿童个人信息。如果发现在未取得监护人同意的情况下收集了未成年人信息，将尽快删除。',
      },
      {
        heading: '6. 政策更新',
        body: '政策变更会通过登录页提示，重大变更会请你重新确认。',
      },
    ],
  },
}

export interface LegalConsent {
  version: string
  acceptedAt: string
}

export function hasAcceptedCurrentLegal(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    const raw = storage.getItem(LEGAL_CONSENT_STORAGE_KEY)
    if (!raw) return false
    return (JSON.parse(raw) as LegalConsent).version === LEGAL_VERSION
  } catch {
    return false
  }
}

export function recordLegalConsent(storage: Pick<Storage, 'setItem'>, now = new Date()): void {
  try {
    const consent: LegalConsent = { version: LEGAL_VERSION, acceptedAt: now.toISOString() }
    storage.setItem(LEGAL_CONSENT_STORAGE_KEY, JSON.stringify(consent))
  } catch {
    // 存储不可用（隐私模式等）：同意只在本次会话内有效，不阻塞注册。
  }
}
