# 卫戍伤害实验室

卫戍协议 Boss DPS 计算器

## 本地运行

使用 Node.js 22.12+ 或 24 LTS。

```powershell
npm install
npm run dev
```

`npm run build` 输出 `dist/`，资源使用相对路径，适用于 GitHub Pages 项目站。

网站内置「卫戍协议·规程·序列Ⅰ」的固定与自选干员、技能、模组、装备、盟约、策略和敌人。支持「暴躁铁皮」一技能、维什戴尔二技能、霍尔海雅二技能的单目标理论伤害。其余技能和特殊效果可查看资料，页面会标出待建模项。

更新数据时，将整理后的赛季 JSON 目录传给 `node scripts/build-season-data.mjs <数据目录>`，重新生成 `src/data/season.json`。
