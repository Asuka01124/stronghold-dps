#!/usr/bin/env node
/**
 * 拉取《明日方舟》卫戍协议（act3autochess）的逐局战绩。
 *
 * 数据来源：森空岛 H5 战绩页使用的内部接口
 *   GET https://zonai.skland.com/api/ms/game/arknights/garrison/info?uid=<游戏UID>&activityId=<活动ID>
 * 该接口要求 sign 头，算法为 md5(hmac_sha256(message, token))，
 * token 来自 GET /web/v1/auth/refresh（同一 CRED 下稳定）。
 *
 * 用法：
 *   1) 把森空岛的 cred 放进 .workbuddy/skland-cred.txt（单行），或设置环境变量 SKLAND_CRED
 *   2) node scripts/fetch-garrison-records.mjs --uid <游戏UID> [--activity act3autochess]
 */

import { createHmac, createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "https://zonai.skland.com";

function argOf(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function readCred() {
  if (process.env.SKLAND_CRED) return process.env.SKLAND_CRED.trim();
  const p = join(ROOT, ".workbuddy", "skland-cred.txt");
  if (existsSync(p)) return readFileSync(p, "utf8").trim();
  throw new Error("缺少 cred：请写入 .workbuddy/skland-cred.txt 或设置 SKLAND_CRED");
}

const UID = argOf("uid", process.env.SKLAND_UID?.trim());
const ACTIVITY = argOf("activity", "act3autochess");
if (!UID || !/^\d+$/.test(UID)) throw new Error("请用 --uid 或 SKLAND_UID 提供游戏 UID");
if (!/^[a-zA-Z0-9_-]+$/.test(ACTIVITY)) throw new Error("活动 ID 只能包含字母、数字、下划线和连字符");
const CRED = readCred();

async function getJson(url, headers) {
  const res = await fetch(url, { headers });
  const text = await res.text();
  if (!res.ok && !text.startsWith("{")) {
    throw new Error(`HTTP ${res.status} ${url}\n${text.slice(0, 200)}`);
  }
  return { status: res.status, json: JSON.parse(text) };
}

function sign(path, query, ts, token, dId = "", vName = "1.0.0", platform = "3") {
  let msg = path + (query ?? "") + ts;
  msg += JSON.stringify({ platform, timestamp: ts, dId, vName });
  const inner = createHmac("sha256", token).update(msg).digest("hex");
  return createHash("md5").update(inner).digest("hex");
}

function baseHeaders(ts, extra = {}) {
  return {
    cred: CRED,
    platform: "3",
    vname: "1.0.0",
    timestamp: ts,
    "content-type": "application/json",
    origin: "https://act.skland.com",
    referer: "https://act.skland.com/",
    "x-requested-with": "com.hypergryph.skland",
    "user-agent":
      "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36",
    ...extra,
  };
}

async function refreshToken(ts) {
  const { json } = await getJson(`${HOST}/web/v1/auth/refresh`, baseHeaders(ts));
  if (json.code !== 0) throw new Error(`token 获取失败: ${json.code} ${json.message}`);
  return json.data.token;
}

const ts = String(Math.floor(Date.now() / 1000));
const token = await refreshToken(ts);

const path = "/api/ms/game/arknights/garrison/info";
const query = `uid=${UID}&activityId=${ACTIVITY}`;
const headers = baseHeaders(ts, {
  sign: sign(path, query, ts, token),
  "x-transformed": "base64",
});

const { json } = await getJson(`${HOST}${path}?${query}`, headers);
if (json.code !== 0) throw new Error(`接口返回 ${json.code}: ${json.message}`);

const envelope = json.data;
const payload = JSON.parse(Buffer.from(envelope.content, "base64").toString("utf8"));

// ---- 落盘：原始 + 归一化 ----
const outDir = join(ROOT, "data-snapshots", "garrison");
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const rawPath = join(outDir, `garrison-${ACTIVITY}-${stamp}.json`);
writeFileSync(rawPath, JSON.stringify(payload, null, 2), "utf8");

const records = (payload.history?.records ?? []).map((r) => ({
  id: r.id,
  startedAt: new Date(Number(r.gameStartTs) * 1000).toISOString(),
  endedAt: new Date(Number(r.gameEndTs) * 1000).toISOString(),
  mode: r.mode,
  modeType: r.modeType,
  difficulty: r.modeDifficulty,
  round: r.passRound,
  cleared: r.completeState === 1,
  teamComplete: r.teamComplete === 1,
  kills: r.killCnt,
  coinCost: r.coinCost,
  trophyBefore: r.trophyBefore,
  trophyAfter: r.trophyAfter,
  bandId: r.bandId,
  versionId: r.versionId,
  bonds: (r.bondInfo ?? []).map((b) => ({ id: b.bondId, layer: b.layer, active: b.activate === 1 })),
  squad: (r.chessSquad ?? []).map((c) => ({
    charId: c.charId ?? c.chessInfo?.charId,
    name: c.chessInfo?.charName,
    profession: c.chessInfo?.charProfession,
    subProfession: c.chessInfo?.charSubProfession,
    chessLevel: c.chessInfo?.chessLevel,
    charLevel: c.chessInfo?.charLevel,
    evolvePhase: c.chessInfo?.evolvePhase,
    mergeLevel: c.mergeLevel,
    moduleId: c.moduleId,
    skillId: c.skillId,
    equips: (c.equips ?? []).map((e) => e.equipId),
  })),
}));

const careerCounts = [payload.career?.totalMultiBattleCnt, payload.career?.totalSingleBattleCnt];
const historyCoverage = {
  scope: "single-response",
  returnedRecords: records.length,
  careerTotalBattles: careerCounts.every(count => Number.isSafeInteger(count) && count >= 0)
    ? careerCounts[0] + careerCounts[1]
    : null,
};

const normPath = join(outDir, `records-${ACTIVITY}.json`);
writeFileSync(
  normPath,
  JSON.stringify({ uid: UID, activityId: ACTIVITY, fetchedAt: new Date().toISOString(), career: payload.career, historyCoverage, records }, null, 2),
  "utf8"
);

// CSV：每局一行，干员压成一列
const cols = ["startedAt", "mode", "difficulty", "round", "cleared", "kills", "coinCost", "trophyAfter", "squad"];
const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const csv = [cols.join(",")]
  .concat(
    records.map((r) =>
      [
        r.startedAt,
        r.mode,
        r.difficulty,
        r.round,
        r.cleared ? 1 : 0,
        r.kills,
        r.coinCost,
        r.trophyAfter,
        r.squad.map((s) => `${s.name}(${s.chessLevel}/${s.charLevel})`).join(" "),
      ]
        .map(esc)
        .join(",")
    )
  )
  .join("\n");
const csvPath = join(outDir, `records-${ACTIVITY}.csv`);
writeFileSync(csvPath, "\ufeff" + csv, "utf8");

console.log(`接口本次返回 ${historyCoverage.returnedRecords} 局`);
console.log(`生涯累计 ${historyCoverage.careerTotalBattles ?? "未知"}${historyCoverage.careerTotalBattles === null ? "" : " 局"}`);
console.log(`原始: ${rawPath}`);
console.log(`归一化: ${normPath}`);
console.log(`CSV: ${csvPath}`);
