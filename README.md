# Bilibili 直播纯音频模式

> 看直播只听声音：点一下按钮，脚本只解码音频轨、跳过画面解码，降低 CPU / GPU 占用，适合挂机黑听。

[安装](#安装) · [使用](#使用) · [原理](#原理) · [常见问题](#常见问题) · [开发](#开发) · [许可证](#许可证)

## 功能

- **真正的纯音频**：用 mpegts.js 以 `hasVideo: false` 解析 HTTP-FLV，只解 AAC 音轨，画面数据直接丢弃、不进入解码
- **暂停原播放器**：不是把画面藏起来，而是 `pause()` + 隐藏 + 静音，真正停止视频解码
- **无级切换**：再点一下立刻恢复画面和声音，并自动追到直播最新进度
- **自动重连**：断流、地址过期、清晰度切换都会自动重新取流，最多重试 3 次
- **站内切房**：同标签页换直播间（SPA 跳转）自动切到新房间的声音
- **只解一个按钮**：同源 iframe 里的播放器由顶层统一接管，全页只有一个悬浮按钮
- **位置记忆**：按钮可拖动，位置存到 localStorage，窗口缩放也不会跑出屏幕
- **按需显示**：只在直播间页面注入，首页 / 分区页 / 普通视频页不打扰
- **失败有提示**：未开播、取流失败会明确弹出 toast，不会假装切换成功

## 安装

1. 安装用户脚本管理器：[ScriptCat](https://scriptcat.org/) 或 Tampermonkey
2. 打开安装地址：

   <https://raw.githubusercontent.com/illlustionary/bilibili-audio-mode/master/dist/script.user.js>

3. 在管理器中确认安装

脚本头已内置 `@updateURL` / `@downloadURL`，版本号变化后管理器会自动检查更新（ScriptCat 需开启「自动更新」）。

> 从 `master` 分支的 `dist/script.user.js` 安装即可，这是 CI 构建出的最终产物，不需要自己构建。

## 使用

1. 打开任意 B 站直播间，例如 `https://live.bilibili.com/6`
2. 右下角会出现圆形按钮：
   - 蓝色（摄像机图标）= 当前是正常视频模式
   - 绿色（音符图标）= 当前是纯音频模式
3. 点击切换；再点一下恢复画面
4. 按钮可长按拖动，位置会被记住

切回视频时，原播放器会恢复到直播最新进度，不需要手动拖进度条。

## 原理

```
┌──────────────┐   getRoomPlayInfo (qn=150)   ┌──────────────┐
│  取流模块     │ ───────────────────────────► │  HTTP-FLV    │
│  stream.js   │  页面数据 / 资源记录 兜底      │   CDN 地址    │
└──────┬───────┘                              └──────┬───────┘
       │                                             │
       │  URL                                        │
       ▼                                             ▼
┌──────────────────────┐                    ┌─────────────────┐
│  mpegts.js 音频引擎   │ ◄──────────────────│  复用 FLV 流     │
│  hasVideo: false     │                    └─────────────────┘
└──────┬───────────────┘
       │ 只输出 AAC
       ▼
   <video> 元素（无画面）
```

1. 调用 `getRoomPlayInfo` 获取 HTTP-FLV 地址，`qn=150` 取低清晰度以降低带宽
2. 用 `mpegts.createPlayer({ type: 'flv', hasVideo: false, isLive: true })` 只解析音频轨
3. 原播放器 `pause()` 并隐藏，视频解码完全停止
4. 退出时恢复原播放器、显示、`play()`，并 seek 到直播进度

取流有三层兜底：**取流接口 → 页面全局 `__NEPTUNE_IS_MY_WAIFU__` → `performance` 资源记录**，前一层失败自动换下一层；地址缓存 10 分钟，并校验 `expires` 签名。

## 已知限制

- **流量不会降到「纯音频」那么小**：B 站直播是一路音视频复用的 FLV，脚本只能降低清晰度来少下数据，视频数据仍会下载，只是不解码
- **依赖 MSE**：iOS 17.0 及更早的 Safari 不支持 Media Source Extensions，无法使用
- **只支持直播**：普通视频、番剧页面不会注入按钮
- 属于第三方脚本，B 站前端改版可能导致失效，欢迎提 Issue

## 常见问题

**按钮不出现？**
确认是直播间页面（`live.bilibili.com/数字`），并且脚本在管理器中已启用。

**提示「当前直播间未开播」？**
直播间确实没开播；开播后重新点一次即可。

**提示「获取直播流失败」？**
可能是接口风控或网络问题，刷新页面重试；仍然失败请带上浏览器控制台日志提 Issue。

**自动更新没反应？**
脚本版本号由 CI 自动递增（`主版本.次版本.修订号.构建号`），确认管理器开启了自动更新，并且能访问 GitHub raw 地址。

## 开发

环境要求：Node.js ≥ 18

```bash
npm install
npm run build   # 构建一次，产物 dist/script.user.js
npm run dev     # 监听源码变化并自动构建
```

本地构建的版本号就是 `src/usermeta.js` 里写的版本；CI 构建时会把构建号追加为第四段（如 `2.0.1.42`），保证每次产物都能触发更新。

### 目录结构

```
src/
  index.js      入口：按钮、路由变化、iframe 收集、定时同步
  audio.js      mpegts 音频引擎、进入/退出音频模式、断流与切房重连
  stream.js     取流：接口 / 页面数据 / 资源记录三级兜底 + 缓存
  observer.js   监听 video 增删与 src 变化
  drag.js       拖拽、位置持久化、视口约束
  ui.js         toast 提示
  svg.js        按钮图标
  style.css     按钮与 toast 样式
  usermeta.js   用户脚本元数据
scripts/
  build.mjs     esbuild 打包脚本
.github/workflows/
  build-userscript.yml   GitHub Actions 流水线
dist/
  script.user.js         构建产物（由 CI 自动回推）
```

### 自动构建

推送到 `master` 后，GitHub Actions 会：

1. 安装 Node 24 并缓存 npm 依赖
2. `npm ci`
3. `npm run build`，用 `github.run_number` 生成 `@version`
4. 产物有变化时自动提交回 `master`（提交信息带 `[skip ci]`，不会循环触发）

流水线使用仓库自带的 `GITHUB_TOKEN`，只需在 workflow 里声明 `permissions: contents: write`，不需要额外配置令牌。

## 贡献

欢迎 Issue 和 PR。提交前请先跑一遍 `npm run build` 确认能正常构建。

## 许可证

[AGPL-3.0](./LICENSE)

本项目为非官方第三方脚本，与哔哩哔哩无关联，仅供学习与个人使用。
