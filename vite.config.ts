import { defineConfig } from 'vite'

/**
 * 森空岛的两个接口域名都不允许第三方站点跨域：
 *  - as.hypergryph.com  按 Origin 白名单放行（只认 www/act.skland.com）
 *  - zonai.skland.com   带自定义头（cred/sign）的预检直接 403
 *
 * 所以浏览器必须同源访问，由 dev server 转发。
 * 生产部署时需要在反代（nginx / serverless）里配置同样的两条规则：
 *   /hg/*     -> https://as.hypergryph.com/$1
 *   /zonai/*  -> https://zonai.skland.com/$1
 * 并覆盖 origin / referer 为 https://act.skland.com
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
