const portraits = import.meta.glob<string>('./data/ocr/operator-images/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })
const bondIcons = import.meta.glob<string>('./data/ocr/bond-icons/*.png', { eager: true, query: '?url&no-inline', import: 'default' })

export function portraitUrl(id: string) {
  return portraits[`./data/ocr/operator-images/${id}.webp`]
}

export function bondIconUrl(id: string) {
  return bondIcons[`./data/ocr/bond-icons/${id}.png`]
}
