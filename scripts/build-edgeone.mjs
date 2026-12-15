import { copyFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'
import { edgeFunctionConfig } from './edgeone-functions.mjs'

const origin = process.env.EDGEONE_SHARE_ORIGIN?.trim().replace(/\/+$/, '')
if (!origin || !origin.startsWith('https://') || new URL(origin).origin !== origin) {
  throw new Error('请将 EDGEONE_SHARE_ORIGIN 设为分享 Worker 的 HTTPS 源地址，不带路径或凭证。')
}

const outDir = 'dist-edgeone'
process.env.VITE_SHARE_API_BASE = '/'
process.env.VITE_HG_BASE = '/hg'
process.env.VITE_ZONAI_BASE = '/zonai'
await build({ build: { outDir, emptyOutDir: true } })
await copyFile('LICENSE', outDir + '/LICENSE.txt')
await writeFile(outDir + '/package.json', JSON.stringify({ private: true, type: 'module' }))

// 每组路由打成独立文件，部署目录无需附带项目源码、依赖和本机配置。
for (const route of ['api', 'hg', 'zonai']) {
  await build(edgeFunctionConfig(route, origin, outDir))
}
