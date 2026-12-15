# ATLAS — 严肃 RP 服务器统一 UI 设计体系（规划稿）

> 适用：FiveM（GTA V Enhanced）· React 18 + TypeScript + Vite + Tailwind
> 基线模板：[fivem-react-template](file:///workspace/fivem-react-template-3udpov04/fxmanifest.lua)
> 参考实现：npwd / pefcl / npwd-weather / ox_banking（仅借鉴结构、状态管理与信息架构，不复制视觉）
> 本文只做规划，不含实现代码。

---

## 0. 结论先行：10 条关键决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | 视觉定位「城市公务终端（Civic Utility）」：冷静、可信、克制，**不是**街机风、不是拟物手机、不是 GTA 黄黑警示条 | 严肃 RP 的核心资产是"可信度"，界面要像真实的政务/金融系统，而不是游戏 HUD 装饰 |
| 2 | 单一强调色（低饱和青绿）+ 低饱和语义色，**禁止**大面积高饱和渐变 | 与游戏内高动态场景竞争注意力会让信息失焦；低饱和在 RT/HDR 场景下更稳 |
| 3 | **描边优先、阴影克制**：1px 内描边承担 90% 的层次表达 | CEF 合成层昂贵，大范围 `box-shadow`/`backdrop-filter` 是 4K 下的主要掉帧来源 |
| 4 | 界面分三层：**L1 HUD（不夺焦点）/ L2 面板（不夺焦点，可操作）/ L3 中枢（夺焦点，全屏级）** | 区分"是否需要 NUI Focus"是 FiveM 交互设计的第一性问题，先定层再定组件 |
| 5 | 面板（银行/背包/商店/组织）采用**固定设计尺寸 + 外层等比 scale**；HUD 用视口相对单位 | 参考 [ox_banking Bank.tsx](file:///workspace/ox_banking-s2l54a50/src/web/src/layouts/bank/Bank.tsx) 的 `h-[768px] w-[1280px]` 固定壳层，保证 1080p→4K→超宽屏布局不塌 |
| 6 | 统一**消息信封 + 结果信封**，NUI 侧封装 `fetchNui`，所有异步页面强制走同一套 loading/empty/error 契约 | 模板现有 `sendMessage` 只返回裸 JSON（[NuiProvider.jsx](file:///workspace/fivem-react-template-3udpov04/web/src/providers/NuiProvider.jsx)），无法区分业务错误；pefcl 的 `ServerPromiseResp` 与 npwd-weather 的 `{ok,data|error}` 是更好的范式 |
| 7 | 组件自研无头 primitives + Radix 白名单（dialog/popover/select/tabs/tooltip），**不引入 MUI** | npwd 用 MUI、pefcl 用 MUI+styled-components，主题覆写成本高；ox_banking 已用 Tailwind+Radix 验证可行 |
| 8 | 字体全部**自托管子集 woff2**，禁止 `@import` 外链字体（ox_banking 现用 Google Fonts / Typekit 外链，不可沿用） | RP 服常有网络隔离/弱网，外链字体 = 首屏 FOUT + 字体缺失回退到系统字体，破坏视觉一致性 |
| 9 | 长列表虚拟化阈值 **> 30 行**，分页 25/50，无限滚动用游标分页 | npwd 已用 react-virtuoso/react-infinite-scroll；背包与交易流水是长列表重灾区 |
| 10 | 落地顺序：**P0 = tokens + 6 个基础组件 + 角色创建/HUD/通知/背包**；其余按 P1/P2 排期 | 先把"每天被看到 100 次"的界面做对，再铺生态 |

---

## 1. 视觉方向与设计原则

### 1.1 一句话定位

> 服务器里所有界面都应该看起来像**同一家机构**出品的终端系统：一名市民从 HUD、手机、银行到组织后台，感知到的是同一个"城市操作系统"，而不是十个资源拼盘。

### 1.2 与 GTA / NPWD 的差异（明确"不做什么"）

| 维度 | GTA V 原生 UI | NPWD | ATLAS（本体系） |
|---|---|---|---|
| 气质 | 街机、警示条、粗描边、斜切 | 拟物 iPhone + MUI 圆角卡片 | 公务终端：平面、等宽数字、细描边、无拟物 |
| 色彩 | 高饱和黄/绿/红 | 逐应用主题（每个 app 一套色） | 全局单强调色 + 组织色仅作**点缀槽位** |
| 字体 | 专用无衬线 + 大写字距 | 混用系统/MUI 默认 | 中文思源黑体子集 + 拉丁 Inter + 金额 IBM Plex Mono |
| 动效 | 弹跳/抖动 | Material 过渡 | 仅状态切换，90–320ms，永不常驻循环 |
| 层级表达 | 发光、外发光 | 阴影 + 圆角卡片 | 1px 描边 + 2 阶表面明度差 |
| 密度 | 低（大按钮） | 中（移动端触摸） | 中高（键鼠为主，32px 命中区下限） |

### 1.3 三层界面架构（决定交互与组件选型）

| 层 | 典型界面 | NUI Focus | 全屏 | 输入 | 示例 |
|---|---|---|---|---|---|
| **L1 HUD** | 状态条、速度表、通缉/区域提示、任务追踪、通知 | 否 | 否 | 无（只读） | 生命/护甲、饥饿度、语音状态 |
| **L2 面板** | 银行、背包、商店、房产、组织、手机 | 是（弹出时） | 否，居中/侧栏 | 键鼠 | 1280×768 固定壳层 |
| **L3 中枢** | 角色创建、地图全屏、手机主屏、多步向导 | 是 | 是 | 键鼠 + 快捷键 | 全屏路由 + 返回栈 |

规则：
- **L1 永不夺取焦点**，`pointer-events: none` 默认（仅可点击的通知例外）。
- **L2/L3 进入即 `SetNuiFocus(true, true)`，退出必须 `SetNuiFocus(false, false)`**，退出路径统一走一个 `closeSurface()`，避免焦点泄漏（这是 FiveM UI 最高频事故）。
- L3 必须有返回栈（Esc 逐层回退，最后一层才是关闭）。

### 1.4 设计原则（8 条，可作为评审 checklist）

1. **状态完整优先于视觉华丽**：任何组件没有 empty/loading/error/disabled 四态不算完成。
2. **信息先于装饰**：任何装饰元素不得降低文本对比度；正文对比 ≥ 4.5:1。
3. **一个界面只有一个主行动**：同屏 primary 按钮 ≤ 1 个。
4. **可逆操作立即生效，不可逆操作二次确认**（删除、转账、解散组织）。
5. **数字要能被"扫读"**：金额/数量/ID 一律等宽数字右对齐、千分位、负数带符号与语义色。
6. **动效只解释状态变化**，不解释"我很酷"；同时最多 1 个元素在做位移动画。
7. **键盘可达**：所有 L2/L3 界面 Tab 可达、Enter/Space 触发、Esc 关闭、焦点环可见。
8. **克制的品牌**：品牌感来自一致的排版与留白，不来自 Logo、纹理或渐变。

### 1.5 视觉语法（可直接照做的细节）

- **表面**：不使用纯黑 `#000`（与游戏暗部融合丢失边界），也不使用纯白文字（HDR 下刺眼）；面板底板为 `#12151A` + 1px `#262B33` 描边。
- **层次**：只允许 3 阶表面（surface-1/2/3），层级靠 2–4 点明度差 + 描边，不靠投影。
- **渐变**：全站仅允许两处——面板顶部 `linear-gradient(180deg, rgba(255,255,255,.04), transparent)` 高光条；主按钮 hover 的 8% 亮度差。**禁止**装饰性大渐变背景。
- **纹理**：用 CSS `repeating-linear-gradient` 极细噪点（opacity ≤ 0.03）表达"终端屏感"，不引入位图（CEF 内存与打包成本）。
- **图标**：线性图标，`stroke-width: 1.5`，尺寸 16/20/24，颜色继承文本色；不做彩色图标。
- **签名元素**：每个面板右下角一行 mono 小字 `ATLAS · v1.0 · <资源名>`（8–10px，text-3 色），建立统一"系统感"。
- **组织色**：仅允许作为 4px 左侧竖条 / 头像环 / 徽章底色使用，不允许改变主按钮颜色。

### 1.6 GTA V Enhanced 相关的设计假设（需技术团队确认）

- Enhanced 的 DX12 + 光追使整体画面更亮、细节更密 → **HUD 底板不透明度上调**（0.68→0.78），并提高描边对比，避免"糊在场景里"。
- 4K 与超宽屏比例更高 → 一律禁止位图 UI 资源（图标/分隔线/纹理），避免缩放模糊。
- 若服务端启用 HDR 管线，需提供 `high-contrast` 主题开关（见 2.7），并**不使用纯白大面积色块**。
- CEF 的 `devicePixelRatio` 在 4K 下为 2，需校验 1px 描边是否被渲染成 2px 发虚 → 技术侧确认，设计侧提供 1px/1.5px 两档描边 token。

---

## 2. Design Tokens

> 单一来源：`web/src/styles/tokens.css`（CSS 变量）+ `tailwind.preset.ts`（映射变量）。业务代码**只能**使用语义 token（`bg-surface-2`、`text-muted`），禁止出现裸色值 `#xxxxxx`。
> 命名法：`--atlas-<类别>-<语义>-<档位>`；Tailwind 侧去掉 `--atlas-` 前缀。

### 2.1 色彩

**基础中性（暗色为唯一默认主题）**

| Token | 值 | Tailwind | 用途 |
|---|---|---|---|
| `bg-canvas` | `#0B0D10` | `bg-canvas` | L3 全屏背景、HUD 底板 |
| `surface-1` | `#12151A` | `bg-surface-1` | 面板底板 |
| `surface-2` | `#171B21` | `bg-surface-2` | 卡片、列表行 hover |
| `surface-3` | `#1E232B` | `bg-surface-3` | 输入框、选中行、内嵌区块 |
| `line-subtle` | `#232830` | `border-line-subtle` | 分隔线、表格行线 |
| `line-strong` | `#333A45` | `border-line-strong` | 面板外框、输入框边框 |
| `text-primary` | `#E8EBEF` | `text-primary` | 标题、正文（非纯白） |
| `text-secondary` | `#A6AEBA` | `text-secondary` | 次要说明、表格表头 |
| `text-muted` | `#727B88` | `text-muted` | 占位符、时间戳、禁用文本 |
| `overlay` | `rgba(6,8,10,.72)` | `bg-overlay` | 模态遮罩 |

**强调色（单色）**

| Token | 值 | 用途 |
|---|---|---|
| `accent-base` | `#2F9E8F` | 主按钮、选中态、焦点环 |
| `accent-strong` | `#3CB6A5` | hover |
| `accent-deep` | `#237E72` | active / 图标底色 |
| `accent-soft` | `rgba(47,158,143,.12)` | 选中行背景、标签底色 |

**语义色（低饱和，仅用于状态与金额方向）**

| 语义 | 值 | 说明 |
|---|---|---|
| `success` | `#4C9E68` | 成功、收入（+） |
| `warning` | `#C9902F` | 警告、待处理 |
| `danger` | `#C0554F` | 错误、支出（−）、破坏性操作 |
| `info` | `#4A7FB5` | 提示、系统消息 |
| `danger-soft` / `success-soft` | 各自 12% alpha | 状态底色 |

**用法比例**：中性 90% / 强调 8% / 语义 2%。任何界面出现 > 3 处强调色即视为越界。

### 2.2 字体与排版

| 角色 | 字体 | 字重 | 说明 |
|---|---|---|---|
| 中文正文/标题 | Noto Sans SC（自托管子集 woff2，400/500/600） | 400/500/600 | 仅包含常用 3500 字 + 标点；`unicode-range` 分片 |
| 拉丁/数字标题 | Inter（自托管子集，拉丁 + 数字） | 400/500/600 | 与中文混排 x-height 接近 |
| 金额/ID/坐标 | IBM Plex Mono（400/500） | `font-variant-numeric: tabular-nums` | 所有金额、账号、时间码、坐标 |

**字阶（1080p 基准，px）**

| Token | size / line-height | 字重 | 用途 |
|---|---|---|---|
| `text-caption` | 11 / 16 | 500 | 角标、时间戳、mono 签名 |
| `text-label` | 12 / 16 | 500 | 表单标签、表头（大写时 `letter-spacing: .06em`） |
| `text-body` | 14 / 20 | 400 | 默认正文 |
| `text-body-lg` | 16 / 24 | 400 | 面板正文、弹窗说明 |
| `text-title` | 20 / 28 | 600 | 面板标题、区块标题 |
| `text-subtitle` | 24 / 32 | 600 | 界面主标题 |
| `text-display` | 32 / 40 | 600 | 余额、核心数值 |
| `text-hero` | 40 / 48 | 600 | 角色创建大标题（仅 L3） |

规则：单行文本 ≤ 70 个中文字符；金额使用 `text-display` + mono；中英混排加 `0.01em` 字距；**不使用**全大写中文（仅拉丁标签可大写）。

### 2.3 间距与密度

- 基数 4px。阶梯：`2 / 4 / 6 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64`。
- 组件内边距：紧凑 `8/12`，标准 `12/16`，宽松 `16/24`。
- 区块间距：同组 16，跨组 24，跨区 32。
- 页面内边距：L2 面板 24；L3 全屏 40。
- **密度模式**：`comfortable`（默认，行高 56）与 `compact`（表格/流水，行高 44），通过 `data-density` 在容器上切换，不做全局切换。

### 2.4 圆角 / 描边 / 阴影

| Token | 值 | 用途 |
|---|---|---|
| `radius-xs` | 4 | 徽章、标签 |
| `radius-sm` | 6 | 输入框、小按钮 |
| `radius-md` | 8 | 按钮、卡片（默认） |
| `radius-lg` | 12 | 面板、弹窗 |
| `radius-full` | 9999 | 头像、状态点、pill |
| `border-hairline` | 1px | 全站默认分隔（首选） |
| `border-strong` | 1.5px | 面板外框、4K 下的视觉补偿 |
| `shadow-e1` | `0 1px 2px rgba(0,0,0,.40)` | 悬浮元素（下拉、tooltip） |
| `shadow-e2` | `0 12px 32px rgba(0,0,0,.45)` | 弹窗 |
| `shadow-inset` | `inset 0 0 0 1px rgba(255,255,255,.06)` | 卡片内高光（替代投影） |
| `ring-focus` | `0 0 0 2px #0B0D10, 0 0 0 4px #2F9E8F` | 唯一焦点样式 |

限制：`backdrop-filter: blur(8px) saturate(1.1)` **只允许**出现在 L2 面板底板与弹窗遮罩各一处；不允许对列表项、按钮使用。

### 2.5 动效

| Token | 时长 | 用途 |
|---|---|---|
| `dur-instant` | 90ms | hover / active 反馈、焦点环 |
| `dur-fast` | 150ms | 展开收起、Tab 切换、Toast 进出 |
| `dur-base` | 220ms | 面板打开 / 关闭 |
| `dur-slow` | 320ms | L3 全屏中枢切换、角色创建步骤切换 |
| `ease-standard` | `cubic-bezier(.2,.8,.2,1)` | 默认 |
| `ease-exit` | `cubic-bezier(.4,0,1,1)` | 退出 |
| `shift-sm` | 4px | 微位移（列表项出现） |
| `shift-md` | 12px | 面板入场（`translateY(12px)` + `opacity`） |
| `scale-enter` | 0.98 → 1 | 弹窗 |

硬性约束：
- 时长 **≤ 320ms**，否则视为过度设计；不使用弹簧物理（低端机 jank）。
- 只动画 `transform` 与 `opacity`；**禁止**动画 `height`/`width`/`top`/`filter`/`box-shadow`。
- 列表 stagger：最多前 6 项，间隔 20ms，其余直接出现。
- 常驻循环动画（呼吸灯/扫描线）**仅允许**在 L1 HUD 的单点状态指示上，且必须受 `prefers-reduced-motion` 与"UI 隐藏即暂停"约束。
- 全局 `prefers-reduced-motion: reduce` → 所有位移置零，保留 150ms 透明度过渡。

### 2.6 层级 / 模糊 / 不透明度

| Token | z-index | 层 |
|---|---|---|
| `z-hud` | 10 | L1 常驻 |
| `z-panel-backdrop` | 20 | 面板遮罩 |
| `z-panel` | 30 | L2 面板 |
| `z-modal` | 40 | 弹窗（含确认框） |
| `z-toast` | 50 | Toast |
| `z-tooltip` | 60 | Tooltip / 右键菜单 |
| `z-dev` | 90 | DEV 调试面板（仅 dev build） |

HUD 底板不透明度：`0.78`（Enhanced 提亮后调整）；面板底板 `0.96`；模态遮罩 `0.72`。

### 2.7 主题矩阵

| 主题 | 触发 | 变化 |
|---|---|---|
| `atlas-dark`（默认） | 常驻 | 如上 token |
| `atlas-contrast` | 设置项 / `prefers-contrast: more` | 文本对比拉满（`#F2F4F7`）、描边 `line-strong` 全用、禁用模糊 |
| `atlas-org-*` | 组织/设施上下文（警局、医院、银行网点） | **只覆写** 4 个槽位：`--org-stripe`、`--org-badge-bg`、`--org-badge-fg`、`--org-accent-soft`；不动主色 |

实现方式：`<html data-theme="atlas-dark" data-org="police">`，token 通过属性选择器覆写。禁止逐组件传色。

### 2.8 响应式与分辨率基准

| 场景 | 策略 |
|---|---|
| 设计稿基准 | 1920×1080 |
| HUD（L1） | `vw/vh` + `clamp()`；安全边距 `2.5vw / 3.5vh`；关键信息避开屏幕四角 8% |
| 面板（L2） | 固定设计尺寸 **1280×768**（紧凑类）/ **1440×900**（银行、地图）；外层 `transform: scale(min(vw/W, vh/H) × 0.92)` 居中，scale 限制在 `0.75–1.5` |
| 中枢（L3） | 全屏流式，内容 `max-width: 1600px` 居中 |
| 超宽 21:9 / 32:9 | HUD 三区分栏（左状态 / 中事件 / 右队伍）；L2 保持居中不拉伸 |
| 4K | 依赖 scale，不做位图；字体子集保证清晰 |
| 根字号 | `html { font-size: clamp(14px, 0.8333vw, 21.33px) }`（即 1080p 下 16px 基准，等比跟随） |
| 最小支持 | 1280×720 下 L2 面板可读（scale 下限 0.75） |

---

## 3. 组件库

### 3.1 分层

| 层 | 内容 | 说明 |
|---|---|---|
| **Foundation** | tokens、字体、图标集、`cn()` 工具、`data-state` 约定 | 无 UI |
| **Primitives** | Button、IconButton、Input、Textarea、Select、Checkbox、Switch、Slider、Radio、Tabs、Badge、Chip、Avatar、Divider、Tooltip、Popover | 无业务语义，纯受控 |
| **Patterns** | Modal、ConfirmDialog、Sheet、Toast、EmptyState、ErrorState、Skeleton、AsyncBoundary、Table、DataList、VirtualList、Pagination、KeyHint、SearchField、StatBlock、MoneyText、RelativeTime | 组合 primitives，含状态契约 |
| **Composites** | PhoneShell、PanelShell、HudFrame、NavRail、CommandPalette、CharacterCreator | 界面级骨架，只在对应界面复用 |

### 3.2 组件清单与状态规范

| 组件 | 变体 | 尺寸 | 必含状态 | 关键规范 |
|---|---|---|---|---|
| Button | primary / secondary / ghost / danger / link | sm32 / md38 / lg44 | default, hover, active, focus-visible, disabled, **loading** | loading 时宽度锁定（不变形）、文案替换为"处理中"、禁用重复提交；`danger` 仅用于不可逆操作 |
| IconButton | ghost / solid | 28 / 32 / 36 | 同上 | 必须有 `aria-label`；命中区 ≥ 32×32 |
| Input / Textarea | 默认 / 带前后缀 / 带单位 | 32 / 38 / 44 | default, focus, filled, error, disabled, **readonly**, **loading(校验中)** | 错误文案在下方 12px，`danger` 色 + 图标；字数上限与计数器；金额输入强制 mono + 千分位 |
| Select | 单选 / 多选 / 可搜索 | 同上 | 同上 + open | 下拉最大高 320，超长内部滚动；键盘 ↑↓ Enter Esc |
| Checkbox / Radio / Switch | — | 16 / 20 | default, checked, indeterminate, focus, disabled, error | 开关变更立即生效且带 90ms 过渡；破坏性开关需二次确认 |
| Slider | 单值 / 区间 | — | default, dragging, disabled | 拖动显示数值气泡；支持键盘 ±1 / ±10 |
| Tabs | underline / segmented | 32 / 36 | default, active, hover, focus, disabled, **带徽标** | 变更不改变页面滚动位置；Tab 间用方向键切换（roving tabindex） |
| Badge / Chip | 状态 / 计数 / 可删除 | sm / md | default, 语义色 4 种, 可交互 | 语义色只用 soft 底 + 实色文字；计数 > 99 显示 `99+` |
| Avatar | 图 / 首字母 / 组织徽 | 24 / 32 / 40 / 64 | default, fallback, loading | 加载失败降级为首字母，不显示破图 |
| Table | 标准 / 紧凑 / 可排序 / 可选行 | 44 / 56 行高 | 默认, hover, selected, sorted, **loading(骨架行)**, empty, error, 排序禁用 | 金额/数字列右对齐 mono；表头 sticky；空结果保留表头 + EmptyState 行 |
| DataList（列表） | 单行 / 双行 / 带头像+操作 | 56 / 64 | default, hover, selected, disabled, loading, empty | 整行可点击时右上角不叠放 IconButton（用行尾固定列） |
| VirtualList | 固定行高 / 动态 | — | 同上 | 阈值 > 30 行启用；首屏 12 行；滚动容器必须有 `overscroll-behavior: contain` |
| Pagination | 页码 / 游标 | 28 | default, disabled, loading | 每页 25/50；切换保留筛选条件 |
| Modal | sm / md / lg / full | — | open, closing, loading, error | 焦点陷阱、Esc 关闭、遮罩点击可关（破坏性确认除外）；打开后焦点落在主行动按钮 |
| ConfirmDialog | 危险 / 普通 | — | idle, **pending**, error | 主按钮文案为动词（"确认转账"），禁用"确定"；pending 期间禁止关闭 |
| Sheet（侧滑） | 左 / 右 | 360 / 420 | open, closing | 用于详情预览，不承载主流程 |
| Toast | success / error / warning / info | — | 进入, 显示, 退出 | 右下角（避开 HUD 与字幕区）、最多 3 条、默认 3.5s、error 6s、可手动关闭；**不做**全屏闪烁 |
| Tooltip / Popover | — | — | open | 延迟 300ms；只承载补充信息，不承载唯一操作 |
| EmptyState | 首次为空 / 筛选无结果 / 无权限 | — | — | 结构：图标(线性, 40px) + 标题 + 一句说明 + 主操作（可选）；文案区分"真的没有"与"没搜到" |
| ErrorState | 页面级 / 区块级 / 行内 | — | — | 必须含：发生了什么（人话）+ 一个可执行动作（重试/返回）+ 错误码（小字，供玩家报障） |
| Skeleton | 行 / 卡片 / 表格 / 详情 | — | — | 只做静态微光（`opacity` 循环 1.4s）或纯静态块；延迟 150ms 出现，避免闪烁 |
| AsyncBoundary | 页面 / 区块 | — | loading → success / empty / error → retry | 统一异步容器（见 3.3），禁止各页面自行拼装 |
| KeyHint | 键盘 / 鼠标 | sm | — | 胶囊描边 + mono 字母；手柄提示由客户端映射文案 |
| SearchField | 内联 / 独立 | 32 / 38 | default, focus, filled, loading | 300ms 防抖；命中词高亮；`Ctrl/⌘+K` 聚焦 |
| StatBlock | 单值 / 趋势 | — | default, loading | 大号 mono 数值 + 12px 标签 + 语义色差值 |
| MoneyText | 余额 / 变动 / 转账 | — | default, positive, negative, pending, masked | 千分位、两位小数、符号与颜色绑定；`pending` 用 60% 透明度 + 虚线底 |
| RelativeTime | 相对 / 绝对（hover） | — | — | < 60s 显示"刚刚"，> 7 天显示日期；时间戳统一服务器时间 |
| KeyHint / CommandPalette | — | — | — | ⌘K/Ctrl+K 唤起，列出全部可跳转界面（L3 必备） |
| PhoneShell | — | 固定 380×820 | 显示, 隐藏 | 手机界面壳层，含状态栏/导航条/App 网格 |
| PanelShell | — | 1280×768 / 1440×900 | open, closing, 内部路由 | 左侧 NavRail + 内容区 + 面包屑 |
| HudFrame | — | 视口相对 | visible, hidden, compact | 提供安全区与三区栅格 |

### 3.3 统一状态契约（最重要的一条规范）

所有异步视图（页面 / 区块 / 列表）必须收敛到同一状态机：

```
idle → loading → success | empty | error
                ↑ retry ┘（保留上次成功数据时降级为 stale，不闪白）
```

| 状态 | 呈现规则 |
|---|---|
| `loading`（首屏） | Skeleton 骨架，**不用**全屏 spinner；延迟 150ms 才出现 |
| `loading`（刷新） | 保留旧数据 + 顶部 2px 进度条 + 控件禁用 |
| `empty` | EmptyState（图标 + 标题 + 说明 + 可选主操作） |
| `error` | ErrorState（人话 + 重试 + 错误码），**不可**用 Toast 替代页面级错误 |
| `stale`（离屏/断连） | 数据置灰 + "数据可能已过期" 条 + 重试 |
| `pending-mutation`（提交中） | 按钮 loading + 表单只读 + 失败回滚并 toast |

实现约定（规划层面）：`useNuiQuery`（数据获取）+ `<AsyncBoundary>`（呈现），业务页面**不得**自行 `useState(isLoading)`。

### 3.4 交互与可访问性规则

| 项 | 规范 |
|---|---|
| 命中区 | 最小 32×32（触摸式导航 44×44） |
| 焦点 | 仅 `:focus-visible` 显示 `ring-focus`；Tab 顺序 = 视觉顺序；模态内焦点陷阱 |
| 键盘 | Esc 关闭/回退、Enter 提交、Space 切换、↑↓ 列表移动、←→ Tab 切换、Delete 删除（需确认） |
| 对比度 | 正文 ≥ 4.5:1，大字/图标 ≥ 3:1；禁用态文字不得低于 3:1 |
| 语义 | 图标按钮必须有 `aria-label`；错误用 `aria-invalid` + `aria-describedby`；Toast 用 `role="status"`，错误用 `role="alert"` |
| 输入法 | 中文输入框必须真实 `<input>`（CEF IME），且客户端在输入期间不拦截键位 |
| 破坏性操作 | ConfirmDialog + 主按钮动词化 + 危险色；转账类额外显示"收款人 + 金额"复核块 |
| 手柄 | CEF 不直接收手柄事件；由客户端映射为方向键/Tab/Enter 的等价键位，UI 侧只需保证键盘可达 |

### 3.5 组件治理

- **准入**：同一模式在 ≥ 3 个界面出现才进入 Patterns 层；提前封装视为负担。
- **依赖白名单**：`clsx` + `tailwind-merge` + `class-variance-authority` + `lucide-react` + `@radix-ui/react-{dialog,popover,select,tabs,tooltip,switch,slider}` + `@tanstack/react-virtual`。**不引入** MUI、styled-components、framer-motion（用 CSS transition 即可）、Tailwind UI 商业组件。
- **禁止**：业务组件内写死像素色值；一个组件同时承担"展示"和"数据获取"。
- **变更**：token 改动需同时更新 `docs/atlas-design-system.md` 与变更记录；组件 props 破坏性改动需版本号 +1 并全量回归 P0 界面。

---

## 4. 关键界面清单与交互模式

### 4.1 界面总表（MVP 优先级）

| # | 界面 | 层 | 打开方式 | 关闭方式 | 关键交互 | 优先级 |
|---|---|---|---|---|---|---|
| 1 | 角色创建 / 捏脸 | L3 | 首次进入、`/newchar` | 流程完成后不可 Esc | 分步向导、实时预览、随机、身份信息校验 | **P0** |
| 2 | HUD | L1 | 常驻 | `/hud` 切换、设置项 | 状态条、速度、语音、区域、任务追踪 | **P0** |
| 3 | 通知中心 / Toast | L1+L2 | 事件驱动、`/notify` | 自动消失、Esc、`N` | 分级（info/success/warn/error）、历史列表、已读 | **P0** |
| 4 | 背包 / 库存 | L2 | 交互点、`I`、快捷键 | Esc / 点击外部 | 拖拽移动、右键菜单、搜索筛选、分割堆叠、使用/丢弃 | **P0** |
| 5 | 银行 | L2 | 柜台交互点、ATM | Esc | 账户切换、转账、流水筛选、收款人校验 | **P0** |
| 6 | 手机 | L3（嵌入或独立） | `M` / 物品 | 返回栈 + Esc | App 网格、状态栏、通知角标、深链 | **P0**（MVP 可先做 3 个 App：消息/电话/银行） |
| 7 | 交互提示 / 目标选择 | L1 | 靠近实体 | 自动 | 按键提示、列表选择、距离渐隐 | **P0** |
| 8 | 商店 / 交易 | L2 | 交互点 | Esc | 分类 + 商品卡 + 购物车、数量步进、余额实时校验 | P1 |
| 9 | 任务 / 合约板 | L2 | 交互点、`J` | Esc | 任务列表、详情、接受/放弃（确认）、进度追踪 | P1 |
| 10 | 地图（全屏） | L3 | `M`/`Esc` 后 | Esc | 缩放平移、图钉、图例、路径点、筛选 | P1 |
| 11 | 房产管理 | L2 | 门口交互 | Esc | 房产列表、租/买确认、钥匙共享、储物入口 | P1 |
| 12 | 组织管理 | L2 | 组织据点、`/org` | Esc | 成员表（角色/在线态）、权限矩阵、资金、公告 | P1 |
| 13 | 设置 | L3 | 手机 / `F10` | 返回栈 | HUD 元素开关、密度、对比度、音量、键位提示 | P1 |
| 14 | 车辆 / 车库 | L2 | 车库交互 | Esc | 车辆卡列表、状态（油/损）、取车确认 | P2 |
| 15 | 制作 / 加工 | L2 | 工作台 | Esc | 配方列表、材料缺口、队列与进度 | P2 |
| 16 | 招聘 / 求职 | L2 | 市政厅 / 手机 | Esc | 职位卡、申请表单、审批态 | P2 |
| 17 | 举报 / 工单 | L2 | 手机 | Esc | 表单、附件、状态时间线 | P2 |
| 18 | 排行榜 / 赛季 | L3 | 手机 | 返回栈 | 榜单表格、虚拟滚动、我的排名吸底 | P2 |

### 4.2 通用交互模式（所有界面共用）

1. **打开**：客户端 `SendNUIMessage({ action: 'ui:open', data: {...} })` → 前端挂载骨架 → `SetNuiFocus(true,true)` → 完成动画再拉数据（避免数据到达导致布局跳动）。列表首帧用骨架占位。
2. **关闭**：Esc（栈式回退）→ 关闭动画（220ms）→ 卸载 → `SetNuiFocus(false,false)` + `SendNUIMessage({action:'ui:closed'})` 让客户端恢复键位。**关闭必须幂等**，重复调用不报错。
3. **焦点**：L2/L3 打开时客户端 `DisableControlAction` 全部输入类控制（0,1,2,24,25,257,263…），关闭时恢复；NUI 隐藏期间窗口 `visibilitychange` 暂停定时器。
4. **数据刷新策略**：打开时拉全量；页面停留时按需轮询（≥ 5s，且仅在可见时）；写操作返回后**局部更新 + 服务端为准**（乐观更新仅用于本地即时反馈，失败回滚并 toast）。
5. **破坏性操作**：ConfirmDialog，主按钮动词化，显示对象与金额；pending 期间禁止关闭。
6. **快捷键**：全局仅保留极少（`Esc`、`⌘K`、`I` 背包、`M` 手机/地图），其余在设置中可改；界面内快捷键用 `KeyHint` 展示，且**输入框聚焦时全部禁用**。
7. **多开互斥**：同一时间只允许一个 L3；L2 之间互斥（打开新的先关闭旧的），最多叠加一层弹窗 + 一层确认框。

### 4.3 各界面要点

**① 角色创建（P0）**
- 三步：身份（姓名/生日/性别/出身）→ 外观（预设 + 微调）→ 确认与命名。
- 右侧固定"实时预览信息卡"（姓名、生日、职业倾向）；底部步骤条 + 上一步/下一步；每步校验通过才可前进（禁止最后统一报错）。
- 文本输入受服务器校验（长度、敏感词），错误就地提示；不提供"跳过"。
- 完成后进入 L3→L1 的过场：先淡入 HUD，再播放入场提示。

**② HUD（P0）**
- 分区：左下（生命/护甲/体力/饥饿/口渴，环形或细条）、右下（载具速度/油量/损伤）、右上（时间/区域/天气）、右中（任务追踪，最多 3 条）、左上（服务器信息/延迟/在线数，可关）。
- 状态变化用 150ms 过渡，低血量才允许常驻脉冲；数值不显示百分比文字占位（图标 + 细条即可）。
- `safe-mode`：过场/拍照/电影模式自动隐藏（客户端事件驱动）。
- 性能：HUD 独立 root 节点，数据以 1s 节流推送，禁止每帧更新。

**③ 通知（P0）**
- 三级：Toast（即时，3.5s）/ 通知中心（历史，`N` 打开）/ 系统横幅（严重，静默不阻塞）。
- Toast 队列最多 3 条，右下堆叠，向右滑出；同类消息 1.5s 内合并计数（"获得 3 件物品"）。
- 通知中心：按日分组、未读小圆点、全部已读、点击深链到对应界面。

**④ 背包（P0）**
- 左：装备槽（头/身/背包/手持）+ 负重条；右：网格列表（默认 4 列卡片，可切紧凑列表）。
- 交互：单击选中（右侧详情抽屉 Sheet）、双击使用、右键菜单（使用/给予/丢弃/分割）、拖拽跨容器移动。
- 搜索 + 分类 Tab + 排序（名称/重量/数量）；空容器与"搜索无结果"用不同 EmptyState。
- 数量选择用步进器 + 滑杆，显示"可用 N"；丢弃必须确认。

**⑤ 银行（P0）**
- 壳层：左 NavRail（总览/账户/流水/发票/转账）+ 内容区；顶部显示当前角色与账户类型。
- 总览：4 个 StatBlock（总余额/现金/待处理发票/本周收支）+ 近 30 天收支图（仅 SVG 路径，不引图表库；若必须引则 ≤ 40KB）。
- 转账：三步（选收款人 → 金额与备注 → 复核确认），复核块显示收款人、账号后四位、金额、手续费；成功进入结果页（可复制凭据）。
- 流水：表格 + 日期范围 + 类型筛选 + 搜索；骨架行；分页 25；详情走 Sheet 查看，不整页跳转。
- ATM 变体：更窄（720×900），大按钮金额步进（100/500/1000/自定义），键盘数字输入。

**⑥ 手机（P0 → P1 扩展）**
- 壳层 380×820，含状态栏（时间/信号/电量）、App 网格（4 列）、底部导航；应用内统一 `NavBar`（返回 + 标题 + 右侧操作）。
- 应用切换保留各自滚动位置与草稿；全局返回栈；未读角标由统一 store 管理。
- 信息架构参考 npwd 的 app 目录与 os 层概念，但**不采用** MUI 主题与 Material 交互；自研 App 需注册到统一 registry（`id / 图标 / 名称 / 图标色 / 路由 / 权限`）。
- 若服务器已部署 npwd：优先"外挂 App"模式（通过其 SDK 注册），避免同时存在两套手机；该决策需技术团队拍板（见 6.4 风险 3）。

**⑦ 地图（P1）**
- 全屏底图 + 左上搜索 + 右侧图例筛选 + 底部图钉条；缩放 0.5–4，滚轮/双击/按钮；图钉聚合（同区域 > 8 个聚合）。
- 选中图钉 → 右侧详情卡（名称/距离/类型/设为目标）；设为目标后 HUD 显示指引。
- 性能：底图为单张 webp（≤ 800KB，2048 宽）或分块瓦片；仅可见图钉渲染。

**⑧ 商店（P1）**
- 左分类栏 + 中商品网格（图 + 名称 + 单价 + 库存）+ 右购物车与结算；余额实时校验，不足时结算按钮禁用并说明差额。
- 数量步进、移除、清空（确认）；结算成功 → 结果页 + 库存刷新。
- 商品图为 webp，缩略 256 宽，懒加载；列表 > 30 项虚拟化。

**⑨ 房产 / 组织（P1）**
- 房产：左右分栏（列表 + 详情/储物/住户），租买确认展示周期与押金；储物入口直接切到背包并预置容器上下文。
- 组织：成员表（角色徽章 + 在线态 + 最后在线）、权限矩阵（分组勾选，改动需保存确认）、资金（存取 + 流水）、公告（富文本禁止，纯文本 + 换行）。
- 权限不足的入口**隐藏而非禁用**；禁用的入口需给出原因 tooltip。

**⑩ 任务 / 合约（P1）**
- 列表 → 详情 → 接受/放弃；放弃为破坏性操作；接受后 HUD 立即出现追踪条。
- 进度态：未开始 / 进行中 / 可交付 / 已完成 / 失败；时间敏感任务显示倒计时（mono + 危险色 < 60s）。

---

## 5. NUI 通信、错误处理与性能规范

### 5.1 通信契约

**统一信封（规范，非实现）**

```
客户端 → NUI：  SendNUIMessage({ action: "<域>:<事件>", data: {...} })
NUI → 客户端：  POST https://<resource>/<域>-<事件>  body: {...}
回调返回（结果信封）：{ ok: true, data } | { ok: false, error: { code, message } }
```

| 规则 | 说明 |
|---|---|
| 命名 | `域:动词`，域固定为 `char / hud / notify / inv / bank / phone / shop / quest / map / org / estate / setting`；客户端与 NUI 完全一致 |
| 资源前缀 | 跨资源事件加资源名（`atlas-bank:open`），避免裸 `openUI` 撞名 |
| 类型 | 前后端共享 `web/src/types/nui.ts`，用可辨识联合表达 `ok/error`；禁止 `any` |
| 超时 | `fetchNui` 默认 5000ms（AbortController）；写操作 8000ms；超时归一为 `error.code = 'TIMEOUT'` |
| 重试 | 只对 `GET` 语义（查询）自动重试 1 次（退避 400ms）；写操作**不重试**，由用户手动重试 |
| 幂等 | 写操作带 `requestId`（客户端 UUID），服务端对重复 `requestId` 返回首次结果，防止双击重复转账 |
| Mock | 开发期 `isEnvBrowser()` 时返回 `mock.ts` 数据（参考 npwd-weather 的 [mock.ts](file:///workspace/npwd-weather-70sz15s4/web/src/mock.ts) 与 npwd 的 `fetchNui(..., mockResp)`），保证无需进游戏即可开发 |
| 校验 | 服务端**重新校验**全部参数（金额、数量、目标、权限）；NUI 侧校验只为体验，不作为安全边界 |
| 限流 | 复用模板已有的服务端限流思路（[server.js](file:///workspace/fivem-react-template-3udpov04/server/server.js)），按"玩家 + 动作"节流；NUI 侧按钮 loading 防抖 |

**客户端入口状态机（必须实现）**：`uiReady` 上报 → 客户端缓存待发消息 → ready 后 flush。避免"UI 还没加载完就 open"导致白屏（模板 [client.js](file:///workspace/fivem-react-template-3udpov04/client/client.js) 已有 `nuiReady` 雏形，需扩展为消息队列）。

### 5.2 错误分层与文案

| 层 | 例子 | 呈现 | 文案范式 |
|---|---|---|---|
| 传输/超时 | 请求超时、NUI 断连 | 区块 ErrorState + 重试 | "无法连接到服务器，请重试。"（+ 错误码） |
| 业务拒绝 | 余额不足、权限不足、目标已失效 | 行内提示 / Toast（error） | "余额不足，还差 $1,240。"（给可行动信息） |
| 校验失败 | 金额格式、字数超限 | 字段下方红字 + 图标 | "金额必须为 10 的倍数。" |
| 预期外 | 服务端异常 | 页面 ErrorState + 错误码 | "操作未完成，请稍后再试。错误码 E-1042" |
| 离线/降级 | 数据过期 | stale 条 | "数据可能不是最新，正在重新获取…" |

硬性要求：
- 文案**不暴露堆栈、SQL、事件名**；中文、单句、给出下一步动作。
- 错误码格式 `E-<域2位>-<4位数字>`，玩家可截图报障，服务端日志同码。
- 页面级错误**禁止**降级为 Toast（会被忽略）；反之局部失败不应中断整页。
- 全局错误边界（ErrorBoundary）兜底：捕获渲染异常 → 显示 ErrorState + "重新加载界面"（重新挂载而不是刷新页面）。

### 5.3 焦点与输入

- 打开 L2/L3：`SetNuiFocus(true, true)`；关闭：`SetNuiFocus(false, false)`，两者必须在 `finally` 中成对出现。
- 关闭时客户端 `SetPlayerControl`/`DisableControlAction` 反注册，恢复游戏输入；**禁止**在 NUI 打开时残留按键屏蔽（玩家会"卡住不能动"）。
- 中文输入：`<input>` 聚焦时客户端不应屏蔽键盘；输入框失焦后再拦截。
- Esc 统一由前端发起 `ui:close`，客户端再兜底处理（防止 CEF 卡死无法退回游戏）。
- 打开界面时**不要**显示鼠标光标在游戏里（NUI 内自绘光标），关闭时恢复。

### 5.4 性能预算

| 项 | 预算 | 说明 |
|---|---|---|
| 首屏 JS（gzip，核心 shell + HUD） | ≤ 250 KB | 模板默认 `manualChunks: undefined`（单文件）会随界面增多失控 → 改为按界面 `dynamic import`，entry 保持固定文件名，`fxmanifest` 的 `web/build/**/*` 已覆盖 |
| 首屏 CSS（gzip） | ≤ 60 KB | Tailwind 已按 `content` 裁剪 |
| 单个界面 chunk（gzip） | ≤ 120 KB | 超限则拆分或替换依赖 |
| 字体总量 | ≤ 900 KB（中文 3 字重子集 + 拉丁 + mono） | 首屏只加载 400/500；`font-display: swap`；子集化到常用字 |
| 图标 | 单图标 ≤ 1 KB | `lucide-react` 按需具名导入，禁止整包；禁止 icon font |
| 图片 | ≤ 60 KB/张（缩略），全屏底图 ≤ 800 KB | webp/avif；显式宽高防 CLS；非可见不加载 |
| 面板打开到可交互 | ≤ 250 ms（本地缓存）/ ≤ 600 ms（含服务端） | 骨架先出、数据后填 |
| 动画 | 稳定 60fps，掉帧则降级为纯透明度 | 仅 `transform/opacity` |
| 长列表 | 首屏 ≤ 16 ms 渲染 | 虚拟化，行高固定 |
| 常驻内存 | 单个界面数据 ≤ 2000 条，超出分页 | 离开界面释放 store 中的列表数据 |

`fxmanifest.lua` 与构建相关的现状（已核对）：`ui_page 'web/build/index.html'`、`files` 包含 `web/build/**/*`、Vite `base: './'`、`outDir: 'build'`、关闭 code splitting。**规划变更点**：允许按界面分包（保留固定 entry 文件名 + 相对 base），需在 Phase 0 验证 CEF 加载本地分块无 404。

### 5.5 长列表与大数据

- 虚拟化阈值 30 行；固定行高（44/56）优先，动态高度仅用于详情流。
- 分页优先于无限滚动（RP 场景数据量可预期，分页更省内存、更易复核）；流水/日志用游标分页避免 offset 漂移。
- 搜索 300ms 防抖 + 服务端过滤（不在前端全量过滤 5000 条）。
- 表格排序在前端仅对当前页生效，跨页排序交服务端。
- 列表项 `key` 用业务 ID，禁用 index。

### 5.6 CEF 专项

- **禁用**：大范围 `backdrop-filter`、`filter: blur()` 动画、`box-shadow` 于列表项、CSS `background-attachment: fixed`、无限 `requestAnimationFrame` 循环、`will-change` 滥用。
- **启用**：`contain: layout paint` 于列表容器；`content-visibility: auto` 于长页面区块。
- UI 隐藏时：停止轮询/计时器/动画，`visibility: hidden` + `pointer-events: none`（不要卸载，避免重挂载抖动）。
- 滚动条：全局隐藏但保留滚轮（模板 `index.html` 已如此），列表需自绘极细滚动指示（2px）。
- 不使用 `position: fixed` 于大量元素（CEF 合成层提升）；面板内部滚动容器单独成层。
- 音效：NUI 播放提示音需用户手势解锁（CEF 自动播放策略），首帧静默。

### 5.7 分辨率与缩放落地

- 基准 1920×1080；`html` 根字号随视口 `clamp`，全局使用 `rem`。
- L2 面板：固定设计尺寸 + 外层 `scale`（① 计算 `s = min(vw/W, vh/H) * 0.92`；② `s` 限制 `[0.75, 1.5]`；③ 容器居中 `transform-origin: center`）。
- 慎用非整数 scale 导致文字发虚：优先 `整数比附近`（0.75/1/1.25/1.5），在 1440p 与 4K 上分别验证。
- HUD：`clamp()` 控制字号与间距，禁止 px 写死；超宽屏用三区栅格而非拉伸。
- 每次 UI 变更需在 **1280×720 / 1920×1080 / 2560×1080(21:9) / 3840×2160** 四档截图回归。

### 5.8 可观测性（DEV only）

- DEV 构建保留模板的 [DevTools.jsx](file:///workspace/fivem-react-template-3udpov04/web/src/components/DevTools.jsx)（发送/模拟/监听三 Tab），扩展为：事件流日志、mock 数据切换、token 预览页（色板/字阶/组件画廊）。
- 生产构建移除全部 `console.*` 与调试面板（`import.meta.env.DEV` 条件编译）。
- 每个 `fetchNui` 在 DEV 下记录 `事件 / 请求 / 响应 / 耗时`，便于定位"点了没反应"。

---

## 6. 实施路线与依赖

### 6.1 阶段与出口标准（不含时间估算）

| 阶段 | 内容 | 出口标准 |
|---|---|---|
| **P0-1 基建** | 模板 JS→TS 迁移（`web/src/**` 全部 `.tsx`、`client/server` 转 TS 由技术侧配合）；接入 tokens.css + tailwind preset；字体子集自托管；`fetchNui` / `useNuiEvent` / `useNuiQuery` / `AsyncBoundary` / `ErrorBoundary`；mock 体系；DEV 画廊页 | 浏览器内可跑通全部 mock 界面；构建产物 ≤ 预算；四档分辨率骨架不错位 |
| **P0-2 视觉基座** | 10 个 primitives + Modal/Toast/Empty/Error/Skeleton/Table/VirtualList；主题（dark/contrast/org 槽位） | 画廊页状态全覆盖（含键盘可达与对比度自检） |
| **P0-3 MVP 界面** | 角色创建、HUD、通知中心、背包、银行（含 ATM）、手机壳 + 3 个 App、交互提示 | 与玩法/技术联调通过；无焦点泄漏；关键路径可达 |
| **P1 扩展** | 商店、任务、地图、房产、组织、设置、车辆 | 组件无新增（仅复用），新增界面不得新增 token |
| **P2 长尾** | 制作、招聘、工单、排行榜等 | 按 P1 模板批量产出，单界面开发成本收敛 |
| **P4 治理** | 组件冻结、变更流程、视觉回归基线、设计文档版本化 | 新人可在 1 天内按文档做出合规界面 |

> 顺序上的硬依赖：**角色创建与 HUD 必须先于其他界面**（它们是玩家对"体系"的第一印象，且 HUD 决定 token 的可读性上限）。

### 6.2 依赖矩阵

| 团队 | 需要他们提供 | 我们交付给他们 | 阻塞点 |
|---|---|---|---|
| **玩法/系统** | 角色创建字段与校验规则、账户/交易语义、物品与容器模型、任务状态机、组织权限定义 | 界面字段与交互稿、状态枚举契约、事件名清单 | 字段未定 → 角色创建与背包无法开工 |
| **技术/服务端** | `RegisterNUICallback` 清单、权限校验、`SetNuiFocus` 生命周期、DB 表结构与查询（ox_core/oxmysql 链路）、限流策略 | NUI 事件契约、错误码表、幂等 `requestId` 规范 | 契约不定 → 只能做纯静态稿 |
| **客户端** | 交互点（ox_target）、按键映射、控制屏蔽清单、手柄映射 | HUD 数据推送频率（1s）、`ui:open/close` 事件 | 控制屏蔽不完整 → 玩家"卡输入" |
| **美术/品牌** | 服务器 Logo、组织徽章、必要插画（≤ 8 张，线性风格） | 图标规格（1.5px 描边、24 网格）、色板、图片导出规范（webp/尺寸） | 无阻塞（可先用占位） |
| **本地化** | 中文文案表、术语表（"存款/余额/流水"统一用词） | i18n key 命名规范、中文长度溢出规则（按钮 ≤ 8 字） | 文案缺失 → 用占位文案并行 |
| **QA** | 四档分辨率 + 21:9 测机、CEF 版本、弱网模拟、双人并发（转账） | 验收清单、错误码对照表 | — |

**跨团队必须共同守住的 3 条**：事件命名一致、结果信封结构一致、错误码表一致。

### 6.3 存量代码：借鉴与不采用

| 来源 | 借鉴 | 不采用 |
|---|---|---|
| **fivem-react-template** | 目录结构、`ui_page`/`files` 配置、Zustand store、`NuiProvider` 的 `sendMessage` 雏形、DEV DevTools、服务端限流 | JSX/JS、无状态的裸 JSON 回调、单文件打包（扩展后需分包） |
| **npwd** | App registry / OS 层的信息架构（`apps/*`、`os/*`）、`useNuiEvent(app, action, handler)` 的隔离思路、`fetchNui` 带 mock、i18n、长列表实践（[phone vite.config.ts](file:///workspace/npwd-vu1nwhwv/apps/phone/vite.config.ts)） | MUI 主题体系、per-app 独立配色、Module Federation（增加 CEF 加载风险）、Recoil/MUI 双状态层 |
| **pefcl** | `ServerPromiseResp<T>` 结果信封、`fetchNui` 抛错 + `useFetchNui` 的 loading/error 收敛（[useFetchNui.ts](file:///workspace/pefcl-yozgoidu/web/src/hooks/useFetchNui.ts)）、`useExitListener` 的 Esc 退出范式、手机内嵌容器思路（[Mobile.tsx](file:///workspace/pefcl-yozgoidu/web/src/views/Mobile/Mobile.tsx)） | MUI + styled-components 主题（[theme.ts](file:///workspace/pefcl-yozgoidu/web/src/utils/theme.ts)）、本地 `theme.ts` 硬编码色板 |
| **ox_banking** | HSL 变量式 token 组织（[index.css](file:///workspace/ox_banking-s2l54a50/src/web/src/index.css)）、固定 1280×768 壳层 + `data-state` 进出场动画（[Bank.tsx](file:///workspace/ox_banking-s2l54a50/src/web/src/layouts/bank/Bank.tsx)）、模态容器（portal 到面板内，[Modal.tsx](file:///workspace/ox_banking-s2l54a50/src/web/src/components/Modal.tsx)）、Jotai 原子化状态、表格骨架（`LogsTableSkeleton`） | 外链 Google Fonts / Typekit、Radix+shadcn 全量引入（我们只取白名单）、`react-day-picker`/`recharts` 等重依赖 |
| **npwd-weather** | 轮询 + 卸载清理的 hook 写法（[useWeather.ts](file:///workspace/npwd-weather-70sz15s4/web/src/hooks/useWeather.ts)）、`{ok,data|error}` 结果联合、轻量可视化（纯 CSS/SVG，[WeatherWidget.tsx](file:///workspace/npwd-weather-70sz15s4/web/src/widgets/WeatherWidget.tsx)） | 独立 build 脚本链路（我们用模板现有 Vite） |

### 6.4 风险与对策

| # | 风险 | 影响 | 对策 |
|---|---|---|---|
| 1 | 模板是 JSX/JS，团队规范要求 TS | 类型缺失，契约漂移 | P0-1 先迁移 NUI 层（`web/src`），客户端/服务端 TS 由技术侧同期改造；迁移期间冻结新增 JSX |
| 2 | 面板与 HUD 分辨率策略混用导致 4K 发虚/超宽拉伸 | 视觉崩坏 | 严格分层策略（5.7）+ 四档截图回归纳入 PR 检查 |
| 3 | 服务器已有 npwd，自研手机造成双手机 | 玩家困惑、维护翻倍 | 立项即决策：外挂 App（走 npwd SDK）或替换；决策未定前只做"手机壳 + 独立银行/消息"，不复制 npwd App |
| 4 | 焦点未成对释放 | 玩家卡输入、投诉 | 统一 `closeSurface()` + 客户端 `onResourceStop` 兜底 `SetNuiFocus(false,false)` |
| 5 | 组件过度设计 / 依赖膨胀 | 首包超预算、CEF 卡顿 | 3 次复用准入 + 依赖白名单 + 预算门禁（5.4） |
| 6 | 字体版权与体积 | 无法分发/首屏慢 | 只用 SIL OFL 字体（Noto Sans SC / Inter / IBM Plex Mono），自托管子集并随资源打包 |
| 7 | 弱网/断线时界面变砖 | 体验差 | 全部异步走 AsyncBoundary，查询可重试、写操作给明确结果 |
| 8 | 组织色被滥用导致体系崩坏 | 一致性丢失 | 组织色只允许 4 个槽位（2.7），代码评审拒绝裸色值 |

### 6.5 设计评审清单（每个界面交付前自查）

- [ ] 只用 token，无裸色值/裸像素
- [ ] 四态齐全（loading / empty / error / disabled）
- [ ] 键盘全流程可达，焦点环可见，Esc 行为符合栈
- [ ] 正文对比 ≥ 4.5:1，非纯白文字
- [ ] 数字等宽右对齐，金额千分位与符号色
- [ ] 破坏性操作有确认且主按钮动词化
- [ ] 列表 > 30 行已虚拟化，搜索已防抖
- [ ] 关闭后无残留定时器/焦点/按键屏蔽
- [ ] 四档分辨率截图通过
- [ ] 错误文案含"发生了什么 + 怎么办 + 错误码"

---

## 附录 A：目录结构建议（规划）

```
web/src/
  styles/        tokens.css · fonts.css · base.css
  types/         nui.ts（事件与结果信封）· domain.ts
  lib/           fetchNui.ts · nuiEvent.ts · format.ts（金额/时间）· cn.ts
  providers/     NuiProvider · ThemeProvider · ToastProvider
  stores/        ui.ts（可见性/栈）· notify.ts · session.ts
  components/    primitives/ · patterns/ · composites/
  surfaces/      character · hud · notify · inventory · bank · phone · shop · quest · map · org · estate
  mocks/         handlers.ts · fixtures/
  dev/           gallery（token 与组件画廊）· DevTools
```

## 附录 B：文案与命名约定

- 按钮：动词开头，≤ 6 字（"确认转账"、"售出 1 件"）；禁用不用"不可用"，用原因（"余额不足"）。
- 金额：`$1,240.00`，收支用 `+ / −`；不显示货币符号混排错误。
- 时间：相对时间为主（"3 分钟前"），hover 显示绝对时间；倒计时用 `mm:ss`。
- 空状态：`真的为空` = "还没有任何流水"；`无结果` = "没有匹配的记录，试试清除筛选"。
- 事件名：`域:动词`（`bank:transfer`），回调名与之一致（`bank-transfer`）。
- 错误码：`E-<域>-<4位>`，如 `E-BK-1042`。
