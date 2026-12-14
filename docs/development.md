# 部署与维护

[返回首页](../README.md) · [建模说明](modeling.md)

## 前端与可选服务

在项目根目录使用 Node.js 22.12+ 或 24 LTS，运行 `npm ci` 安装依赖。用 `npm run dev` 开发，或用 `npm run build` 构建后执行 `npm run preview` 检查产物。`dist/` 使用相对资源路径，可发布到 GitHub Pages 项目站。

计算和截图识别可以独立运行。分享码和扫码同步分别依赖不同的服务，可按需启用。前端环境变量在构建时读取，修改后需重新构建。

### GitHub Pages

[在线站点](https://asuka01124.github.io/stronghold-dps/)由 [Pages 工作流](../.github/workflows/pages.yml)发布。推送到 `main` 后，GitHub Actions 会安装依赖、运行测试并构建，全部通过后发布 `dist/`。也可以在 Actions 中选择「部署 GitHub Pages」手动运行。

自行部署时，在仓库 Settings → Pages 中将 Source 设为 GitHub Actions。需要外部服务时，在 Settings → Secrets and variables → Actions → Variables 添加对应的仓库变量，再运行工作流。

| 变量 | 填写内容 | 留空时 |
| --- | --- | --- |
| `VITE_SHARE_API_BASE` | 分享 Worker 的公开地址 | 无法生成或读取方案码 |
| `VITE_HG_BASE` | 支持站点跨域请求的扫码代理地址，含 `/hg` 前缀 | 隐藏扫码入口 |
| `VITE_ZONAI_BASE` | 战绩代理地址，含 `/zonai` 前缀 | 按下文规则推导或直连 |

这些地址会写入公开的前端文件，请勿填入密钥或个人凭证。GitHub Pages 只托管静态文件，仓库中的 `edge-functions/` 和 `share-worker/` 需要另行部署。

### 战绩同步

本地开发由 [Vite 配置](../vite.config.ts)代理 `/hg` 和 `/zonai`。生产构建默认隐藏扫码入口。要启用扫码，可参考 [edge-functions](../edge-functions/) 在站点同源部署这两组路由，然后在构建前设置以下变量。

```powershell
$env:VITE_HG_BASE = '/hg'
$env:VITE_ZONAI_BASE = '/zonai'
npm run build
```

如果 `VITE_HG_BASE` 使用完整 URL，前端默认从该地址的源推导 `/zonai`。项目自带的代理会校验同源请求。详见[同步逻辑](../src/skland-sync.ts)。

## 运行分享服务

本地先在项目根目录执行 D1 迁移，再启动 Worker。开发版网页默认连接 `http://127.0.0.1:8787`。

```powershell
npx --yes wrangler@4 d1 migrations apply SHARES_DB --local --config share-worker/wrangler.toml
npx --yes wrangler@4 dev --ip 127.0.0.1 --port 8787 --config share-worker/wrangler.toml
```

部署时用 `npx --yes wrangler@4 login` 登录，然后用 `npx --yes wrangler@4 d1 create stronghold-dps-shares` 建库。把返回的 `database_id` 填入 `share-worker/wrangler.toml`，确认其中的 `SHARE_ALLOWED_ORIGINS` 包含正式站点的源（协议和主机，无路径）。在根目录执行以下命令。

```powershell
npx --yes wrangler@4 d1 migrations apply SHARES_DB --remote --config share-worker/wrangler.toml
npx --yes wrangler@4 deploy --config share-worker/wrangler.toml
$env:VITE_SHARE_API_BASE = '替换为上一条命令返回的 Worker 地址'
npm run build
```

将 `dist/` 部署到 GitHub Pages。`VITE_SHARE_API_BASE` 填 Worker 的公开地址，D1 凭据由 Worker 的绑定提供。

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
