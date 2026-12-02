Apple TV、F1 与 Fitness+ 的 Loon 中文字幕插件

F1、Apple TV 电影
https://raw.githubusercontent.com/julianaexx/apple-tv-fitness-loon/main/loon/apple-video-subtitles-f1-deepseek.plugin

Apple Fitness+
https://raw.githubusercontent.com/julianaexx/apple-tv-fitness-loon/main/loon/apple-fitness-deepseek.plugin

在 Loon 中按 URL 添加所需插件。启用 MITM 并在系统中安装和信任 Loon 证书。
在插件参数中填写自己的 DeepSeek API Key，密钥仅保存在本机。
如果原来已启用旧版的同类插件，请关闭对应旧版以免规则重复命中。

F1 使用 v4.12 播放脚本。正赛有现成中文字幕时优先使用。
字幕资源依据 Apple 主列表建立映射，支持缺少精简版元数据的独立英文字幕资源。
英文字幕入口缺少资源 ID 时，从字幕子列表的首个英文 VTT 分片确定并核对后续分片。
诊断日志包含 UTS 入口、密钥配置状态、F1 识别数量、入口改写数量和英文字幕地址摘要。
地址摘要记录域名、路径类型、参数名称和数字资源 ID，省略签名参数值及鉴权头。
实际设备播放状态需要结合 Loon 日志核对。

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
  node tools/test_fitness_deepseek.mjs

发布脚本更新时，先提交 scripts 下的运行脚本。再将生成工具中的脚本 URL
改为新提交并重新生成插件。用户刷新订阅后即可加载更新后的脚本。
