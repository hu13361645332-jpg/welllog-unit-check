# Contributing

Start with the built-in demo. Open an issue with the version, expected outcome, actual result and a few invented rows that reproduce it. For a unit alias, include a public specification and explain possible ambiguities.

For new builds, copy the label shown in the page footer: “Offline release vX.Y.Z” or “Source checkout (not a frozen release)”. For older offline copies without the new label, use the original release link if known. For a source checkout, include the commit ID when available. The JSON report version alone does not identify the source commit.

Never attach confidential logs. Check file names, screenshots, exported reports and coordinates before sharing.

For code changes, add a regression test, run `node --test` and `node build.js`, then review the generated examples.js and docs/tracks.svg. Keep browser and CLI behavior consistent. Use synthetic fixtures only.

Only when preparing a frozen release, run `node build.js WellLog-Unit-Check.html --release vX.Y.Z` with the actual release version matching the report version. Ordinary builds must remain unstamped; validate the tagged release and exact asset bytes before publishing. Keep the stable download filename.

欢迎中文反馈。新版页面底部显示离线发行版或非冻结的源代码构建；反馈时请提供该标识，有条件时提供源代码提交编号或旧离线版的原始发行链接。请说明你想完成的任务、遇到的第一处困难及预期效果。只提供虚构的最小示例，避免披露井号、坐标和工程数据。
