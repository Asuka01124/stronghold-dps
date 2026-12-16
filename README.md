<div align="center">

# 卫戍演算

**STRONGHOLD CALC**

《明日方舟》卫戍协议 · 规程 · 序列Ⅰ

在浏览器里计算干员对单个 Boss 的理论 DPS，比较配装收益，逐击核对伤害。

**[腾讯云 EdgeOne](https://dps.arknights.dpdns.org/) · [GitHub Pages](https://asuka01124.github.io/stronghold-dps/)**

[上手示例](#满溅射能多打多少伤害) · [战绩与分享](#战绩与分享) · [本地运行](#本地运行) · [建模说明](docs/modeling.md) · [部署与维护](docs/development.md) · [开源许可](#开源许可与第三方资源)

</div>

![维什戴尔二技能的两套方案，左侧配置干员与目标，右侧对比 DPS、总伤和累计伤害曲线](docs/images/workbench.png)

## 满溅射能多打多少伤害

维什戴尔开二技能时，打向附近敌人的炮弹也可能波及 Boss。上图的两套方案只改了一个开关。在这个例子里，**满溅射让 25 秒总伤提高了约 29.6%**。

| 方案 | 前半段每轮命中 Boss 的炮弹 | 平均 DPS | 25 秒总伤 |
| :--- | :--- | ---: | ---: |
| A · 开启满溅射 | 1 发直击 + 2 发溅射，各自带余震 | 592.37 | 14,809 |
| B · 关闭满溅射 | 1 发直击及其余震 | 457.17 | 11,429 |

### 复现这组对比

| ① 按阶级或盟约找干员 | ② 在干员的「可改参数」里切换满溅射 |
| :--- | :--- |
| ![点开Ⅵ阶标签，在搜索列表中选择维什戴尔](docs/images/operator.png) | ![选择饱和复仇、三级模组和一潜，保留满溅射勾选](docs/images/skill.png) |

1. 点 **选择干员 → Ⅵ 阶 → 维什戴尔**，选精锐、S2「饱和复仇」7 级、模组「祖宗发射器」3 级、1 潜。
2. 目标选 **终极模拟** 的「假想敌：胄」，核对防御 1,000、法抗 25。留空盟约、装备、策略和辅助干员，保留默认勾选的「满溅射」。
3. 点 **复制当前方案**。在新生成的方案 B 中取消「满溅射」，勾选两套方案的「曲线」。

看累计伤害图，灰线和蓝线在前半段逐渐拉开，进入过载后大致平行。两套方案的过载阶段都按每轮四发全中计算。切回方案 A，展开「伤害明细」，还能看到多出的 **18 段溅射主弹、36 段溅射余震**，以及残影爆炸期望值的变化。

> 想横向比较不同干员，可以点「批量添加干员」。新方案沿用当前目标、盟约、策略和辅助，每名干员使用默认技能和模组。工作区最多容纳 **10 套方案**，可同时显示 **4 条曲线**。

## 怎么看伤害明细

**平均 DPS = 窗口内计入的总伤害 ÷ 窗口时长**。对比前先看「统计窗口」。从部署起算的 30 秒会包含开技前的普攻，从开技起算的 25 秒只看技能期间。图中的「DPS 变化」显示最近 1 秒的平滑输出。

展开 **伤害明细 → 逐击记录**，可以核对每一段伤害的命中时点、原始值、防抗后数值和最终计入值。下图是方案 B 的前几次命中。

<p align="center">
  <img src="docs/images/hits.png" width="672" alt="方案 B 的伤害来源和逐击记录，首次主弹在 1.4 秒命中，余震和残影爆炸在 1.55 秒结算">
</p>

例如，1.55 秒时的残影爆炸在防抗后能打出 568.44 点伤害。按 15% 的触发权重计算，这一项计入 **85.27** 点。明细里的小数命中段数也来自概率加权。

### 哪些条件需要自己判断

- **看站位。** 计算器统计一名干员对单个目标的理论输出。溅射、阻挡、召唤物数量和覆盖时间按所选条件估算，实际地图和敌人移动会改变结果。
- **看机制。** 迅捷回技后，干员仍可能要等当前动作结束才能再次出手。部分技能使用概率分支或固定样本估算。[查看回技与技能循环](docs/modeling.md#普攻循环与迅捷)
- **看覆盖。** 标有「待建模」的技能暂时没有输出结果。部分技能可将鼠标悬停在「干员」标题上查看假设，更多限制见[各技能的建模说明](docs/modeling.md)。

## 战绩与分享

两个站点共用 **16 位方案码**，可以跨站导入。本地方案和战绩缓存按域名分别保存。你可以直接拖入战绩截图，也可以在「卫戍战绩」里用森空岛 App 扫码同步。

<p align="center">
  <img src="docs/images/share.png" width="452" alt="页眉的分享与导入面板，可复制链接或方案码、粘贴方案码、从战绩截图识别">
</p>

| 手头有什么 | 怎么带进计算器 |
| :--- | :--- |
| 一张战绩截图 | 拖入页面或按 `Ctrl + V`，也可以点「分享与导入 → 从战绩截图识别」。选中干员后核对阶级、状态、盟约层数和进阶档位，再点「计算」。需要合并盟约时勾选「保留原方案中的其他盟约」。 |
| 自己的对局 | 打开「卫戍战绩」同步本赛季记录，选一场对局，在「本局阵容」选中一名或多名干员，点击「计算」为每人生成一套方案。已同步的战绩缓存在本机浏览器。 |
| 朋友的方案码 | 在「分享与导入」粘贴 **16 位**方案码，注意字母大小写。核对干员、技能和目标后，选择「载入当前方案」或「添加为对比方案」。 |

要分享自己的配装，先选中对应方案，再点「方案分享」旁的链接或复制图标。**分享的是当前一套方案**。拿到方案码的人可以读取这套配装。

伤害计算与截图识别在浏览器内完成。扫码和同步时，腾讯云站点通过边缘函数转发请求，GitHub Pages 通过 Cloudflare Worker 转发。[分享服务](docs/development.md#运行分享服务)的 D1 数据库只保存分享码和配装，登录凭证、战绩和截图不会写入分享库。选择记住设备时，浏览器会用 PIN 加密保存凭证。

## 本地运行

使用 Node.js 22.12+ 或 24 LTS。在项目根目录执行以下命令。

```sh
npm ci
npm run dev
```

打开终端显示的地址，通常是 [http://localhost:5173/](http://localhost:5173/)。手动配装、伤害计算和截图识别无需配置数据库。

| 命令 | 用途 |
| :--- | :--- |
| `npm run model:coverage` | 区分赛季目录中的条目和已有计算入口的条目 |
| `npm test` | 运行伤害快照、技能机制、导入与分享等测试 |
| `npm run build` | 检查 TypeScript 类型并构建静态站点到 `dist/` |
| `npm run preview` | 在本地预览构建产物 |

自建站点可按需配置[战绩同步](docs/development.md#战绩同步)和[分享服务](docs/development.md#运行分享服务)。维护者可查阅[模型覆盖与验证](docs/development.md#模型覆盖与验证)及[赛季数据更新步骤](docs/development.md#更新赛季数据)。

## 开源许可与第三方资源

本项目有权授权的原创代码和文档采用 [MIT 许可证](LICENSE)。你可以使用、修改、分发这些内容，也可以用于商业项目。分发副本或其中的实质性部分时，请保留版权声明和许可声明。

### 游戏数据与素材

卫戍演算是玩家制作的非官方工具，与《明日方舟》官方无隶属关系。**本项目的 MIT 许可不涵盖游戏数据、美术素材、商标或第三方资料。** 相关权利归鹰角网络及其他相应权利人所有。下表列出资料来源，单独提取、转载或随站点再发布时，请核对原始来源的使用条款及授权范围。

| 资源 | 来源与用途 |
| :--- | :--- |
| [赛季数据](src/data/season.json) | 干员、技能、模组、装备、盟约和敌人等数据整理自 [ArknightsGameData](https://github.com/Kengxxiao/ArknightsGameData) 国服客户端快照。页眉「计算说明与来源」列出各类数据的版本。 |
| [干员头像](src/data/ocr/operator-images/)与[识别图集](src/data/ocr/operator-portraits.webp) | 头像由[罗德指数](https://asuka01124.github.io/RhodesIndex/)采集自 [PRTS](https://prts.wiki/)，莫菲丝和镜匠的头像另从 PRTS 补充。图集用于匹配战绩截图中的干员。 |
| [盟约图标](src/data/ocr/bond-icons/)与[识别特征](src/data/ocr/bond-shapes.json) | 来自 [PRTS 盟约报告](https://prts.wiki/w/卫戍协议·规程/PRTS盟约记录/盟约报告)收录的游戏图标，用于展示和识别盟约。 |
| 技能机制与动作时点 | 机制参考 [PRTS](https://prts.wiki/w/卫戍协议)。贝洛内、雪猎等干员的动作时点参考 [arkpedia-sd-assets](https://github.com/arkpedia/arkpedia-sd-assets)，具体估算方式见[建模说明](docs/modeling.md)。 |
| [界面截图](docs/images/) | 截自本项目运行界面。截图中出现的游戏名称、技能文本和其他第三方内容仍归原权利人所有。 |

### 识别模型与开源依赖

第三方模型和软件按各自的许可证提供。再分发时请一并保留相应的版权声明、许可文本和归属信息。

| 项目 | 用途 | 上游许可 |
| :--- | :--- | :--- |
| [PaddlePaddle PP-OCRv6 Tiny ONNX](https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_rec_onnx) | [随项目提供的模型](src/data/ocr/pp-ocrv6-tiny-rec.onnx)，用于识别盟约层数 | [Apache-2.0](public/ocr-model-license.txt) |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) · Microsoft | 在浏览器中运行识别模型 | MIT |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) · Kazuhiko Arase | 生成登录二维码 | MIT |
| [Octicons](https://github.com/primer/octicons/blob/main/icons/mark-github-24.svg) · GitHub | 页眉的 [GitHub 仓库图标](src/github-mark.svg) | [MIT](https://github.com/primer/octicons/blob/main/LICENSE) |
| [Vite](https://github.com/vitejs/vite) / [TypeScript](https://github.com/microsoft/TypeScript) | 开发、构建与类型检查 | MIT / Apache-2.0 |

具体依赖版本和间接依赖见 [package-lock.json](package-lock.json)。更新头像图集的脚本另用到 [Pillow](https://github.com/python-pillow/Pillow)。
