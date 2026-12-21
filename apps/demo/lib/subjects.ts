import type { Subject } from "rag-sentinel";

export interface DemoSubject extends Subject {
  label: string;
  description: string;
}

export const DEMO_SUBJECTS: DemoSubject[] = [
  {
    id: "acme-employee",
    label: "Acme — Employee",
    description: "Regular Acme staff account: internal clearance, no HR or admin roles.",
    tenantId: "acme",
    roles: ["employee"],
    clearance: "internal",
  },
  {
    id: "acme-hr-admin",
    label: "Acme — HR Admin",
    description: "Acme HR + infra admin: restricted clearance, hr and admin roles.",
    tenantId: "acme",
    roles: ["employee", "hr", "admin"],
    clearance: "restricted",
  },
  {
    id: "globex-employee",
    label: "Globex — Employee",
    description: "Globex staff account — a different tenant entirely, same wiki table.",
    tenantId: "globex",
    roles: ["employee"],
    clearance: "internal",
  },
];

export function findSubject(id: string): DemoSubject {
  const subject = DEMO_SUBJECTS.find((candidate) => candidate.id === id);
  if (!subject) {
    throw new Error(`Unknown demo subject: ${id}`);
  }
  return subject;
}
