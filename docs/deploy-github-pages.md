# 部署到 GitHub Pages

## 先说结论

GitHub Pages 是纯静态托管，跑不了服务端代码。而森空岛的两个接口域名对此有硬性限制（2026-12-03 实测）：

| 域名 | 用于 | 跨域实测 | 能否纯静态直连 |
|---|---|---|---|
| `as.hypergryph.com` | 生成二维码、轮询、换 token、OAuth 授权 | 任何来源都不返回 `access-control-*` | ❌ 不行 |
| `zonai.skland.com` | 换 cred、读角色、读战绩 | `ACAO: *`，允许头仅 `cred/sign/platform/vname/timestamp` | ✅ 可以 |

所以纯静态部署下：

- **扫码登录不可用**（缺反代）
- **凭证读取可用**，且不牺牲任何数据 —— 角色列表和逐局战绩都在 `zonai` 域上

页眉的「卫戍战绩」会先显示此浏览器上次同步的对局。没有配置反代时，点击「同步战绩」会打开凭据输入框。

## 方式一：纯静态（不需要任何服务器）

1. 仓库 Settings → Pages → Build and deployment → Source 选 **GitHub Actions**
2. 把 `.github/workflows/deploy.yml` 推到 `main` 分支
3. 等待 Actions 跑完，访问 `https://<用户名>.github.io/stronghold-dps/`

构建产物里 `import.meta.env.VITE_HG_BASE` 为空，`scanAvailable` 为 `false`，扫码入口自动隐藏。

取 cred 的方式见 `docs/skland-garrison-api.md`；浏览器内只做签名计算，凭证不会写 localStorage、不会上传。

## 方式二：Pages + 免费 Worker（扫码可用）

前端仍然托管在 Pages，只把接口转发交给 Cloudflare Worker（免费额度每天 10 万次请求，本项目单次同步约 6 次）。

1. Cloudflare Dashboard → Workers & Pages → Create Worker
2. 粘贴 `deploy/cloudflare-worker.js`，部署，记下域名
3. GitHub 仓库 Settings → Secrets and variables → Actions → **Variables** 新建：
   - 名称 `HG_PROXY_BASE`
   - 值 `https://<你的worker域名>/hg`
4. 重新运行 deploy 工作流

前端会从 `HG_PROXY_BASE` 推导出同源的 `/zonai` 前缀，两条链路都走 Worker。Worker 只转发请求并补齐 CORS，不落盘、不记录凭证。

自建 Nginx 同理：

```nginx
location /hg/    { proxy_pass https://as.hypergryph.com/;     proxy_set_header Origin https://www.skland.com; }
location /zonai/ { proxy_pass https://zonai.skland.com/;      proxy_set_header Origin https://act.skland.com; }
```

再把 `HG_PROXY_BASE` 指向 `https://<你的域名>/hg`。

## 为什么直连 `zonai` 时不能带多余请求头

浏览器的预检只放行白名单里的头：

```
access-control-allow-headers: Cred,Sign,Platform,Vname,Timestamp
```

因此 `src/skland-sync.ts` 里的 `signedGet` 刻意不带 `content-type`、`x-requested-with`、`x-transformed`。代价是响应不再是 base64 包装，但 `fetchGarrison` 已经两种格式都支持。**不要为了「和官方一致」把这些头加回去**，纯静态部署会立刻报 CORS 错误。

## 本地复现生产行为

```bash
# 纯静态形态（扫码隐藏）
npx vite build --outDir .build-check
npx vite preview --outDir .build-check

# 带反代形态
VITE_HG_BASE=/hg npx vite build --outDir .build-check
```
