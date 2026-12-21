import { test } from "node:test";
import assert from "node:assert/strict";
import { applySensitivityGuard } from "../../src/guard.js";
import type { Chunk, Subject } from "../../src/types.js";

function chunk(id: string, sensitivity?: Chunk["sensitivity"]): Chunk {
  return { id, content: `content ${id}`, metadata: {}, sensitivity };
}

test("blocks chunks above the subject's clearance", () => {
  const subject: Subject = { id: "u1", roles: [], clearance: "internal" };
  const chunks = [chunk("1", "public"), chunk("2", "internal"), chunk("3", "confidential"), chunk("4", "restricted")];

  const result = applySensitivityGuard(chunks, subject);

  assert.deepEqual(result.allowed.map((c) => c.id), ["1", "2"]);
  assert.deepEqual(result.blocked.map((c) => c.id), ["3", "4"]);
});

test("treats chunks with no sensitivity label as public", () => {
  const subject: Subject = { id: "u1", roles: [] };
  const result = applySensitivityGuard([chunk("1", undefined)], subject);
  assert.deepEqual(result.allowed.map((c) => c.id), ["1"]);
  assert.equal(result.blocked.length, 0);
});

test("defaults subject clearance to public when omitted", () => {
  const subject: Subject = { id: "u1", roles: [] };
  const result = applySensitivityGuard([chunk("1", "internal")], subject);
  assert.equal(result.allowed.length, 0);
  assert.deepEqual(result.blocked.map((c) => c.id), ["1"]);
});

test("flags mixedSensitivity when the allowed set spans more than one level", () => {
  const subject: Subject = { id: "u1", roles: [], clearance: "confidential" };
  const result = applySensitivityGuard([chunk("1", "public"), chunk("2", "confidential")], subject);
  assert.equal(result.mixedSensitivity, true);
});

test("mixedSensitivity is false when every allowed chunk shares one level", () => {
  const subject: Subject = { id: "u1", roles: [], clearance: "confidential" };
  const result = applySensitivityGuard([chunk("1", "public"), chunk("2", "public")], subject);
  assert.equal(result.mixedSensitivity, false);
});

test("allows everything for a restricted-clearance subject", () => {
  const subject: Subject = { id: "u1", roles: [], clearance: "restricted" };
  const chunks = [chunk("1", "public"), chunk("2", "internal"), chunk("3", "confidential"), chunk("4", "restricted")];
  const result = applySensitivityGuard(chunks, subject);
  assert.equal(result.allowed.length, 4);
  assert.equal(result.blocked.length, 0);
});
