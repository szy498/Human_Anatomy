# 交互设计与动效说明（Apple / Emil Kowalski Design Engineering）

这份网站的「手感」遵循 [emilkowalski/skills](https://github.com/emilkowalski/skills) 中的 `emil-design-eng` 与 `apple-design` 两个 skill，把 Apple 平台上的交互工程原则落到了纯 CSS/JS 上：

## 核心原则

1. **响应发生在按下瞬间**：按钮、卡片、切换项、分页按钮在 `:active` 时缩到 `0.97`（卡片 `0.992`），时长 110ms，不等松开。
2. **动效使用正确的曲线**：默认 `cubic-bezier(.23,1,.32,1)`（ease-out），抽屉/开关位移使用 `cubic-bezier(.32,.72,0,1)`；避免 `ease-in-out` 或默认 `ease`。
3. **只动 composite 属性**：过渡集中在 `transform`、`opacity`、`background-color`、`box-shadow`，不触发布局。
4. **模态从中心缩放出现**：`scale(.96) + translateY(10px) → 1`，280ms；关闭 170ms 还原，遮罩层同时淡出并在 175ms 后隐藏，关闭动画期间可被再次打开打断。不使用 `scale(0)`。
5. **毛玻璃材质**：顶栏 `backdrop-filter: blur(20px) saturate(180%)`，半透明白底；滚动后透明度提高、阴影加深。模态遮罩 `rgba(16,36,26,.46)` + `blur(8px)`。
6. **表单与开关有物理感**：复选框为 iOS 风格开关（38×22 圆角胶囊、22px 白色滑块、220ms 抽屉曲线、按下时 0.95 缩放）。
7. **克制的 hover**：悬停只做轻微上浮/提亮，且只在 `@media (hover:hover)` 下生效，触屏没有粘滞 hover。
8. **可访问性**：`prefers-reduced-motion` 下取消所有位移/缩放动画、保留颜色与透明度反馈；`prefers-reduced-transparency` 下顶栏与模态改为实色、关闭模糊。
9. **不打断的反馈**：答案揭示 220ms opacity + -4px 位移；词汇揭示 220ms 淡入；分段控件切换 240ms 缩放淡入；图谱悬浮提示使用 `@starting-style` 进入。
10. **支持键盘与焦点**：`:focus-visible` 显示 2px 绿色焦点环；标签/输入/按钮设置 `touch-action: manipulation`，消除点击延迟。

## 实现位置

- `assets/style.css` 末尾 `/* ===== Apple-style feel ... ===== */`：设计 token、按压/悬停/焦点、顶栏材质、模态、开关、减少动效与减少透明度的媒体查询。
- `assets/app.js`：`openModal` / `closeModal` 支持打断的过渡、`initTopbarScroll` 监听滚动材质切换。
- 课件梳理约 10 处字号整体调大（正文 15px、标题 23px、词条 12.8px、标签 13px），阅读更接近讲义。

## 第二轮手感升级

- **导航滑块**：顶栏标签改为单一滑块跟随选中项，360ms 弹性曲线；手机端切换时自动将当前标签居中滚入视野。
- **习题翻页方向感**：上一题/下一题根据方向从左侧或右侧轻微滑入（300ms），章节/题号跳转保持一致方向。
- **答案抽屉**：答案展开由突然显示改为 `grid-template-rows` 高度过渡 + 透明度淡入（320ms），收起同样平滑；支持打断。
- **开关弹性**：iOS 风格开关的滑块在按住时拉伸变宽（手指触感），切换时带轻微回弹。
- **已掌握计数**：勾选/取消已掌握时右上角计数轻微弹跳（360ms）。
- **首屏卡片错峰入场**：9 张章节卡片以 36ms 间隔依次上浮淡入，避免整页一起出现。
- **其他**：主按钮悬停微抬、关闭按钮/词汇出处链接的按压反馈、词汇行悬停/按下高亮、文本选中色与滚动回弹抑制。

## 可以继续扩展的方向

仓库里还有 `animate`、`apple-design`、`gestures`、`mobile-native`、`choreograph`、`animation-performance`、`improve-animations` 等 skill，可未来用于：手势抽屉、弹簧式页面切换、移动端原生手感增强、动画性能审计与自动改进。
