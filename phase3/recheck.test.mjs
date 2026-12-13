// node --test phase3/recheck.test.mjs  (r35a: the confirmation re-run's decision; no IDE, nothing is built)
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { recheckVerdict, secondEntry } from "./recheck-lib.mjs";

const dies = { kind: "dies", exit: 1 };
const mm = (t) => ({ kind: "mismatch", findings: [t] });
const fail = (entry) => ({ state: "fail", entry });

describe("recheckVerdict", () => {
  it("the same failure again is confirmed", () => {
    assert.equal(recheckVerdict(mm("x"), fail(mm("x")), null), "confirmed");
    assert.equal(recheckVerdict(dies, fail({ exit: 1, kind: "dies" }), null), "confirmed"); // key order does not matter
  });
  it("a pass is flaky", () => {
    assert.equal(recheckVerdict(mm("x"), { state: "matched" }, null), "flaky");
    assert.equal(recheckVerdict(dies, { state: "matched" }, mm("old")), "flaky");
  });
  it("a second failure equal to the baseline's entry is flaky", () => {
    assert.equal(recheckVerdict(dies, fail(mm("old")), mm("old")), "flaky");
  });
  it("another failure is different, and stays new", () => {
    assert.equal(recheckVerdict(mm("x"), fail(mm("y")), null), "different");
    assert.equal(recheckVerdict(mm("x"), fail(dies), mm("old")), "different");
  });
  it("a first failure that equals neither the baseline nor the second, with the second equal to the first, is confirmed", () => {
    assert.equal(recheckVerdict(mm("x"), fail(mm("x")), mm("old")), "confirmed");
  });
  it("a re-run that did not judge the sample is different", () => {
    assert.equal(recheckVerdict(mm("x"), { state: "notRun" }, null), "different");
    assert.equal(recheckVerdict(mm("x"), undefined, null), "different");
  });
});

describe("secondEntry", () => {
  it("names a pass, a failure and a sample not judged", () => {
    assert.deepEqual(secondEntry({ state: "matched" }), { kind: "matched" });
    assert.deepEqual(secondEntry(fail(dies)), dies);
    assert.deepEqual(secondEntry({ state: "notRun" }), { kind: "notJudged", state: "notRun" });
  });
});
