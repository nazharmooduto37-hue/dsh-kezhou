# 更新记录

## 1.1.0 — 桌面端

同一份包覆盖 Web 与 DSH Desktop；桌面端（Electron 壳）额外能力：

- `Ctrl/⌘ + Shift + K` 直接解析：优先用选区，没有选区时读剪贴板；两者都空给一句提示
- 菜单纯键盘操作：`←` `→` 切换、`Enter` 确认、`Esc` 关闭
- 卡片「钉住」：钉住后点击外部不关闭，选区滚出屏幕也不收起（桌面端默认即钉住）
- 卡片「复制」：`navigator.clipboard` 优先，失败回退 `execCommand('copy')`
- 桌面端卡片加宽到 520px、正文 13.5px，并在底部提示快捷键
- `desktop` profile 支持：`dsh plugin --profile desktop add link:<目录>`

修复与加固：

- 面板是否钉住改为 React 状态上抛，不再读 DOM 属性
- 关闭浮层的判定统一走 `pinnedRef`，避免选区变化时误关钉住的卡片

## 1.0.0

- 划词浮出「解析 / 提问」，Host 侧一次性生成，答案不进对话上下文
- 默认走 profile 默认模型、700 token 上限、支持时关推理、前端同问同答缓存
