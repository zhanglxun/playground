# 崖岛海防 · 试玩战报

把测试台「导出战报」下载的 `崖岛海防战报-日期-时间.json` 放在这里，Claude 用它分析平衡（格式见 `src/themes/cliffFortress/defense/defenseReport.ts`，说明见 `docs/planning/1.18.3-崖岛海防-执行任务单.md` §10）。

- 一个文件里是浏览器本地攒下的最近若干局，每局若干份战报（每次海盗进攻一份）。
- 文件名不用改；同一天多次导出就多放几个，分析时按 `runId` 去重。
- 用过跳幕、加金币、无敌的局会在 `testTools` 里标出来，分析时单独看。
