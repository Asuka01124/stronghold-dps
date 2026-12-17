# 部署与维护

[返回首页](../README.md) · [建模说明](modeling.md)

## 前端与可选服务

在项目根目录使用 Node.js 22.12+ 或 24 LTS，运行 `npm ci` 安装依赖。用 `npm run dev` 开发，或用 `npm run build` 构建后执行 `npm run preview` 检查产物。`dist/` 使用相对资源路径，可发布到 GitHub Pages 项目站。

计算和截图识别可以独立运行。分享码和扫码同步分别依赖不同的服务，可按需启用。前端环境变量在构建时读取，修改后需重新构建。

### 推送后自动发布

推送到 `main` 后，[发布工作流](../.github/workflows/pages.yml)先安装依赖、运行测试并构建两个版本。检查通过后，[GitHub Pages](https://asuka01124.github.io/stronghold-dps/) 与[腾讯云 EdgeOne](https://dps.arknights.dpdns.org/) 分别发布。某个发布任务失败时，可在 GitHub Actions 中重跑失败任务。手动发布时选择「部署 GitHub Pages 和腾讯云 EdgeOne」及 `main` 分支。

工作流更新前端和腾讯云边缘函数。若修改了 Cloudflare Worker 或 D1 表结构，还要按[后端部署步骤](#部署-cloudflare-后端)单独更新。

### GitHub Pages

自行部署时，在仓库 Settings → Pages 中将 Source 设为 GitHub Actions。需要外部服务时，在 Settings → Secrets and variables → Actions → Variables 添加对应的仓库变量，再运行工作流。

| 变量 | 填写内容 | 留空时 |
| --- | --- | --- |
| `VITE_SHARE_API_BASE` | Worker 公开地址，末尾不加路径 | 无法生成或读取方案码 |
| `VITE_HG_BASE` | 同一地址后加 `/hg` | 隐藏扫码入口 |
| `VITE_ZONAI_BASE` | 同一地址后加 `/zonai` | 从扫码代理的源推导，未配置代理时直连森空岛 |

这些地址会写入公开的前端文件，请勿填入密钥或个人凭证。只配置自己信任的代理，扫码与战绩请求会携带授权信息。修改仓库变量后需要重新运行 Pages 工作流。

### 腾讯云 EdgeOne Makers

腾讯云站点单独构建和发布。浏览器通过同源的 `/hg` 和 `/zonai` 访问扫码和战绩接口，通过 `/api/shares` 访问分享服务。构建时将 `EDGEONE_SHARE_ORIGIN` 设为 GitHub Pages 使用的同一个 Worker 地址，两站就能互相导入方案码。浏览器的本地方案和记住的设备按域名隔离。

**首次配置自动部署**

1. 在 GitHub 仓库 Settings → Environments 新建 `edgeone` 环境，将部署分支限制为 `main`。
2. 在原项目所属的腾讯云 Makers 工作空间[创建专用令牌](https://cloud.tencent.com/document/product/1552/127422)，保存到该环境的 Secrets，名称为 `EDGEONE_API_TOKEN`。到期前替换该密钥。不要把令牌写入源码、Variables 或前端环境变量。
3. 在仓库 Actions → Variables 设置 `EDGEONE_URL` 为站点完整地址、`VITE_SHARE_API_BASE` 为 Worker 源地址，再将 `EDGEONE_PROJECT_NAME` 设为现有的直接上传项目名。留空项目名会跳过腾讯云构建和发布。工作流使用 `overseas` 区域，即全球可用区（不含中国大陆）。

**上传前的请求超时**

CI 查询项目（`DescribePagesProjects`）遇到 HTTP 408、429 或 5xx 时自动重试。获取临时上传凭证（`DescribePagesCosTempToken`）仅在收到 [HTTP 522 回源建连超时](https://cloud.tencent.com/document/product/1552/112498) 时重试。两个步骤合计最多额外重试 5 次，依次等待 5、10、20、40、80 秒。HTTP 401、403 不触发重试。

这层重试不会重复上传文件或创建部署。如果 `CreatePagesDeployment` 超时，先在腾讯云控制台核对生产环境的部署记录，确认没有创建新部署且提交仍是 `main` 最新版本后，再从 GitHub Actions 重跑失败任务。

CLI 1.7.8 在验证接口超时时也可能提示令牌无效。先看同一次运行中有无项目查询超时警告。若持续出现 522，可将失败时间和日志中的 `EO-LOG-UUID` 提供给腾讯云排查。升级 CLI 时应复核请求方法、接口地址和预加载脚本是否仍然适用。

**从本地手动发布**

在腾讯云中国站登录后核对原工作区和项目名，将示例地址替换为实际的 Worker 源地址。

```powershell
npx --yes edgeone@1.7.8 login --site china
npx --yes edgeone@1.7.8 whoami
$env:EDGEONE_SHARE_ORIGIN = 'https://example.workers.dev'
npm test
npm run build:edgeone
npx --yes edgeone@1.7.8 makers deploy ./dist-edgeone --name stronghold-dps --area overseas --env production --skip-ai-gateway-sync
```

测试与构建成功后只上传 `dist-edgeone/`。保留构建生成的 `package.json` 和 `edge-functions/`，不要再压缩函数名，避免 EdgeOne 无法识别 `onRequest`。

部署后在「域名管理」核对自定义域名已生效和证书已部署。通过原域名打开首页，生成一个 16 位方案码，再到 GitHub Pages 导入并核对配置。在战绩页确认扫码窗口能显示二维码并进入「等待扫码」状态。

## 运行分享服务

[Worker 入口](../share-worker/index.ts)同时提供三组接口。只有 `/api/shares` 会访问 D1。`/hg` 和 `/zonai` 复用[战绩代理](../edge-functions/_lib/skland-proxy.mjs)，只转发指定路径、方法和必要请求头。Worker 禁用调用日志，响应禁止缓存。原 EdgeOne 入口保留用于同源部署，GitHub Pages 版不需要再部署 EdgeOne。

### 本地验证

在项目根目录执行本地 D1 迁移，再启动 Worker。开发版的分享功能默认连接 `http://127.0.0.1:8787`。战绩功能默认走 [Vite 本地代理](../vite.config.ts)。如需一起测试 Worker，将 `VITE_HG_BASE` 和 `VITE_ZONAI_BASE` 分别设为 `http://127.0.0.1:8787/hg` 和 `http://127.0.0.1:8787/zonai` 再启动 Vite。

```powershell
npx --yes wrangler@4 d1 migrations apply SHARES_DB --local --config share-worker/wrangler.toml
npx --yes wrangler@4 dev --ip 127.0.0.1 --port 8787 --config share-worker/wrangler.toml
```

### 部署 Cloudflare 后端

首次部署时用 `npx --yes wrangler@4 login` 登录，运行 `npx --yes wrangler@4 d1 create stronghold-dps-shares --location apac` 建库。已有数据库请用 `npx --yes wrangler@4 d1 list` 查找原库，复用它才能继续读取已分享的方案。

复制 [wrangler.toml](../share-worker/wrangler.toml) 为同目录的 `wrangler.production.toml`，将全零的 `database_id` 替换为实际数据库 ID。`SHARE_ALLOWED_ORIGINS` 填前端的源（协议和主机，无路径），多个源用逗号分隔。生产配置不提交到 Git。后续部署前要同步模板的变动并保留原库 ID。

```powershell
npx --yes wrangler@4 d1 migrations apply SHARES_DB --remote --config share-worker/wrangler.production.toml
npx --yes wrangler@4 deploy --config share-worker/wrangler.production.toml
```

用部署返回的 Worker 地址配置[三个 Pages 变量](#github-pages)。推送到 `main` 会更新前端。修改 Worker 代码后还需单独执行上面的部署命令。

## 模型覆盖与验证

- `npm run model:coverage` 查看赛季目录与现有计算入口的覆盖统计。运行 `node --experimental-vm-modules scripts/model-coverage.mjs --json` 可导出到具体条目、干员面板和技能等级。目录与入口统计用于排期，逐项机制覆盖仍需核验。
- `node --experimental-vm-modules scripts/model-coverage.mjs --tier 6` 检查全部Ⅵ阶干员与技能的计算入口。加 `--json` 可查看具体条目与各阶段覆盖。多个干员共用同一技能 ID 时，覆盖统计会分别检查每名干员。
- `npm test` 使用基线领袖血量比对 42 个计算结果快照，其中维什戴尔二技能快照采用满溅射配置，并检查现行领袖配置、同帧结算、技能循环、概率伤害、装备条件与方案码。
- `node --experimental-vm-modules scripts/benchmark-tier-four-five.mjs` 输出两批 45 个技能的木桩、终极胄与终极铳横比，以及首批 8 个技能的开技和部署后 30 秒验算。部署估算衔接开技前普攻与技能阶段，敌方状态在阶段切换时重新估算。

## 更新赛季数据

在项目根目录运行 [build-season-data.mjs](../scripts/build-season-data.mjs)，把 `<数据目录>` 换成整理后的赛季 JSON 目录。以下命令会写入 [season.json](../src/data/season.json)。

`node scripts/build-season-data.mjs <数据目录>` 重新生成赛季数据。只更新部分数据时，在命令末尾追加下表中的一组选项。

| 选项 | 更新内容 |
| --- | --- |
| `--boss-only` | 领袖配置 |
| `--tier-six-only` | Ⅵ 阶面板、技能与可选模组 |
| `--tier-four-five-only` | Ⅳ、Ⅴ 阶面板、技能、特质与可选模组 |
| `--core-bonds-only` | 主盟约 |
| `--potentials-only` | 当前卡池的潜能数据 |
| `--equipment-only` | 装备 |
| `--ranges-only` | 干员与技能的攻击范围 |
| `--operator-only <干员 ID>` | 指定干员及其可选模组 |

按阶级更新时会核对原卡位，更新装备时会核对已有装备 ID。更新后请检查生成文件的差异，再运行测试和构建。

更新识别图集和全尺寸展示头像时，安装 Python 的 Pillow 库，然后运行 `python scripts/build-ocr-portraits.py <罗德指数的 public 目录>`。目录暂缺的干员可在 `src/data/ocr/operator-images/` 提供以干员 ID 命名的无损 WebP 头像。莫菲丝和镜匠的补充头像来自 PRTS。
