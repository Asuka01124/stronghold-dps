#!/usr/bin/env node
/**
 * 森空岛扫码登录 → cred
 *
 * 用官方 Web SDK 的公开接口完成扫码授权，最终换取可以读取游戏数据的 cred。
 * 全程纯 HTTP，不需要模拟设备指纹（dId 传空也能通过）。
 *
 * 链路（三步换 cred）：
 *   ① POST as.hypergryph.com/general/v1/gen_scan/login {appCode}
 *        → data.scanId / data.scanUrl（把 scanUrl 画成二维码给手机扫）
 *   ② GET  as.hypergryph.com/general/v1/scan_status?scanId=...
 *        → 轮询，用户在 App 确认后返回 data.scanCode
 *   ③ POST as.hypergryph.com/user/auth/v1/token_by_scan_code {scanCode}
 *        → data.token（账号级 token）
 *   ④ POST as.hypergryph.com/user/oauth2/v2/grant {appCode, type:0, token}
 *        → data.code（OAuth 授权码）
 *   ⑤ POST zonai.skland.com/web/v1/user/auth/generate_cred_by_code {kind:1, code}
 *        → data.cred ★ 这就是能直接读游戏数据的凭证
 *
 * 用法：
 *   node scripts/skland-login.mjs                    # 扫码，存到 .workbuddy/skland-cred.txt
 *   node scripts/skland-login.mjs --out cred.txt     # 指定输出文件
 *   node scripts/skland-login.mjs --token <账号token> # 跳过扫码，用已有账号 token 直接换 cred
 *   node scripts/skland-login.mjs --verify --uid 471143542   # 换完立刻验证能否读战绩
 *
 * 注意：cred 等价于账号钥匙（长效），请勿提交进仓库、勿上传到任何服务端。
 */

import { createHash, createHmac, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const AS = "https://as.hypergryph.com";
const ZONAI = "https://zonai.skland.com";

/** 森空岛应用（官方 SDK 公开返回的 appCode） */
const APP_CODE = "4ca99fa6b56cc2ba";
/** 明日方舟官网用的 appCode，仅用于官网侧接口 */
const APP_CODE_AK = "7318def77669979d";

const UA_DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";
const UA_MOBILE =
  "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36";

function argOf(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const OUT = String(argOf("out", join(ROOT, ".workbuddy", "skland-cred.txt")));
const UID = argOf("uid", process.env.SKLAND_UID);
const VERIFY = hasFlag("verify");
const GIVEN_TOKEN = argOf("token", null);
const POLL_MS = Number(argOf("poll", 2000));
const TIMEOUT_MS = Number(argOf("timeout", 300000));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function postJson(url, body, headers = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": UA_DESKTOP, ...headers },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { status: res.status, json };
}

/* ---------------- ① 生成扫码 ---------------- */
async function genScan() {
  const { status, json } = await postJson(`${AS}/general/v1/gen_scan/login`, { appCode: APP_CODE });
  const data = json?.data ?? {};
  if (!data.scanId) throw new Error(`生成二维码失败 HTTP ${status}: ${JSON.stringify(json).slice(0, 200)}`);
  return { scanId: data.scanId, scanUrl: data.scanUrl ?? `hypergryph://scan_login?scanId=${data.scanId}` };
}

/** 用 Python 的 qrcode 画图；没有就只给链接 */
function renderQr(scanUrl, pngPath) {
  try {
    mkdirSync(dirname(pngPath), { recursive: true });
    execFileSync(
      "python",
      ["-c", `import qrcode; qrcode.make(${JSON.stringify(scanUrl)}).save(${JSON.stringify(pngPath)})`],
      { stdio: "ignore" }
    );
    return true;
  } catch {
    return false;
  }
}

/* ---------------- ② 轮询扫码结果 ---------------- */
async function pollScanCode(scanId) {
  const startedAt = Date.now();
  let last = "";
  while (Date.now() - startedAt < TIMEOUT_MS) {
    await sleep(POLL_MS);
    let json;
    try {
      const res = await fetch(`${AS}/general/v1/scan_status?scanId=${scanId}`, {
        headers: { "user-agent": UA_DESKTOP },
      });
      json = await res.json();
    } catch {
      continue;
    }
    const data = json?.data ?? {};
    const desc = JSON.stringify(data).slice(0, 120);
    if (desc !== last) {
      process.stdout.write(`  等待扫描… ${desc}\n`);
      last = desc;
    }
    if (data.scanCode) return data.scanCode;
    if (data.status === 2 || data.status === -1) throw new Error("二维码已失效");
  }
  throw new Error("等待超时，二维码已过期");
}

/* ---------------- ③ scanCode → token ---------------- */
async function tokenByScanCode(scanCode) {
  const { json } = await postJson(`${AS}/user/auth/v1/token_by_scan_code`, { scanCode });
  const token = json?.data?.token;
  if (!token) throw new Error(`换取 token 失败: ${JSON.stringify(json).slice(0, 200)}`);
  return token;
}

/* ---------------- ④ token → code ---------------- */
async function grantCode(token) {
  const { json } = await postJson(
    `${AS}/user/oauth2/v2/grant`,
    { appCode: APP_CODE, type: 0, token },
    { "user-agent": UA_MOBILE }
  );
  const code = json?.data?.code;
  if (!code) throw new Error(`换取 code 失败: ${JSON.stringify(json).slice(0, 200)}`);
  return code;
}

/* ---------------- ⑤ code → cred ---------------- */
async function codeToCred(code) {
  const ts = String(Math.floor(Date.now() / 1000));
  const res = await fetch(`${ZONAI}/web/v1/user/auth/generate_cred_by_code`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": UA_DESKTOP,
      referer: "https://www.skland.com/",
      origin: "https://www.skland.com",
      dId: randomBytes(16).toString("hex"),
      platform: "3",
      timestamp: ts,
      vName: "1.0.0",
    },
    body: JSON.stringify({ kind: 1, code }),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  if (res.status === 405) throw new Error("当前出口 IP 被限制换取 cred（405），请换网络或直接用 cred 登录");
  const cred = json?.data?.cred;
  if (!cred) throw new Error(`换取 cred 失败 HTTP ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
  return cred;
}

/* ---------------- 可选：验证 cred 能否读数据 ---------------- */
function sign(path, query, ts, token) {
  const msg = path + query + ts + JSON.stringify({ platform: "3", timestamp: ts, dId: "", vName: "1.0.0" });
  return createHash("md5").update(createHmac("sha256", token).update(msg).digest("hex")).digest("hex");
}
function credHeaders(cred, ts, extra = {}) {
  return {
    cred,
    platform: "3",
    vname: "1.0.0",
    timestamp: String(ts),
    "content-type": "application/json",
    origin: "https://act.skland.com",
    referer: "https://act.skland.com/",
    "x-requested-with": "com.hypergryph.skland",
    "user-agent": UA_MOBILE,
    ...extra,
  };
}

async function verifyCred(cred, uid) {
  if (!uid) {
    console.log("  （未提供 --uid，跳过验证）");
    return;
  }
  const ts0 = String(Math.floor(Date.now() / 1000));
  const ref = await fetch(`${ZONAI}/web/v1/auth/refresh`, { headers: credHeaders(cred, ts0) });
  const ztoken = (await ref.json())?.data?.token;
  if (!ztoken) {
    console.log("  ✗ refresh 未返回 token");
    return;
  }
  const path = "/api/ms/game/arknights/garrison/info";
  const query = `uid=${uid}&activityId=act3autochess`;
  const ts = String(Math.floor(Date.now() / 1000));
  const r = await fetch(`${ZONAI}${path}?${query}`, {
    headers: credHeaders(cred, ts, { sign: sign(path, query, ts, ztoken), "x-transformed": "base64" }),
  });
  const j = await r.json();
  if (j.code !== 0) {
    console.log(`  ✗ 战绩接口返回 ${j.code}: ${j.message}`);
    return;
  }
  const payload = JSON.parse(Buffer.from(j.data.content, "base64").toString("utf8"));
  const n = payload.history?.records?.length ?? 0;
  console.log(`  ✓ 可读战绩：${n} 局，生涯多人 ${payload.career?.totalMultiBattleCnt ?? "?"} 场`);
}

/* ---------------- 主流程 ---------------- */
let token = typeof GIVEN_TOKEN === "string" ? GIVEN_TOKEN.trim() : null;

if (!token) {
  console.log("① 生成扫码…");
  const { scanId, scanUrl } = await genScan();
  console.log(`   scanId: ${scanId}`);
  console.log(`   链接  : ${scanUrl}`);

  const png = join(ROOT, ".workbuddy", "skland-qr.png");
  if (renderQr(scanUrl, png)) {
    console.log(`   二维码: ${png}  ← 用森空岛 App 扫描，5 分钟内有效`);
  } else {
    console.log("   （未找到 qrcode 库，请直接在手机浏览器打开上面的链接）");
  }

  console.log("② 等待手机确认…");
  const scanCode = await pollScanCode(scanId);
  console.log("   已确认，换取 token…");
  token = await tokenByScanCode(scanCode);
}

console.log("③ token → code");
const code = await grantCode(token);
console.log("④ code → cred");
const cred = await codeToCred(code);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, cred, "utf8");
console.log(`\n✅ cred 已写入 ${OUT}（长度 ${cred.length}）`);

if (VERIFY) {
  console.log("⑤ 验证 cred…");
  await verifyCred(cred, UID);
}

console.log("\n下一步：node scripts/fetch-garrison-records.mjs --uid <游戏UID>");
