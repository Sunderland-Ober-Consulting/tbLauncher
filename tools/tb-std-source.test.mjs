// node --test tools/tb-std-source.test.mjs
// tb-std.js with the docs repo's modules in its SHARED (contract 52), run in Node on a tb whose cdp hands out PNGs made
// here: the text tb-std-source.mjs makes, the modules' loading from data: URLs, and captureScreenshot's stable and want
// (plan/PLAN-tb-std-shared.md). The runner's page is checked by the webview-ide job (ck-boot, the pictures).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { describe, test } from "node:test";
import { DOCS_LIB, TB_STD, jsonQuote, runnerText, sharedModules, tbStdSource, withShared } from "./tb-std-source.mjs";

const { encodePng } = await import(pathToFileURL(`${DOCS_LIB}png.mjs`).href);

// a w x h picture of one grey, with pixel 0 set to `first`
const picture = (grey, first = grey, w = 8, h = 8) => {
  const rgba = new Uint8Array(w * h * 4).fill(grey);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  rgba.fill(first, 0, 3);
  return encodePng({ width: w, height: h, rgba }).toString("base64");
};
const A = picture(100);
const A_NEAR = picture(100, 105); // one pixel 5 levels off, in the rim band: within the noise rule
const B = picture(200); // far from A everywhere
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// tb-std.js on a tb whose Page.captureScreenshot gives shot(i) for the i-th capture, each after 15 ms
function host(shot) {
  const calls = [];
  const logs = [];
  const tb = {
    cdp: async (method) => {
      assert.equal(method, "Page.captureScreenshot");
      await sleep(15);
      calls.push(method);
      return { data: shot(calls.length - 1) };
    },
    log: async (s) => logs.push(s),
    sleep,
    writeFile: async () => {},
    evaluate: async () => {
      throw new Error("no page here");
    },
  };
  new Function("tb", `${tbStdSource()}\n//# sourceURL=${pathToFileURL(TB_STD)}`)(tb);
  return { tb, calls, logs };
}
const seq = (...shots) => (i) => shots[Math.min(i, shots.length - 1)];

describe("the text", () => {
  test("jsonQuote is Fmt.JsonQuote: JSON.stringify's but for \\u00XX in upper case", () => {
    const s = 'a"b\\c\b\t\n\f\r\u{1}\u{1b}\u{7f}<é€😀';
    assert.equal(jsonQuote(s), '"a\\"b\\\\c\\b\\t\\n\\f\\r\\u0001\\u001B\u{7f}<é€😀"');
    assert.equal(JSON.parse(jsonQuote(s)), s);
    const ascii = "x\t'y'\r\n";
    assert.equal(jsonQuote(ascii), JSON.stringify(ascii));
  });

  test("runnerText is RunnerResource: CRLF made LF, no BOM, no line end at the end", () => {
    assert.equal(runnerText("\u{FEFF}a\r\nb\rc\r\n\n\n"), "a\nb\rc");
  });

  test("SHARED holds each module's text, every < written \\u003c, on the marker's line", () => {
    const std = withShared("x\n  // @SHARED@\ny");
    const [x, line, y] = std.split("\n");
    assert.deepEqual([x, y], ["x", "y"]);
    assert.ok(!line.includes("<"));
    const SHARED = new Function(`${line}\nreturn SHARED;`)();
    assert.deepEqual(Object.keys(SHARED), sharedModules());
    for (const n of sharedModules()) assert.equal(SHARED[n], runnerText(readFileSync(`${DOCS_LIB}${n}`, "utf8")));
  });

  test("a marker missing or twice is an error", () => {
    assert.throws(() => withShared("x"), /0 lines "\/\/ @SHARED@"/);
    assert.throws(() => withShared("// @SHARED@\n// @SHARED@"), /2 lines/);
  });

  test("SHARED_MODULES names every module they import relatively", () => {
    const names = new Set(sharedModules());
    for (const n of names)
      for (const m of readFileSync(`${DOCS_LIB}${n}`, "utf8").matchAll(/\bfrom\s*["']\.\/([\w.-]+\.mjs)["']/g))
        assert.ok(names.has(m[1]), `${n} imports ${m[1]}, which SHARED_MODULES does not name`);
  });

  test("tb-std.js has the marker once", () => {
    assert.match(tbStdSource(), /^const SHARED = \{/m);
  });
});

describe("captureScreenshot", { concurrency: true }, () => {
  test("no stable, no want: one capture, and no module loaded", async () => {
    const { tb, calls } = host(seq(A));
    assert.equal(await tb.page.captureScreenshot(), A);
    assert.equal(calls.length, 1);
  });

  test("stable: the first of two in a row that are equal", async () => {
    const { tb, calls, logs } = host(seq(B, A, A, B));
    assert.equal(await tb.page.captureScreenshot({ stable: true }), A);
    assert.equal(calls.length, 3);
    assert.deepEqual(logs, []);
  });

  test("stable: no two equal, two within noise: the later of the last such two, logged", async () => {
    const { tb, logs } = host((i) => (i % 2 ? A_NEAR : A));
    const got = await tb.page.captureScreenshot({ stable: true });
    assert.ok(got === A || got === A_NEAR);
    assert.equal(logs.length, 1);
    assert.match(logs[0], /^tb\.page\.captureScreenshot: settled by noise: no two captures in a row were equal in \d+ ms$/);
  });

  test("stable: no two equal nor within noise: the error it always gave", async () => {
    const { tb } = host((i) => (i % 2 ? B : A));
    await assert.rejects(tb.page.captureScreenshot({ stable: true }), {
      message: "tb.page.captureScreenshot: the page kept changing: no two captures in a row were equal, nor within a capture's noise",
    });
  });

  test("want: a capture equal to it, at once", async () => {
    const { tb, calls } = host(seq(A));
    assert.equal(await tb.page.captureScreenshot({ want: A }), A);
    assert.equal(calls.length, 1);
  });

  test("want: two in a row equal and within its noise, at once", async () => {
    const { tb, calls } = host(seq(B, A_NEAR, A_NEAR));
    assert.equal(await tb.page.captureScreenshot({ want: A }), A_NEAR);
    assert.equal(calls.length, 3);
  });

  test("want: two equal but beyond its noise go on to the budget, then the last agreed", async () => {
    const { tb, calls, logs } = host(seq(B));
    const t0 = Date.now();
    assert.equal(await tb.page.captureScreenshot({ want: A }), B);
    assert.ok(Date.now() - t0 >= 5500);
    assert.ok(calls.length > 2 && calls.length < 20, `${calls.length} captures: they rest between, once two agree`);
    assert.deepEqual(logs, []);
  });

  test("want written to path, as without", async () => {
    const written = [];
    const { tb } = host(seq(A));
    tb.writeFile = async (...a) => written.push(a);
    await tb.page.captureScreenshot("x.png", { want: A });
    assert.deepEqual(written, [["x.png", A, "base64"]]);
  });

  test("want that is not base64 text is refused", async () => {
    const { tb, calls } = host(seq(A));
    await assert.rejects(tb.page.captureScreenshot({ want: new Uint8Array(1) }), /want is a PNG as base64/);
    assert.equal(calls.length, 0);
  });

  test("a want that does not decode is no picture: the captures settle as with none, at the budget", async () => {
    const { tb } = host(seq(A));
    assert.equal(await tb.page.captureScreenshot({ want: Buffer.from("not a png").toString("base64") }), A);
  });
});
