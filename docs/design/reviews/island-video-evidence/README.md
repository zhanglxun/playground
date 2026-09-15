# 海岛参考视频证据

取证日期：2026-09-15。原视频保留不动；本目录是抽帧和当前主题预览，不是优化后的效果。

## 视频抽帧

| 文件 | 内容与读法 |
| --- | --- |
| `build-contact.jpg` | 建造全片，1 fps；从左到右、从上到下，约0–11秒 |
| `explore-contact.jpg` | 探索全片，1 fps；约0–21秒，末尾空格为黑色 |
| `build-assembly-00-06.jpg` | 建造0–6秒，2 fps；12格 |
| `fish-motion-00-04.jpg` | 探索0–4秒，4 fps；16格，观察水下彩色小鱼及船 |
| `wildlife-motion-13-17.jpg` | 探索13–17秒，4 fps；16格，观察白色海鸟离水及水圈 |
| `build-05.png` / `build-10.png` | 建造5秒/10秒，原分辨率 |
| `explore-02.png` / `explore-14_5.png` | 探索2秒/14.5秒，原分辨率 |

时间来自 ffmpeg seek/fps 抽样，联系表用于事件定位，不代表动作的完整逐帧轨迹。未对音频进行分析。

## 当前主题基线

分辨率1716×1270、deviceScaleFactor=1、Headless Chromium 149。截图来自独立主题预览，含基础世界布景；不是某个玩家存档。

- `current-atoll-overview.png`：`/theme-scene-preview.html?theme=atoll-lagoon&hour=13`
- `current-atoll-cove.png`：`/theme-scene-preview.html?theme=atoll-lagoon&hour=13&target=-65,0,20&pos=30,110,145&zoom=3.6`

页面仍在动画，两个截图未锁定绝对动画时刻。只作外形/构图现状证据，不能用像素差判定后续动态实现优劣。实施期应补固定随机种子、固定展示时间的截图和实际游戏基线。

测量：通过页面动态导入 `createAtollLagoonWorld`、`ATOLL_LAGOON_THEME`、`summarizeSceneCost`；创建一个独立world，预热60次，以1/60秒时间序列调用240次update，按performance.now差值排序。数值详见评估报告；未测GPU帧时。
