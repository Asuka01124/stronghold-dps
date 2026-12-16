export function mountHoverTooltips(root: HTMLElement, tooltip: HTMLElement) {
  const edge = 8
  let anchor: HTMLElement | null = null
  let hideTimer: ReturnType<typeof setTimeout> | undefined

  function hide() {
    clearTimeout(hideTimer)
    if (anchor) {
      const ids = (anchor.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(id => id && id !== tooltip.id)
      if (ids.length) anchor.setAttribute('aria-describedby', ids.join(' '))
      else anchor.removeAttribute('aria-describedby')
    }
    anchor = null
    tooltip.hidden = true
    if (tooltip.parentElement !== root) root.append(tooltip)
  }

  function place() {
    if (!anchor) return
    const box = anchor.getBoundingClientRect()
    const { clientWidth, clientHeight } = document.documentElement
    const { width, height } = tooltip.getBoundingClientRect()
    const left = box.left + (box.width - width) / 2
    const above = box.top - height - edge
    const top = above >= edge ? above : box.bottom + edge
    tooltip.style.left = `${Math.max(edge, Math.min(left, clientWidth - width - edge))}px`
    tooltip.style.top = `${Math.max(edge, Math.min(top, clientHeight - height - edge))}px`
  }

  function show(source: HTMLElement) {
    if (!source.dataset.tooltip) return
    clearTimeout(hideTimer)
    if (anchor === source) return
    hide()
    anchor = source
    const dialog = source.closest('dialog[open]')
    if (dialog) dialog.append(tooltip)
    tooltip.textContent = source.dataset.tooltip
    tooltip.hidden = false
    const describedBy = source.getAttribute('aria-describedby')
    source.setAttribute('aria-describedby', describedBy ? `${describedBy} ${tooltip.id}` : tooltip.id)
    place()
  }

  root.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch' || !(event.target instanceof Element)) return
    if (tooltip.contains(event.target)) clearTimeout(hideTimer)
    const source = event.target.closest<HTMLElement>('[data-tooltip]')
    if (source) show(source)
  })

  root.addEventListener('pointerout', event => {
    if (!anchor || !(event.target instanceof Node)) return
    if (!anchor.contains(event.target) && !tooltip.contains(event.target)) return
    const next = event.relatedTarget
    if (next instanceof Node && (anchor.contains(next) || tooltip.contains(next))) return
    if (anchor.matches(':focus-visible')) return
    clearTimeout(hideTimer)
    hideTimer = setTimeout(hide, 140)
  })

  root.addEventListener('focusin', event => {
    const source = event.target
    if (source instanceof HTMLElement && source.matches('[data-tooltip]:focus-visible')) show(source)
  })
  root.addEventListener('focusout', event => { if (event.target === anchor) hide() })
  root.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !tooltip.contains(event.target)) hide()
  })
  root.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return
    const source = event.target.closest<HTMLElement>('[data-tooltip-on-click]')
    if (source) show(source)
  })
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hide() })
  window.addEventListener('resize', hide)
  window.addEventListener('scroll', event => {
    if (event.target === tooltip || !anchor) return
    if (anchor.matches(':focus-visible')) place()
    else hide()
  }, true)

  new MutationObserver(() => {
    if (!anchor) return
    const message = anchor.dataset.tooltip
    if (!message || !anchor.isConnected || anchor.closest('[hidden], [inert], dialog:not([open])')) hide()
    else if (message !== tooltip.textContent) {
      tooltip.textContent = message
      place()
    }
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-tooltip', 'hidden', 'inert', 'open'] })
}
