import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const publicJs = await readFile(new URL("../../calendar.js", import.meta.url), "utf8");
const previewJs = await readFile(new URL("../scripts/preview-server.mjs", import.meta.url), "utf8");
const expectedUrl = "https://raw.githubusercontent.com/raindex9630/trpg-profile/calendar-data/trpg-profile/data/calendar.json";

test("公開カレンダーはmainの同梱JSONではなくカレンダー専用ブランチを参照する", () => {
  const prefix = publicJs.slice(0, publicJs.indexOf('    const BACKUP_DATE_SUFFIX'));
  const sandbox = { document: {} };
  runInNewContext(`${prefix}\n globalThis.dataUrl = DATA_URL; }());`, sandbox);
  const url = new URL(sandbox.dataUrl);
  assert.equal(`${url.origin}${url.pathname}`, expectedUrl);
  assert.match(url.searchParams.get("v"), /^\d+$/);
});

function previewLoader(readFileImpl, fetchImpl) {
  const start = previewJs.indexOf("async function loadCalendar()");
  const end = previewJs.indexOf("let calendar =", start);
  assert.ok(start >= 0 && end > start);
  const sandbox = { readFile: readFileImpl, fetch: fetchImpl, sourceCalendarPath: "local-calendar.json", publicCalendarUrl: expectedUrl };
  runInNewContext(`${previewJs.slice(start, end)}\n globalThis.loadCalendar = loadCalendar;`, sandbox);
  return sandbox.loadCalendar;
}

test("プレビュー用JSONがない新規チェックアウトでも専用ブランチから読み込む", async () => {
  const data = { events: [], monthly_notes: {} };
  let calls = 0;
  const loadCalendar = previewLoader(
    async () => { throw Object.assign(new Error("missing"), { code: "ENOENT" }); },
    async (input, options) => {
      calls += 1;
      assert.equal(String(input).split("?")[0], expectedUrl);
      assert.equal(options.cache, "no-store");
      return { ok: true, json: async () => data };
    },
  );
  assert.equal(await loadCalendar(), data);
  assert.equal(calls, 1);
});

test("ローカル確認用のJSONがある場合はその内容をプレビューする", async () => {
  const loadCalendar = previewLoader(
    async () => '{"events":[]}',
    async () => { assert.fail("ローカルの確認データがある場合は通信しない"); },
  );
  assert.equal(JSON.stringify(await loadCalendar()), '{"events":[]}');
});

test("プレビューの読込エラーを古いデータで隠さない", async () => {
  const brokenJson = previewLoader(async () => "{", async () => { assert.fail("不正JSONで通信しない"); });
  await assert.rejects(brokenJson(), { name: "SyntaxError" });
  const unavailable = previewLoader(
    async () => { throw Object.assign(new Error("missing"), { code: "ENOENT" }); },
    async () => ({ ok: false, status: 404 }),
  );
  await assert.rejects(unavailable(), /HTTP 404/);
});
