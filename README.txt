Apple TV、F1 与 Fitness+ 的 Loon 中文字幕插件

F1、Apple TV 电影
https://raw.githubusercontent.com/julianaexx/apple-tv-fitness-loon/main/loon/apple-video-subtitles-f1-deepseek.plugin

Apple Fitness+
https://raw.githubusercontent.com/julianaexx/apple-tv-fitness-loon/main/loon/apple-fitness-deepseek.plugin

在 Loon 中按 URL 添加所需插件。启用 MITM 并在系统中安装和信任 Loon 证书。
在插件参数中填写自己的 DeepSeek API Key，密钥仅保存在本机。
如果原来已启用旧版的同类插件，请关闭对应旧版以免规则重复命中。

主订阅已回退到原始 v4.8 脚本，下载地址保持主订阅链接。
回退用于撤销后续更新。当前部分回放的 subtitle-id 校验错误仍待适配。
如果 Apple TV 内容无法加载，请先关闭此插件，重新打开 Apple TV 确认恢复加载。
主订阅后续更新的设备播放效果仍需实际验证。

F1 4.13 候选版
https://raw.githubusercontent.com/julianaexx/apple-tv-fitness-loon/main/loon/apple-video-subtitles-f1-candidate.plugin
UTS 响应处理固定使用原始 v4.8，仅 F1 字幕桥接请求使用候选脚本。
支持从 Apple 主列表和字幕子列表确定独立的英文字幕资源 ID。
首次在 iPhone 或 iPad 中测试时，请只启用候选版并填写 DeepSeek Key。
依次检查首页、影片详情、普通影片、完整 F1 回放和原先出错的正赛 30 分钟精简版。
候选版尚待设备播放验证，主订阅继续引用原始 v4.8。

此前用户确认可用的 v4.8 回退测试版
https://raw.githubusercontent.com/julianaexx/apple-tv-fitness-loon/main/loon/apple-video-subtitles-f1-vod-test.plugin
使用同一份原始 v4.8 运行脚本，固定在本项目的首个提交。
两份 F1 插件请任选一份启用，并在当前启用插件中填写 DeepSeek Key。
有可用英文字幕的排位、练习、冲刺、冲刺排位和 30 分钟精简回放可由 DeepSeek 翻译。
电影和现成 F1 字幕来自 rexchen1803/apple-video-subtitles 的 v261201a 固定资源。
https://github.com/rexchen1803/apple-video-subtitles

Fitness+ 根据课程的英文字幕生成简体中文字幕轨道。
本项目的两套 DeepSeek 脚本随仓库提供，插件引用固定提交。

构建与离线验证（需要 Python 3.10+ 和 Node.js）

  python tools/generate_loon.py
  python tools/build_fitness_plugin.py
  python tools/generate_loon.py --check
  python tools/build_fitness_plugin.py --check
  python -m unittest discover -s tools
  node tools/test_f1_deepseek.mjs
  node tools/test_f1_deepseek.mjs --candidate
  node tools/test_fitness_deepseek.mjs

发布脚本更新时，先提交 scripts 下的运行脚本。再将生成工具中的脚本 URL
改为新提交并重新生成插件。用户刷新订阅后即可加载更新后的脚本。
F1 离线测试从 Git 固定提交读取原始 UTS 脚本，需要仓库包含 e288875 提交。
