const paths = {
  mark: '<path d="M10 10H6a4 4 0 1 1 4-4v4Zm4 0V6a4 4 0 1 1 4 4h-4ZM10 14v4a4 4 0 1 1-4-4h4Zm4 0h4a4 4 0 1 1-4 4v-4Z"/>',
  folder: '<path d="M3 6h6l2 2h10v12H3z"/><path d="M3 10h18"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  check: '<path d="m4 12 5 5 11-11"/>',
  success: '<circle cx="12" cy="12" r="10"/><path d="m7.5 12 3 3 6-6"/>',
  warning: '<path d="M10.3 4a2 2 0 0 1 3.4 0l8.1 14a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3zM12 9v5m0 3h.01"/>',
  error: '<circle cx="12" cy="12" r="10"/><path d="m8.5 8.5 7 7m0-7-7 7"/>',
  loading: '<path d="M22 12a10 10 0 1 1-10-10"/>',
  link: '<path d="M10 13a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.7 1.7m.4 4.6a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.7-1.7"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  clipboard: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h3v15H5V5h3m1 7h6m-6 4h6"/>',
  arrowRight: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
}
export function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}
