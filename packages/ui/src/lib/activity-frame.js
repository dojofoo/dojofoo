// This bootstrap runs in an opaque sandbox before any course module is imported.
window.addEventListener("message", async function connect(event) {
  if (event.source !== parent || !event.ports[0]) return
  window.removeEventListener("message", connect)
  const port = event.ports[0]
  const { theme, entry, props, preferences } = event.data
  if (typeof event.data.css === "string") {
    const link = document.createElement("link")
    link.rel = "stylesheet"
    link.href = "data:text/css;charset=utf-8," + encodeURIComponent(event.data.css)
    document.head.append(link)
  }
  let primary, onAction, enabled = false, spaceToAdvance = false
  let action = event.data.action
  let reportId = 0, onComparison
  function apply(tokens) {
    for (const [key, value] of Object.entries(tokens)) document.documentElement.style.setProperty(key, value)
  }
  apply(theme)
  port.onmessage = ({ data }) => {
    if (data.theme) apply(data.theme)
    if (data.reportId === reportId && onComparison) {
      const receive = onComparison
      onComparison = undefined
      receive(data.baselines ?? [], data.personalBest)
    }
    if ("action" in data) {
      action = data.action
      onAction?.(action)
    }
  }
  // Keep Space available for normal input unless a ready activity opts in.
  window.addEventListener("keydown", key => {
    if (!primary || !action || !enabled || !key.isTrusted || key.defaultPrevented || key.repeat || key.isComposing ||
      (key.key !== "Enter" && !(spaceToAdvance && key.key === " ")) ||
      key.metaKey || key.ctrlKey || key.altKey || key.shiftKey ||
      (key.target !== primary && key.target !== document.body)) return
    key.preventDefault()
    port.postMessage({ type: "finish" })
  })
  try {
    const { default: mount } = await import(entry)
    await mount({
      root: document.querySelector("main"),
      props,
      challenge: event.data.challenge,
      preferences,
      openSettings: tab => {
        if (document.hasFocus()) port.postMessage({ type: "openSettings", tab })
      },
      setModifier: (id, active) => {
        if (navigator.userActivation.isActive && document.hasFocus()) port.postMessage({ type: "modifier", id, active })
      },
      save: (scope, values) => port.postMessage({ type: "preferences", scope, values }),
      observe: values => port.postMessage({ type: "observations", values }),
      setFigure: frame => port.postMessage({ type: "figure", frame }),
      report: (metrics, summary, evidence, receive) => {
        onComparison = receive
        reportId++
        port.postMessage({ type: "result", values: metrics, summary, evidence, reportId: receive ? reportId : undefined })
      },
      keyboard: (input, update, options = {}) => {
        primary = input
        spaceToAdvance = options.spaceToAdvance === true
        onAction = update
        onAction?.(action)
        const slot = options.figureSlot
        const below = options.balanceFigureWith
        if (slot instanceof Element) {
          // A centered stack can move its first child without resizing that child.
          const align = () => {
            const { bottom, height } = slot.getBoundingClientRect()
            if (height) port.postMessage({ type: "figureEdge", bottom, height })
          }
          const observer = new ResizeObserver(align)
          for (const node of [document.documentElement, slot.parentElement, slot]) if (node) observer.observe(node)
          align()
        } else if (below instanceof Element) {
          // Mirror the gap below the input, including when its text wraps.
          const align = () => {
            const field = input.getBoundingClientRect()
            const next = below.getBoundingClientRect()
            if (field.height && next.height) {
              port.postMessage({ type: "figureEdge", bottom: field.top - (next.top - field.bottom) })
            }
          }
          const observer = new ResizeObserver(align)
          for (const node of [document.documentElement, input, below]) observer.observe(node)
          align()
        }
        const dimOnBlur = options.dimOnBlur === true
        if (options.focusPrompt || dimOnBlur) {
          const sync = () => port.postMessage({ type: "focus", focused: document.hasFocus() })
          window.addEventListener("focus", sync)
          window.addEventListener("blur", sync)
          sync()
        }
        port.postMessage({ type: "keyboard", focusPrompt: options.focusPrompt, dimOnBlur, hideButton: options.hideButton === true })
      },
      ready: value => {
        enabled = value === true
        port.postMessage({ type: "ready", enabled })
      },
    })
    port.postMessage({ type: "mounted", keyboard: Boolean(primary) })
  } catch {
    port.postMessage({ type: "error" })
  }
})
