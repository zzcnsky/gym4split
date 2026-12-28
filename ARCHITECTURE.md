# 架构说明

## 文件职责
- `index.html`：主界面、样式表、全部训练计划数据与交互逻辑（约 75 KB）。
- `media/a/*.webp`：30 个动作的慢速全程动图。
- `media/s/*_*.jpg`：30 组共 120 张动作分解静图（第 0 张同时用作动图未入视口时的轻量占位图）。
- `manifest.webmanifest`：桌面快捷方式与全屏独立运行配置。
- `sw.js`：离线缓存与后台分批预缓存脚本。
- `icon-180.png` / `icon-192.png` / `icon-512.png`：iOS 主屏幕与通用应用图标。
- `.nojekyll`：告知 GitHub Pages 原样输出静态文件，不经过 Jekyll 处理。

## 调用关系
`index.html` 启动后先隐藏脚本拦截提示条，按当前周/日渲染页面；卡片进入视口附近时通过 `IntersectionObserver` 把占位静图切换为 `./media/a/*.webp` 动图，离开视口切回静图。页面随后注册 `sw.js` 并发送 `PRECACHE_MEDIA` 消息，由 Service Worker 以低并发队列缓存全部 150 个媒体文件。

## 关键设计决定
- 放弃把媒体 Base64 内嵌进单文件 HTML，改为独立二进制文件：首屏加载体积从约 7.7 MB 降到约 75 KB，避免手机浏览器主线程卡顿或内存崩溃。
- 全部资源使用 `./` 相对路径：同时兼容根域名与 GitHub Pages 子路径（`/gym4split/`）。
- 沿用 `gym4split_v5_state` 存储键：确保用户若之前导入过备份 JSON 可无缝恢复。
