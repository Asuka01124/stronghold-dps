// 移动端截图弹窗会在居中和贴底之间切换，尺寸和位置需要一起过渡。
function dialogFrame(dialog: HTMLDialogElement) {
  const { width, height, marginLeft, marginTop } = getComputedStyle(dialog)
  return { width, height, marginLeft, marginTop }
}

export function createDialogResize(dialog: HTMLDialogElement) {
  const motion = matchMedia('(prefers-reduced-motion: no-preference)')
  let animation: Animation | undefined
  dialog.addEventListener('close', () => animation?.cancel())

  return (update: () => void) => {
    const from = dialog.open && motion.matches ? dialogFrame(dialog) : null
    animation?.cancel()
    update()
    if (!from || !dialog.open) return
    const to = dialogFrame(dialog)
    if (from.width === to.width && from.height === to.height
      && from.marginLeft === to.marginLeft && from.marginTop === to.marginTop) return
    const style = getComputedStyle(dialog)
    animation = dialog.animate([from, to], {
      duration: Number.parseFloat(style.getPropertyValue('--panel-duration')),
      easing: style.getPropertyValue('--disclosure-easing').trim(),
      fill: 'backwards',
    })
  }
}
