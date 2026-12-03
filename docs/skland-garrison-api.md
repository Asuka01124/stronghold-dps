# 森空岛 / 卫戍协议 接口笔记

记录 2026-12-03 实测跑通的完整链路：从扫码登录拿到 `cred`，再用 `cred` 读取卫戍协议逐局战绩。

所有接口都是森空岛 Web / App 正在使用的公开端点，**没有破解任何加密，没有绕过任何鉴权**——扫码那套是鹰角官方 Web SDK（`hg-account-web-sdk`）提供的标准 OAuth 流程。

> ⚠️ `cred` 等价于账号钥匙（长效、可读全部游戏数据）。它不应该提交进仓库、上传到服务端，或写进日志。

---

## 一、两条获取 `cred` 的路径

| 路径 | 前提 | 适合 |
|---|---|---|
| A. 扫码登录 | 有手机 + 森空岛 App | 给别人用、不想碰用户凭证 |
| B. 直接填 `cred` | 已经有一份 `cred` | 自己用、调试 |

路径 A 是 `scripts/skland-login.mjs`，路径 B 就是 `fetch-garrison-records.mjs` 直接读 `.workbuddy/skland-cred.txt`。

---

## 二、扫码换 `cred`：三步

```
① scanCode → token      POST as.hypergryph.com/user/auth/v1/token_by_scan_code
② token    → code       POST as.hypergryph.com/user/oauth2/v2/grant
③ code     → cred       POST zonai.skland.com/web/v1/user/auth/generate_cred_by_code
```

前置还需要生成二维码并轮询：

```
POST as.hypergryph.com/general/v1/gen_scan/login   {appCode}
  → data.scanId / data.scanUrl（hypergryph://scan_login?scanId=...）

GET  as.hypergryph.com/general/v1/scan_status?scanId=...
  → 用户在 App 点确认后，data.scanCode 出现
```

### 参数细节

**② grant**

```json
{ "appCode": "4ca99fa6b56cc2ba", "type": 0, "token": "<①拿到的 token>" }
```

`appCode` 是公开的，`gen_scan/login` 不传参数时甚至会把这个列表返回给你：

| 应用 | appCode |
|---|---|
| 明日方舟 | `7318def77669979d` |
| 森空岛 | `4ca99fa6b56cc2ba` |
| 终末地 | `dd7b852d5f1dd9da` |

读卫戍战绩用**森空岛**的 `4ca99fa6b56cc2ba`（官方 SDK 里 `getCredByToken` 就是这么写死的）。

**③ generate_cred_by_code**

```json
body: { "kind": 1, "code": "<②拿到的 code>" }
headers: {
  "content-type": "application/json",
  "user-agent": "<桌面 Chrome UA>",
  "referer": "https://www.skland.com/",
  "origin": "https://www.skland.com",
  "dId": "<设备指纹，可为空>",
  "platform": "3",
  "timestamp": "<秒级时间戳>",
  "vName": "1.0.0"
}
→ data.cred（32 位字符串）
```

---

## 三、用 `cred` 读数据

### 1. 换取会话 token

```
GET https://zonai.skland.com/web/v1/auth/refresh
headers: cred / platform:3 / vname:1.0.0 / timestamp
→ data.token
```

### 2. 计算 sign

```
msg  = path + query + timestamp + JSON.stringify({ platform, timestamp, dId, vName })
sign = md5( hmac_sha256(msg, key = token) )
```

注意：`query` **不带前导 `?`**，URL 里才加。这一点写错会一直返回 `10000 请求异常`。

### 3. 请求战绩

```
GET https://zonai.skland.com/api/ms/game/arknights/garrison/info?uid=<游戏UID>&activityId=act3autochess
headers: cred, platform, vname, timestamp, sign,
         origin/referer: https://act.skland.com,
         x-requested-with: com.hypergryph.skland,
         x-transformed: base64
```

响应默认是加密信封，需要解开：

```js
const payload = JSON.parse(Buffer.from(json.data.content, "base64").toString("utf8"));
```

里面有 `career`（生涯统计）和 `history.records`（逐局记录）。

---

## 四、实测踩到的坑

| 现象 | 原因 |
|---|---|
| `10000 请求异常` | 签名用的 query 多带了 `?`；或 sign/token 不匹配 |
| `10002 用户未登录` | 用 OAuth token / 账号 token 直接当 `cred`，格式不对 |
| 响应是 `{data:{content:"base64..."}}` | 忘了带 `x-transformed: base64`，或没解 base64 |
| `token_by_uid` 一直报「登录已过期」/「请求异常」 | **这个接口不是换 cred 的**，它是终末地 u8 那条线的接口，走错了 |
| `refresh` 对任何 cred 都返回同一个 token | 该接口不校验 cred，见下 |

### 一个反直觉的发现

```
refresh(真实 cred)  → token: 58321aea...
refresh(随机 32hex) → token: 58321aea...
refresh(空字符串)   → token: 58321aea...
```

`/web/v1/auth/refresh` **完全不校验 cred**，一律返回同一个 token。

推论：`sign` 不是安全边界（谁都能算出合法 sign），**真正的权限载体只有 `cred` 本身**。这也解释了为什么扫码拿到的 OAuth token 直接调接口会 `10002`——它不在 cred 那条链上。

### 关于 `dId`

官方 SDK 用数美（SM）设备指纹生成 `dId`，看着像风控必需项。实测**传空字符串或随机 32 位 hex 都能通过**（`code=0`）。不需要模拟设备。

---

## 五、数据本身的限制

- **每次最多 100 局**：`page` / `pageSize` / `size` / `offset` / `limit` 全部被服务端忽略，永远返回最近 100 条。
- 这是**滚动窗口**，不主动归档，旧记录会被一局局挤掉。实测隔三天再拉，新增 5 局、同时挤出 5 局。
- 没有逐干员伤害：`events` 恒为空数组，`acBossInfo` 只有 `{bossId, isHidden, isKilled}`，只有团队总击杀 `killCnt`。
- 通关判定：`completeState === 1` 与 `teamComplete === 1` 完全一致，通关只出现在第 14、15 回合。

---

## 六、风险

1. `cred` 是长效凭证，泄漏等于账号被读。**不要落服务端、不要进 git、不要打进日志**。
2. 扫码时手机上显示的应用名是「森空岛」，不是你的站点。也就是说任何站点都能用这套流程拿到玩家的森空岛身份，而玩家看到的仍然是官方名字。
3. `appCode` 是公开常量，无法通过它区分第三方来源。
4. 出口 IP 被限制时，`generate_cred_by_code` 会返回 `405`（"当前服务无法使用 token 登录"）。这是服务端风控，不是代码问题。

---

## 七、脚本

| 文件 | 作用 |
|---|---|
| `scripts/skland-login.mjs` | 扫码（或复用已有 token）→ 换 `cred`，可选 `--verify` 立刻验证 |
| `scripts/fetch-garrison-records.mjs` | 用 `cred` 拉取逐局战绩，输出 JSON / CSV |

```bash
# 扫码换 cred（会生成 .workbuddy/skland-qr.png）
node scripts/skland-login.mjs --verify --uid <游戏UID>

# 用已有账号 token 跳过扫码
node scripts/skland-login.mjs --token <账号token> --out .workbuddy/skland-cred.txt

# 拉数据
node scripts/fetch-garrison-records.mjs --uid <游戏UID> --activity act3autochess
```
