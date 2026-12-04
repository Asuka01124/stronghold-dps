export function pickerScrollButton(label: string) {
  return `<button class="picker-scroll-next" type="button" data-action="picker-scroll-next" aria-label="查看更多${label}" hidden><i class="chevron" aria-hidden="true"></i></button>`
}

export function updatePickerScrollHint(list: HTMLElement) {
  const scrollNext = list.nextElementSibling
  if (!(scrollNext instanceof HTMLButtonElement) || !scrollNext.matches('.picker-scroll-next')) return
  const atEnd = list.scrollHeight - list.clientHeight - list.scrollTop <= 1
  if (atEnd && scrollNext === document.activeElement) list.querySelector<HTMLButtonElement>('button:last-child')?.focus({ preventScroll: true })
  scrollNext.hidden = atEnd
}
