---
name: web-audio-procedural-sfx
description: >-
  Use when designing or extending procedural ambient soundscapes or physical
  sound effects (wind, surf, gull calls, ship bells, ice creaks, engine hums)
  with Web Audio API and zero external audio files.
---

# Web Audio 程序化空间声景合成规范

本 Skill 指导使用原生 **Web Audio API** 构建无需外部音频文件的实时声景与物理事件音效，并与本项目现有 `src/audio/` 架构与生命周期要求对齐。

## 核心步骤

1. **遵循浏览器自动播放解锁与后台挂起契约**
   - 仅在用户交互后创建或 `resume()` `AudioContext`；绑定 `document.visibilitychange`，页面不可见时 `suspend()`，恢复可见时 `resume()`。
   - 若设备不支持或初始化抛错，安全降级静音，不阻塞主渲染循环。

2. **构建总控总线（动态压缩 + 自制卷积混响）**
   - 主总线经过 `DynamicsCompressorNode` 防止多事件并发削波。
   - 用指数衰减的低通白噪声缓冲区生成开阔空间卷积混响（`ConvolverNode`），按距离远近控制干/湿发送比。

3. **预生成无缝循环底噪 + 调度离散物理事件**
   - 底噪缓冲（白/粉/布朗噪声）首尾做 `0.4s` 等功率交叉淡化，避免循环接缝喀哒声。
   - 风、海浪、冰裂、海鸥、钟声、引擎声部参数详见 [synth-recipes.md](./references/synth-recipes.md) 与代码底座 [web-audio-starter.md](./examples/web-audio-starter.md)。

4. **接入 3D 空间衰减与清理**
   - 用相机世界坐标与右轴向量计算每个声源的距离衰减、空气高频滚降（`lowpass`）与左右声像（`StereoPannerNode`）。
   - 场景退出或销毁时断开并释放 `AudioContext` / 节点引用。
