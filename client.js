/**
 * 刻舟求剑 — browser half.
 *
 * 划词 → 选区旁浮出「解析 / 提问」→ 悬浮窗给出答案。答案只在浮层里，
 * 不进对话上下文（Host 侧不写任何会话事件）。
 *
 * 挂在 `shell.overlay`（根级 list 座位，整帧常驻），面板 portal 到 body 做
 * fixed 定位；不写别人的 DOM，也不复用内置「引用文本」气泡的插槽。
 */

window.__ModuleLoader__.load({
  id: '@local/kezhou',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    let ReactDOM = null
    try {
      ReactDOM = require('react-dom')
    } catch {
      ReactDOM = null
    }
    const toBody = node => (ReactDOM !== null ? ReactDOM.createPortal(node, document.body) : node)

    const NS = 'kezhou'
    const zh = {
      explain: '解析',
      ask: '提问',
      placeholder: '想问什么？例如：这里为什么先判空？',
      send: '发送',
      thinking: '正在解析…',
      failed: '解析失败',
      retry: '重试',
      followup: '还有疑问？继续问',
      note: '不进对话上下文',
      more: '再问一句',
    }
    const en = {
      explain: 'Explain',
      ask: 'Ask',
      placeholder: 'What is unclear? e.g. why the null check comes first',
      send: 'Send',
      thinking: 'Explaining…',
      failed: 'Explain failed',
      retry: 'Retry',
      followup: 'Still unclear? Ask',
      note: 'not added to context',
      more: 'Ask again',
    }

    const CSS = `
.kz-root{position:fixed;z-index:2147483000;font-family:var(--dsw-font-family,system-ui,-apple-system,"Segoe UI",sans-serif)}
.kz-menu{display:inline-flex;gap:2px;padding:3px;border-radius:999px;background:var(--dsw-alias-button-floating-fill,#2a2a2c);border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.14));box-shadow:var(--dsw-elevation-panel,0 8px 24px rgba(0,0,0,.32))}
.kz-btn{border:0;background:transparent;color:var(--dsw-alias-label-primary,#e8e8e8);font-size:12.5px;line-height:1.4;padding:4px 11px;border-radius:999px;cursor:pointer;white-space:nowrap}
.kz-btn:hover{background:var(--dsw-alias-button-floating-hover,rgba(255,255,255,.1))}
.kz-btn-primary{color:var(--dsw-alias-state-business-primary,#4d7cff)}
.kz-card{width:392px;max-width:calc(100vw - 16px);display:flex;flex-direction:column;max-height:min(48vh,440px);border-radius:12px;background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base,#1d1d1f));border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.12));box-shadow:0 14px 40px rgba(0,0,0,.42);overflow:hidden}
.kz-head{display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.1));font-size:11px;color:var(--dsw-alias-label-tertiary,#8b8b8b)}
.kz-title{flex:none;font-weight:600;color:var(--dsw-alias-label-secondary,#a8a8a8)}
.kz-snip{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kz-x{flex:none;border:0;background:transparent;color:inherit;font-size:14px;line-height:1;padding:2px 5px;border-radius:6px;cursor:pointer}
.kz-x:hover{background:rgba(255,255,255,.1);color:var(--dsw-alias-label-primary,#e8e8e8)}
.kz-body{padding:10px 12px;overflow:auto;color:var(--dsw-alias-label-primary,#e8e8e8);font-size:13px;line-height:1.7;white-space:pre-wrap;word-break:break-word;user-select:text}
.kz-dim{color:var(--dsw-alias-label-tertiary,#8b8b8b)}
.kz-err{color:var(--dsw-alias-state-error-primary,#ff6b6b)}
.kz-foot{display:flex;gap:6px;align-items:flex-end;padding:8px 10px;border-top:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.1))}
.kz-input{flex:1 1 auto;min-height:30px;max-height:88px;resize:none;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.14));background:transparent;color:var(--dsw-alias-label-primary,#e8e8e8);font-family:inherit;font-size:12.5px;line-height:1.5;padding:6px 8px;outline:none}
.kz-input:focus{border-color:var(--dsw-alias-state-business-primary,#4d7cff)}
.kz-send{border:0;border-radius:8px;padding:7px 13px;background:var(--dsw-alias-state-business-primary,#4d7cff);color:#fff;font-size:12.5px;cursor:pointer;white-space:nowrap}
.kz-send:disabled{opacity:.45;cursor:default}
.kz-link{border:0;background:transparent;color:var(--dsw-alias-state-business-primary,#4d7cff);font-size:12px;padding:0;margin-top:8px;cursor:pointer}
`

    /** 同文本 + 同问题的答案在页面内复用，避免重复计费。 */
    const CACHE = new Map()

    /**
     * 浮层同时挂在两个座位上（根级 overlay 与输入框 dock），谁先挂上谁负责监听，
     * 另一个只渲染 null，避免两份监听 / 两个面板。
     */
    let claimedBy = null

    const request = payload => {
      const key = `${payload.text}\u0000${payload.question ?? ''}`
      const cached = CACHE.get(key)
      if (cached !== undefined) return cached
      const promise = fetch('/kezhou/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then(async response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      }).catch(error => {
        CACHE.delete(key)
        throw error
      })
      CACHE.set(key, promise)
      return promise
    }

    const lastRectOf = range => {
      if (range === null || range === undefined) return null
      let rects = []
      try {
        rects = [...range.getClientRects()]
      } catch {
        rects = []
      }
      const rect = rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect()
      if (!rect || (rect.width === 0 && rect.height === 0)) return null
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
    }

    const placeAt = (rect, width, height) => {
      const gap = 8
      const vw = window.innerWidth
      const vh = window.innerHeight
      const usable = Math.min(width, vw - 16)
      const left = Math.max(8, Math.min(rect.left, vw - 8 - usable))
      const above = rect.top > vh * 0.55
      if (above) return { left, bottom: Math.max(8, vh - rect.top + gap) }
      return { left, top: Math.max(8, Math.min(rect.bottom + gap, vh - 8 - Math.min(height, vh - 16))) }
    }

    const tr = (t, key) => {
      try {
        const value = typeof t === 'function' ? t(key) : undefined
        if (typeof value === 'string' && value !== '' && value !== key) return value
      } catch {
        // 语言表未就绪时用中文兜底。
      }
      return zh[key] ?? key
    }

    function Card({ text, rect, initialMode, onClose, t }) {
      const [mode, setMode] = React.useState(initialMode)
      const [question, setQuestion] = React.useState('')
      const [status, setStatus] = React.useState(initialMode === 'explain' ? 'loading' : 'idle')
      const [answer, setAnswer] = React.useState('')
      const [error, setError] = React.useState('')
      const inputRef = React.useRef(null)
      const bodyRef = React.useRef(null)

      const run = React.useCallback(async (nextMode, nextQuestion) => {
        setStatus('loading')
        setError('')
        try {
          const data = await request({
            text,
            question: nextMode === 'ask' ? nextQuestion : '',
          })
          if (data === null || typeof data !== 'object' || data.ok !== true) {
            throw new Error(data?.message === undefined ? '请求失败' : String(data.message))
          }
          setAnswer(String(data.text ?? ''))
          setStatus('ready')
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
          setStatus('error')
        }
      }, [text])

      React.useEffect(() => {
        if (initialMode === 'explain') void run('explain', '')
      }, [])

      React.useEffect(() => {
        if (mode === 'ask') inputRef.current?.focus()
      }, [mode])

      React.useEffect(() => {
        const element = bodyRef.current
        if (element !== null) element.scrollTop = element.scrollHeight
      }, [answer, status, error])

      const busy = status === 'loading'
      const send = () => {
        const trimmed = question.trim()
        if (trimmed === '' || busy) return
        void run('ask', trimmed)
      }

      const body = []
      if (status === 'loading') body.push(h('div', { key: 'load', className: 'kz-dim' }, tr(t, 'thinking')))
      if (status === 'error') {
        body.push(h('div', { key: 'err', className: 'kz-err' }, `${tr(t, 'failed')}：${error}`))
        body.push(h('button', {
          key: 'retry',
          type: 'button',
          className: 'kz-link',
          onClick: () => { void run(mode, question.trim()) },
        }, tr(t, 'retry')))
      }
      if (status === 'ready') {
        body.push(h('div', { key: 'ans' }, answer))
        if (mode === 'explain') {
          body.push(h('button', {
            key: 'more',
            type: 'button',
            className: 'kz-link',
            onClick: () => { setMode('ask'); setQuestion('') },
          }, tr(t, 'followup')))
        }
      }

      return h('div', { className: 'kz-root', style: placeAt(rect, 392, 420), 'data-kezhou': '' }, h('div', { className: 'kz-card' }, [
        h('div', { key: 'head', className: 'kz-head' }, [
          h('span', { key: 'title', className: 'kz-title' }, mode === 'ask' ? tr(t, 'ask') : tr(t, 'explain')),
          h('span', { key: 'snip', className: 'kz-snip' }, text),
          h('span', { key: 'note', className: 'kz-dim', style: { flex: 'none', fontSize: 10 } }, tr(t, 'note')),
          h('button', { key: 'x', type: 'button', className: 'kz-x', onClick: onClose, 'aria-label': '关闭' }, '×'),
        ]),
        h('div', { key: 'body', className: 'kz-body', ref: bodyRef }, body),
        mode === 'ask' ? h('div', { key: 'foot', className: 'kz-foot' }, [
          h('textarea', {
            key: 'input',
            className: 'kz-input',
            ref: inputRef,
            rows: 1,
            value: question,
            placeholder: tr(t, 'placeholder'),
            onChange: event => setQuestion(event.target.value),
            onKeyDown: event => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                send()
              }
            },
          }),
          h('button', {
            key: 'send',
            type: 'button',
            className: 'kz-send',
            disabled: busy || question.trim() === '',
            onClick: send,
          }, tr(t, 'send')),
        ]) : null,
      ]))
    }

    function Layer({ t }) {
      const [anchor, setAnchor] = React.useState(null)
      const [stage, setStage] = React.useState('menu')
      const [initialMode, setInitialMode] = React.useState('explain')
      const [owned, setOwned] = React.useState(false)
      const panelRef = React.useRef(null)
      const anchorRef = React.useRef(null)
      const seqRef = React.useRef(0)
      const ticketRef = React.useRef(null)
      if (ticketRef.current === null) ticketRef.current = {}
      anchorRef.current = anchor

      React.useEffect(() => {
        const ticket = ticketRef.current
        if (claimedBy === null) {
          claimedBy = ticket
          setOwned(true)
        } else {
          setOwned(claimedBy === ticket)
        }
        return () => {
          if (claimedBy === ticket) claimedBy = null
        }
      }, [])

      React.useEffect(() => {
        if (!owned) return
        const doc = document
        const readSelection = () => {
          const selection = doc.getSelection()
          if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return null
          const text = selection.toString().replace(/\s+/g, ' ').trim()
          if (text.length < 2) return null
          const range = selection.getRangeAt(0)
          const start = range.startContainer
          const element = start.nodeType === 1 ? start : start.parentElement
          if (element === null || element === undefined) return null
          if (element.closest('input, textarea, [contenteditable="true"], [data-composer-seat], [data-kezhou]') !== null) return null
          const rect = lastRectOf(range)
          if (rect === null) return null
          return { text, range: range.cloneRange(), rect }
        }

        const show = () => {
          const next = readSelection()
          const current = anchorRef.current
          if (next === null) {
            if (current !== null) setAnchor(null)
            return
          }
          if (current !== null && current.text === next.text) {
            setAnchor({ ...current, range: next.range, rect: next.rect })
            return
          }
          seqRef.current += 1
          setStage('menu')
          setAnchor({ ...next, seq: seqRef.current })
        }

        const reposition = () => {
          const current = anchorRef.current
          if (current === null) return
          const rect = lastRectOf(current.range)
          if (rect === null) {
            setAnchor(null)
            return
          }
          if (rect.bottom < 0 || rect.top > window.innerHeight) {
            setAnchor(null)
            return
          }
          setAnchor({ ...current, rect })
        }

        const insidePanel = event => {
          const node = event.target
          return panelRef.current !== null && node instanceof Node && panelRef.current.contains(node)
        }

        const onPointerDown = event => {
          if (insidePanel(event)) return
          if (anchorRef.current !== null) setAnchor(null)
        }
        const onPointerUp = event => {
          if (insidePanel(event)) return
          window.requestAnimationFrame(show)
        }
        const onKeyDown = event => {
          if (event.key === 'Escape' && anchorRef.current !== null) {
            setAnchor(null)
            return
          }
          if (insidePanel(event)) return
          if (event.key === 'Shift' || event.shiftKey) window.requestAnimationFrame(show)
        }
        const onKeyUp = event => {
          if (insidePanel(event)) return
          if (event.key === 'Shift' || event.shiftKey) window.requestAnimationFrame(show)
        }
        const onSelectionChange = () => {
          if (anchorRef.current === null) return
          const selection = doc.getSelection()
          if (selection === null || selection.isCollapsed) {
            if (!(doc.activeElement instanceof Node) || !(panelRef.current?.contains(doc.activeElement))) setAnchor(null)
          }
        }

        doc.addEventListener('pointerdown', onPointerDown, true)
        doc.addEventListener('pointerup', onPointerUp, true)
        doc.addEventListener('keydown', onKeyDown, true)
        doc.addEventListener('keyup', onKeyUp, true)
        doc.addEventListener('selectionchange', onSelectionChange)
        window.addEventListener('scroll', reposition, true)
        window.addEventListener('resize', reposition)
        return () => {
          doc.removeEventListener('pointerdown', onPointerDown, true)
          doc.removeEventListener('pointerup', onPointerUp, true)
          doc.removeEventListener('keydown', onKeyDown, true)
          doc.removeEventListener('keyup', onKeyUp, true)
          doc.removeEventListener('selectionchange', onSelectionChange)
          window.removeEventListener('scroll', reposition, true)
          window.removeEventListener('resize', reposition)
        }
      }, [owned])

      if (!owned) return null
      if (anchor === null) return toBody(h('style', { key: 'kz-style' }, CSS))

      const close = () => setAnchor(null)
      const panel = stage === 'menu'
        ? h('div', {
          key: 'menu',
          className: 'kz-root',
          style: placeAt(anchor.rect, 148, 34),
          ref: panelRef,
          'data-kezhou': '',
        }, h('div', { className: 'kz-menu' }, [
          h('button', {
            key: 'explain',
            type: 'button',
            className: 'kz-btn kz-btn-primary',
            onPointerDown: event => event.preventDefault(),
            onClick: () => { setInitialMode('explain'); setStage('card') },
          }, tr(t, 'explain')),
          h('button', {
            key: 'ask',
            type: 'button',
            className: 'kz-btn',
            onPointerDown: event => event.preventDefault(),
            onClick: () => { setInitialMode('ask'); setStage('card') },
          }, tr(t, 'ask')),
        ]))
        : h(Card, {
          key: `card-${anchor.seq}`,
          text: anchor.text,
          rect: anchor.rect,
          initialMode,
          onClose: close,
          t,
        })

      const shell = h('div', { key: 'shell', ref: panelRef }, panel)
      return toBody([h('style', { key: 'kz-style' }, CSS), shell])
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'kezhou: dictionaries')
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'kezhou-overlay',
          order: 60,
          locale: NS,
        }, Layer))
        // 备用座位：有的布局里 overlay 座位不渲染，输入框 dock 一定在（会话打开时）。
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: 'kezhou-dock',
          order: 45,
          locale: NS,
        }, Layer))
      },
    }
  },
})
