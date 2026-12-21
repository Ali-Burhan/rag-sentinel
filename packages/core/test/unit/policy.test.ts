import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clearancePredicate,
  combine,
  isWithinClearance,
  rolePredicate,
  sensitivityRank,
  tenantPredicate,
} from "../../src/policy.js";
import type { Subject } from "../../src/types.js";

test("sensitivityRank orders levels public < internal < confidential < restricted", () => {
  assert.ok(sensitivityRank("public") < sensitivityRank("internal"));
  assert.ok(sensitivityRank("internal") < sensitivityRank("confidential"));
  assert.ok(sensitivityRank("confidential") < sensitivityRank("restricted"));
});

test("isWithinClearance allows equal and lower levels, blocks higher", () => {
  assert.equal(isWithinClearance("internal", "internal"), true);
  assert.equal(isWithinClearance("public", "confidential"), true);
  assert.equal(isWithinClearance("restricted", "internal"), false);
});

test("clearancePredicate includes all levels at or below the subject's clearance", () => {
  const subject: Subject = { id: "u1", roles: [], clearance: "internal" };
  const predicate = clearancePredicate("sensitivity", subject);
  assert.equal(predicate.sql, "sensitivity = ANY($1)");
  assert.deepEqual(predicate.params, [["public", "internal"]]);
});

test("clearancePredicate defaults to public when clearance is omitted", () => {
  const subject: Subject = { id: "u1", roles: [] };
  const predicate = clearancePredicate("sensitivity", subject);
  assert.deepEqual(predicate.params, [["public"]]);
});

test("tenantPredicate throws when subject has no tenantId", () => {
  const subject: Subject = { id: "u1", roles: [] };
  assert.throws(() => tenantPredicate("tenant_id", subject), /tenantId/);
});

test("tenantPredicate binds the subject's tenant as a parameter", () => {
  const subject: Subject = { id: "u1", roles: [], tenantId: "acme" };
  const predicate = tenantPredicate("tenant_id", subject);
  assert.equal(predicate.sql, "tenant_id = $1");
  assert.deepEqual(predicate.params, ["acme"]);
});

test("rolePredicate binds the subject's roles and allows null-role rows", () => {
  const subject: Subject = { id: "u1", roles: ["admin", "editor"] };
  const predicate = rolePredicate("required_role", subject);
  assert.equal(predicate.sql, "(required_role IS NULL OR required_role = ANY($1))");
  assert.deepEqual(predicate.params, [["admin", "editor"]]);
});

test("combine renumbers placeholders across predicates without collisions", () => {
  const subject: Subject = { id: "u1", roles: ["admin"], tenantId: "acme", clearance: "internal" };
  const combined = combine(
    [
      tenantPredicate("tenant_id", subject),
      rolePredicate("required_role", subject),
      clearancePredicate("sensitivity", subject),
    ],
    "AND",
  );

  assert.equal(
    combined.sql,
    "(tenant_id = $1) AND ((required_role IS NULL OR required_role = ANY($2))) AND (sensitivity = ANY($3))",
  );
  assert.deepEqual(combined.params, ["acme", ["admin"], ["public", "internal"]]);
});

test("combine with OR joins clauses disjunctively", () => {
  const subject: Subject = { id: "u1", roles: ["admin"], tenantId: "acme" };
  const combined = combine(
    [tenantPredicate("tenant_id", subject), rolePredicate("required_role", subject)],
    "OR",
  );
  assert.ok(combined.sql.includes(" OR "));
  assert.deepEqual(combined.params, ["acme", ["admin"]]);
});
