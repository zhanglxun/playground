# Steam 桌面发行与平台服务架构

> 决策日期：2026-09-13  
> 适用范围：`playground` 的 Steam 首发版，以及未来 Switch / 其他平台版本。  
> 状态：架构评估完成；尚未立项实施。

## 1. 结论

《悉尼小小乐园经理》可在不重写 Three.js 渲染、经营模拟或内容系统的前提下发行到 Steam。当前工程已具备可发布产品的核心基础：固定时间步模拟、领域层与渲染层分离、TypeScript 测试覆盖、存档版本迁移、多乐园槽位与云端冲突处理。

Steam 正式版不应只是在商店页启动一个网页链接，而应将 Vite 产物封装为 Windows 桌面程序，并通过 Steamworks 接入 Steam 身份、云存档、成就、统计、手柄和 Overlay。

```text
现有 Vite / React / Three.js 游戏
              ↓
Electron 桌面壳（Windows 首发）
              ↓
Steamworks 原生桥接层
              ↓
Steam ID / Cloud / 成就 / Input / Overlay
```

Three.js 不是 Steam 发行的阻碍。它继续负责程序化场景、WebGL 渲染和互动；需要新增的是桌面运行时与平台服务适配层。

## 2. 当前工程评估

| 能力 | 当前状态 | Steam 版处理 |
|---|---|---|
| Three.js / WebGL 场景 | 已完成，程序化模型与主题包成熟 | 原样保留，运行在桌面 WebView 中 |
| React / Zustand UI | 已完成 | 原样保留；补齐手柄焦点导航、1280×800 布局和全屏 UI |
| 游戏模拟 | 已完成，固定时间步、领域层不依赖渲染 | 原样保留 |
| 本地存档 | IndexedDB | Steam 版改为用户目录中的存档文件 |
| 云存档 | Supabase + 账号密码 + CAS 冲突处理 | Steam 首发版使用 Steam Cloud；Supabase 作为未来跨平台层保留 |
| 自动化测试 | 单测、集成、Playwright E2E 已具备 | 新增桌面壳冒烟测试、Steam 测试 AppID 联调清单 |

当前 `src/save/` 已把存档业务、版本迁移和存储入口拆开；`CloudGameSaveGateway` 的 revision、哈希和条件更新机制可继续服务于将来的跨平台同步，而不应被 Steam 首发需求推翻。

## 3. 发行平台策略

### 3.1 首发：Steam（Windows + Steam Deck）

Steam 是首发平台。首发目标是验证产品完成度、Demo 转化、愿望单、评测和家庭用户留存，而不是同时承接所有平台的运营复杂度。

Steam 首发版本必须具备：

- 键鼠和常见手柄完整可玩；
- Steam Deck 的 1280×800 布局、清晰字号和可用手柄焦点；
- Steam Cloud 存档同步；
- 成就与基础统计；
- 离线可游玩；
- 英文商店页、截图、预告片、Demo 和客服邮箱；
- 面向儿童的隐私最小化设计。

### 3.2 第二阶段：Nintendo Switch

Switch 是面向儿童与家庭用户的高匹配平台，但应在 Steam 版本完成、控制器体验稳定和资产性能预算明确后进入。其额外成本来自开发硬件、平台 SDK、性能/提交审核与移植测试，而不是玩法重做。

### 3.3 Epic 与其他主机

Epic Games Store 可作为 PC 扩展渠道。若其他 PC 商店已启用成就，需要保持成就对等；若加入多人模式，需要跨 PC 商店互通。PlayStation/Xbox 则在 Steam 与 Switch 的市场验证后评估。

### 3.4 不作为首发目标：移动端

iOS / Android 是独立的产品与商业化决策。儿童向移动产品会带来应用商店审核、设备性能分层、账号/隐私、支付和获客成本，不与 Steam 首发捆绑。

## 4. 平台服务边界

建立运行时无关的平台接口，业务层不得直接调用 Steamworks 或 Electron API：

```ts
interface PlatformService {
  getIdentity(): Promise<{ platform: 'steam' | 'browser'; id: string; displayName?: string }>
  unlockAchievement(id: string): Promise<void>
  getStatistic(id: string): Promise<number | null>
  setStatistic(id: string, value: number): Promise<void>
  readCloudFile(path: string): Promise<Uint8Array | null>
  writeCloudFile(path: string, data: Uint8Array): Promise<void>
}
```

- 浏览器开发和网页试玩版使用 `BrowserPlatformService` / mock 实现；
- Electron Steam 版通过安全 IPC 调用主进程的 Steamworks 实现；
- 将来 Switch、Epic、主机版各自实现同一接口；
- 领域规则、`GameSave`、主题内容和渲染层不感知具体平台。

Steam Cloud 是文件同步能力，不是任意结构化数据库；Steam 玩家资料也不应被视为自有账号系统或业务数据库。

## 5. 存档与账号决策

### 5.1 Steam 首发版：不建自有账号与服务器

Steam 首发版采用以下方案：

```text
SteamID 作为平台身份
        ↓
用户本地目录中的版本化存档文件
        ↓
Steam Cloud 自动同步
```

存档建议按槽位和配置拆分：

```text
save/
├── profile.json
├── park-slot-01.json
├── park-slot-02.json
└── settings.json
```

现有 IndexedDB 仅适用于浏览器版本。Steam Cloud 无法自动同步 IndexedDB，因此桌面版必须实现文件型 `LocalSavePersistencePort`。存档 Schema、迁移和槽位逻辑保持不变。

此方案的好处：

- 无邮箱、密码、验证码和账号找回；
- 无自建服务器运维与云数据库成本；
- 不收集儿童邮箱或不必要的个人资料；
- Steam Cloud 负责换电脑后的存档恢复；
- 支持离线游玩。

### 5.2 保留 Supabase，但只用于未来跨平台

当前 Supabase 云存档不删除。它在以下需求出现后启用：

- Steam、Switch、iPad / Android 间的跨平台存档；
- 多人协作乐园或公开分享；
- 远程配置、实时活动、审核后台；
- 不依赖 Steam 的自有玩家账号体系。

届时身份链路必须是“服务端验证平台身份票据 → 内部 `playerId` → 云端数据”，不能信任客户端直接上传的 SteamID。现有 `CloudGameSaveGateway` 的 CAS 与冲突解决模型可延续到该方案。

## 6. 儿童产品与数据最小化

首发版本默认遵循：

- 单人、离线优先；
- 不做公开聊天、陌生人私信、用户上传内容；
- 不使用广告 SDK、行为广告或不必要的第三方分析；
- 不要求孩子填写邮箱、手机号、生日或真实姓名；
- 仅使用平台侧的购买和身份能力；
- 若后续引入自有账号/分析/社交，先完成隐私与家长同意的专项评估。

这是产品体验选择，也是降低 COPPA、GDPR-K 等儿童数据合规风险的工程边界。

## 7. 实施工作包（立项后执行）

### P0：可行性验证

- [ ] 将 Vite `dist/` 封装进 Electron；
- [ ] 在 Windows 机器上验证 WebGL、音频、文件读写、全屏和离线启动；
- [ ] 通过 Steam 测试 AppID 验证 Overlay、SteamID 和成就；
- [ ] 新建 `PlatformService` 与 Browser mock，不改动领域层。

### P1：可发行基础

- [ ] 实现文件型存档仓储，并从 IndexedDB 平滑迁移已有桌面测试存档；
- [ ] 配置 Steam Cloud；
- [ ] 接入成就、统计、错误日志和用户可见的存档恢复反馈；
- [ ] 完成键鼠、Xbox / PlayStation / Steam Deck 控制器映射；
- [ ] 增加桌面构建、启动和存档迁移的自动化测试。

### P2：商店与体验验证

- [ ] Steam 商店页、英文文案、截图、预告片与隐私说明；
- [ ] 可独立游玩的 Demo；
- [ ] Steam Deck 可读性、性能和控制器验收；
- [ ] 多机 Steam Cloud 冲突与恢复测试；
- [ ] 通过测试分支进行外部试玩。

### P3：平台扩展评估

- [ ] 根据 Steam Demo 数据和发售表现，评估 Switch 移植；
- [ ] 若决定跨平台，再立项 Supabase 平台身份验证和统一 `playerId`；
- [ ] Epic / 主机渠道按实际收益与支持成本单独立项。

## 8. 明确不做的事项

- 不为 Steam 首发重写为 Unity 或 Godot；
- 不把现有浏览器试玩版下线；
- 不把 Steam Cloud 当成全平台数据库；
- 不在首发阶段做自建账号、多人联机或用户公开分享；
- 不把 AI 生成资产未经权利核验、人工整理和 Steam 内容披露就交付给玩家。

## 9. 外部规则与参考

- Steam Direct：每个产品 100 美元提交费，达到指定收入门槛后可回收；
  <https://partner.steamgames.com/doc/gettingstarted/appfee>
- Steam Cloud：<https://partner.steamgames.com/doc/features/cloud>
- Steam Deck 兼容性：<https://partner.steamgames.com/doc/steamhardware/compat>
- Steam 内容问卷与生成式 AI 披露：<https://partner.steamgames.com/doc/gettingstarted/contentsurvey>
- Nintendo 个人开发与自发行：<https://developer.nintendo.com/web/development/home>
- Epic Games Store 发行要求：<https://store.epicgames.com/distribution>

