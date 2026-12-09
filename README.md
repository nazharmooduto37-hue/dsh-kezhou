# 刻舟求剑 · Kezhou Qiujian

> 划词即问。答案只在浮层里，**不进对话上下文**。

在 DeepSeek Harness 的对话里，读到不懂的术语、觉得可疑的结论，划一下就问——不用打断正在跑的任务，也不用把疑问塞进上下文。

![划词后出现「解析 / 提问」](docs/preview.svg)

## 它做什么

选中对话里的一行或多行文字，选区旁浮出两个选项：

- **解析** —— 直接给出四段：你可能卡在哪、术语与隐含前提、这段在上下文里的作用、一句话记住。
- **提问** —— 弹出输入框，写下自己的疑问（「这里为什么先判空？」「这个 8 是什么？」），回车即答。

答案在一个悬浮卡片里呈现，可选中复制；点「还有疑问？继续问」可切换成提问模式继续追问。

## 桌面端（DSH Desktop）

同一份包 Web 与 Desktop 通用：DSH Desktop 的界面就是同一套 Web 前端，客户端制品按 `platform: web` 注册后同样加载。桌面端另外解锁几件事：

| 能力 | 触发 | 说明 |
|---|---|---|
| 快捷键解析 | `Ctrl/⌘ + Shift + K` | 有选区解析选区；没有选区时读剪贴板（适合从编辑器/网页复制一段再问） |
| 纯键盘操作 | `←` `→` 切换、`Enter` 确认、`Esc` 关 | 手不用离开键盘 |
| 钉住 | 卡片头「钉住」 | 钉住后点别处不关闭，滚动/改代码时答案留在屏幕上；桌面端默认即钉住 |
| 复制答案 | 卡片头「复制」 | 一键进剪贴板（`navigator.clipboard`，失败回退 `execCommand`） |
| 更宽卡片 | 自动 | 520px 宽、正文 13.5px，长答案更好读 |

桌面端装到 `desktop` profile：

```bash
dsh plugin --profile desktop add link:/path/to/kezhou
# 或装 npm 包
dsh plugin --profile desktop add @local/kezhou
```

## 为什么它不占上下文

插件分两半：

- 浏览器半边（`client.js`）只监听选区、画浮层、把选中文本发给 Host。
- Host 半边（`index.js`）注册一条同源路由 `POST /kezhou/ask`，用 `ctx.llm.stream()` 做一次**一次性生成**，把文本回给浮层。

全程**不追加会话事件、不注册系统提示段、不向任何 agent 注入消息**。所以无论划词追问多少次，下一次模型请求的历史里都不会出现这些问答——上下文长度和任务计划都不受影响。

## 安装

这是一个 DSH bundle（`dsh.bundle.patch` + `dsh.client`），两种装法任选：

**A. 插件页安装（推荐）**

把本目录放到任意位置，然后在 DSH 的 **插件（Plugins）→ 添加插件 → 本地目录** 里选中它，或让 agent 执行：

```
plugin_manager install_bundle target=<本目录绝对路径>
```

**B. 手动放进 profile**

```bash
# 在 profile 目录（如 ~/.dsh/profiles/web）
pnpm add link:<本目录绝对路径>
```

然后在 `package.json` 的 `dsh.profile.bundles` 里加上 `@local/kezhou`。

装完 **刷新页面（F5）**，客户端插件在页面加载时装配。

**C. 从 Release 安装**

[Releases](https://github.com/nazharmooduto37-hue/dsh-kezhou/releases) 里有打包好的 `dsh-kezhou-1.0.0.tgz`（npm 包格式）：

```bash
pnpm add file:./dsh-kezhou-1.0.0.tgz        # 已下载到本地
# 或者直接走 GitHub
pnpm add github:nazharmooduto37-hue/dsh-kezhou
```

## 配置

`cordis.patch.yml` 中可改：

| 字段 | 默认 | 说明 |
|---|---|---|
| `provider` / `model` | 空 | 留空走 profile 当前默认路由（最便宜一档）；都填则强制指定 |
| `maxTokens` | 700 | 输出上限，越小越省 |
| `timeoutMs` | 45000 | 单次调用超时 |
| `maxSelectionChars` | 4000 | 选中文本截断长度 |
| `temperature` | 0.3 | 采样温度 |

## 成本

默认不配路由，直接用 profile 的默认模型；短问短答，输出上限 700 token，模型支持时自动关掉推理。相同「选中文本 + 同一问题」在同一次页面会话内命中前端缓存，不重复计费。实测一次解析约 1.5 秒。

## 交互细节

- 选中即出现；点别处、按 `Esc`、重新划词都会收起。
- 聊天滚动时浮层跟着选区走，选区滚出屏幕则自动收起。
- 与内置的「引用文本」气泡并存：引用是把原文写进输入框，刻舟求剑只就地答疑。

## 已知边界

- 浮层用固定定位按视口坐标摆放，依赖浏览器的选区 API；移动端触摸选区未专门适配。
- 回答长度控制在 200~220 字，够解释一句话，不是长文档阅读器。
- 路由需要 profile 里已登录可用的模型 provider。

## 目录

```
kezhou/
├── index.js            # Host：/kezhou/ask 一次性生成，不写会话
├── client.js           # 浏览器：选区监听 + 浮层
├── cordis.patch.yml    # 插入行与默认配置
├── locale/{zh,en}.json # 界面文案与插件页元信息
├── docs/DETAIL.md      # 插件详情页正文
├── docs/preview.svg    # 示意图
└── icon.svg            # 插件图标
```

## License

MIT
