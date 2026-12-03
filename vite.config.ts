import { defineConfig } from 'vite'

/**
 * dev / preview 的同源代理。
 *
 * as.hypergryph.com 任何来源都不返回 CORS 头，扫码链路必须经反代；
 * zonai.skland.com 允许任意来源，纯静态部署时直连即可（见 docs/deploy-github-pages.md）。
 *
 * 生产部署若要走扫码，设 VITE_HG_BASE 指向反代（如 Cloudflare Worker），
 * 前端会推导出同源的 /zonai 前缀；不设则构建出纯静态版本，扫码入口自动隐藏。
 */
const proxy = {
  '/hg': {
    target: 'https://as.hypergryph.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/hg/, ''),
    headers: { origin: 'https://www.skland.com', referer: 'https://www.skland.com/' },
  },
  '/zonai': {
    target: 'https://zonai.skland.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/zonai/, ''),
    headers: { origin: 'https://act.skland.com', referer: 'https://act.skland.com/' },
  },
}

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  server: { proxy },
  preview: { proxy },
})
