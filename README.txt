Apple TV、F1 与 Fitness+ 的 Loon 中文字幕插件

F1、Apple TV 电影
https://raw.githubusercontent.com/julianaexx/apple-tv-fitness-loon/main/loon/apple-video-subtitles-f1-deepseek.plugin

Apple Fitness+
https://raw.githubusercontent.com/julianaexx/apple-tv-fitness-loon/main/loon/apple-fitness-deepseek.plugin

在 Loon 中按 URL 添加所需插件。启用 MITM 并在系统中安装和信任 Loon 证书。
在插件参数中填写自己的 DeepSeek API Key，密钥仅保存在本机。
如果原来已启用旧版的同类插件，请关闭对应旧版以免规则重复命中。

主订阅的 F1 播放请求使用 v4.14，UTS 元数据由独立轻量脚本处理。
UTS 规则只匹配 sporting-events 和 movies 节目详情接口。
首页、栏目、用户设置及其他 UTS 接口直接使用 Apple 原始响应。
F1 体育点播入口保留原播放地址，跨脚本的入口缓存缺失时也可获取播放主列表。
脚本依据 Apple 主列表声明的英文字幕资源建立映射，缺少 ID 时从字幕分片确认。
修复覆盖缺少精简版标记及独立字幕资源的离线用例，实际回放效果仍待设备验证。
如果 Apple TV 内容无法加载，请先关闭此插件，重新打开 Apple TV 确认恢复加载。
主订阅后续更新的设备播放效果仍需实际验证。

F1 和 Apple TV 统一使用本文开头的主订阅，后续修复与回退均通过同一个链接更新。
之前添加过其他 F1 插件时，请关闭其他插件，并在主订阅参数中填写 DeepSeek Key。
元数据入口与 F1 播放请求分别引用固定脚本，翻译仅在字幕分片请求中执行。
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
