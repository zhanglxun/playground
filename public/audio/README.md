# Audio assets

运行时通过 `/audio/...` 加载这里的资源。建议结构：

```text
audio/
  themes/
    sydney/day.ogg
    guangzhou/day.ogg
    paris/day.ogg
    egypt/day.ogg
    new-zealand/day.ogg
    atoll-lagoon/day.ogg
  effects/
    build-complete.ogg
    coin.ogg
    mission-complete.ogg
```

每个资源入库时必须同时登记来源、作者、授权范围和必要的署名文本。优先提交可无缝循环的 Ogg；确有兼容需求时再增加同名 MP3。背景音乐建议控制在 1–2 MB，短音效控制在 100 KB 左右。

六个已上线主题都使用独立编曲，不再回退到听感相似的占位嗡鸣。悉尼的生成入口是
`tools/buildSydneyTheme.sh`，其余五个主题由 `tools/buildRemainingThemeMusic.sh` 生成。
短音效仍由 `tools/generateDemoAudio.sh` 生成。

翡翠孤峰使用独立原创曲《山岚碧潮》，运行资源为 `themes/jade-peak/day.mp3`。
由 `tools/generateJadePeakMusic.py` 生成（numpy + ffmpeg），不依赖第三方音源。
48 小节六拍循环，约 85 秒，立体声 160 kbps；设计与固定旋律动机见
`docs/design/specs/翡翠孤峰-主题音乐.md`。主题开关、音量与巡游切换沿用统一音频系统。

珊瑚群岛使用独立原创曲《扬帆潮声》，运行资源为 `themes/coral-archipelago/day.mp3`。
由 `tools/generateCoralArchipelagoMusic.py` 生成（numpy + ffmpeg），不依赖第三方音源。
36 小节摇摆 4/4，约 86 秒，立体声 160 kbps；设计与固定旋律动机见
`docs/design/specs/珊瑚群岛-主题音乐.md`。
