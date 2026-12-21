import type { SensitivityLevel, SqlPredicate, Subject } from "./types.js";

const LEVEL_RANK: Record<SensitivityLevel, number> = {
  public: 0,
  internal: 1,
  confidential: 2,
  restricted: 3,
};

export function sensitivityRank(level: SensitivityLevel): number {
  return LEVEL_RANK[level];
}

export function isWithinClearance(level: SensitivityLevel, clearance: SensitivityLevel): boolean {
  return sensitivityRank(level) <= sensitivityRank(clearance);
}

/**
 * Combine several predicates into one, renumbering $n placeholders so the result
 * is safe to splice into a single parameterized query. Never combine predicates
 * with plain string concatenation — placeholder collisions silently corrupt bindings.
 */
export function combine(predicates: SqlPredicate[], joiner: "AND" | "OR" = "AND"): SqlPredicate {
  const params: unknown[] = [];
  const clauses = predicates.map((predicate) => {
    const sql = predicate.sql.replace(/\$(\d+)/g, (_match, group: string) => {
      const localIndex = Number(group) - 1;
      params.push(predicate.params[localIndex]);
      return `$${params.length}`;
    });
    return `(${sql})`;
  });
  return { sql: clauses.join(` ${joiner} `), params };
}

/** Restricts results to rows whose sensitivity column is within the subject's clearance. */
export function clearancePredicate(column: string, subject: Subject): SqlPredicate {
  const clearance = subject.clearance ?? "public";
  const allowed = (Object.keys(LEVEL_RANK) as SensitivityLevel[]).filter(
    (level) => sensitivityRank(level) <= sensitivityRank(clearance),
  );
  return { sql: `${column} = ANY($1)`, params: [allowed] };
}

/** Restricts results to rows belonging to the subject's tenant. Throws if the subject has no tenantId. */
export function tenantPredicate(column: string, subject: Subject): SqlPredicate {
  if (!subject.tenantId) {
    throw new Error("tenantPredicate requires subject.tenantId to be set");
  }
  return { sql: `${column} = $1`, params: [subject.tenantId] };
}

/** Restricts results to rows whose required-role column is null or matches one of the subject's roles. */
export function rolePredicate(column: string, subject: Subject): SqlPredicate {
  return { sql: `(${column} IS NULL OR ${column} = ANY($1))`, params: [subject.roles] };
}
