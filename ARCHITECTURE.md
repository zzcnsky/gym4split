# 架构说明

## 文件职责
- `index.html`：主界面、样式表、全部训练计划数据、卡片静音视频预览与灯箱有声/慢放播放器逻辑。
- `media/v/*.mp4`：29 个带教练原声的 480×854 H.264 + AAC 示范视频（`+faststart` 流式优化）。
- `media/a/d1_4.webp`：坐姿器械推肩动漫平替循环动画（原视频无此固定器械）。
- `media/s/*_*.jpg`：30 组共 120 张动作分解静图（第 0 张兼作视频封面占位图）。
- `manifest.webmanifest`：桌面快捷方式与全屏独立运行配置。
- `sw.js`：Service Worker v2（核心壳网络优先、静图缓存优先、视频缓存命中后按 `Range` 头返回 `206 Partial Content`，支持单视频自动缓存与一键全量缓存）。
- `icon-180.png` / `icon-192.png` / `icon-512.png`：iOS 主屏幕与通用应用图标。
- `.nojekyll`：告知 GitHub Pages 原样托管静态文件。

## 调用关系
`index.html` 渲染卡片时，对视频动作输出 `<video muted loop playsinline preload="none" data-src="./media/v/<key>.mp4" poster="./media/s/<key>_0.jpg">`，由 `IntersectionObserver` 在进入视口附近时加载并静音循环播放、离开视口暂停。点击卡片打开灯箱时同步以有声模式播放 `#lb-video`，支持 `0.5× / 0.75× / 1×` 调速并通知 `sw.js` 缓存完整视频；关闭灯箱立即清空 `src` 停声释放显存。`d1_4`（含 D4 动作 2 平替）自动走 `<img>` 展示动漫演示。

## 关键设计决定
- 卡片默认静音预览 + 灯箱有声讲解：兼顾手机浏览不打扰、自动播放兼容性与按需听教练要点。
- 避免首次打开强制预缓存 47 MB 视频：默认仅自动缓存约 1.5 MB 界面与静图，视频按「看过自动存 + 统计页一键全部缓存」策略，既省流量又支持健身房完全离线使用。
- Service Worker 对已缓存 MP4 按 `Range` 切片返回 `206`：解决 iOS Safari 离线无法播放或拖动 `<video>` 进度条的问题。
