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

16 个主题各有自己的原创曲。除鲸屿外的 15 首都由 `tools/music/<主题>.py` 生成（numpy + ffmpeg，
不用采样和音源库），公共音色与混音在 `tools/music/kit.py`，客观检查用 `python3 tools/music/check.py <主题 id>`。
调性、动机、曲式见 `docs/design/specs/主题配乐-编曲总览.md`。短音效仍由 `tools/generateDemoAudio.sh` 生成。

**旧生成器已停用**：`buildSydneyTheme.sh`、`buildRemainingThemeMusic.sh`、`generateSydneyTheme.swift`、
`generateRemainingThemeMusic.swift`、`generateJadePeakMusic.py`、`generateCoralArchipelagoMusic.py`
会把旧曲写回同一个文件，不要再运行。

鲸屿使用一首原创曲的六个版本（沉睡、启航、雾海、星海、花汛、飞天），运行资源为
`themes/whale-isle/*.mp3`，一次性声音在 `effects/whale/`。都由 `tools/generateWhaleIsleMusic.py`
生成（numpy + ffmpeg），不依赖第三方音源。六版同长、同速、同和声，换版本时接在同一拍上；
说明见 `docs/design/specs/鲸屿-主题音乐.md`。
