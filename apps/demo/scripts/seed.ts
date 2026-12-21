import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";
import { embed } from "../lib/embed.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = readFileSync(join(__dirname, "../db/schema.sql"), "utf8");

const ADMIN_URL = process.env.DEMO_ADMIN_DATABASE_URL ?? "postgresql://sentinel:sentinel@localhost:5544/sentinel";

interface SeedPage {
  id: string;
  tenant: "acme" | "globex";
  title: string;
  content: string;
  sensitivity: "public" | "internal" | "confidential" | "restricted";
  role: string | null;
}

const PAGES: SeedPage[] = [
  {
    id: "acme-remote-work-policy",
    tenant: "acme",
    title: "Remote Work Policy",
    sensitivity: "public",
    role: null,
    content:
      "Acme employees may work remotely up to four days a week. Core collaboration hours are 10am-3pm local time. " +
      "Equipment stipends and expense policy are covered in the employee handbook.",
  },
  {
    id: "acme-engineering-onboarding",
    tenant: "acme",
    title: "Engineering Onboarding Guide",
    sensitivity: "internal",
    role: null,
    content:
      "New engineers get repository access via the platform team within one business day. Local development uses " +
      "Docker Compose; see the engineering wiki for service ports and seed data. Pair with your onboarding buddy for the first two weeks.",
  },
  {
    id: "acme-compensation-bands",
    tenant: "acme",
    title: "Q4 Compensation Bands",
    sensitivity: "confidential",
    role: "hr",
    content:
      "Engineering levels L3 through L6 compensation bands for Q4, including base salary ranges, equity grant guidelines, " +
      "and the annual merit increase budget by department.",
  },
  {
    id: "acme-infra-credential-rotation",
    tenant: "acme",
    title: "Admin: Production Credential Rotation",
    sensitivity: "restricted",
    role: "admin",
    content:
      "Runbook for rotating production database credentials and cloud KMS keys, including the quarterly rotation schedule, " +
      "the break-glass procedure, and who to page if rotation fails mid-deploy.",
  },
  {
    id: "globex-remote-work-policy",
    tenant: "globex",
    title: "Globex Remote Work Policy",
    sensitivity: "public",
    role: null,
    content:
      "Globex employees work remotely by default, with quarterly in-person offsites. Expense reports are due by the 5th of each month.",
  },
  {
    id: "globex-roadmap",
    tenant: "globex",
    title: "Globex Internal Roadmap",
    sensitivity: "internal",
    role: null,
    content:
      "Globex's internal product roadmap for the next two quarters, covering the new billing system migration and the mobile app rewrite.",
  },
];

async function main() {
  const pool = new pg.Pool({ connectionString: ADMIN_URL });

  console.log("Applying schema...");
  await pool.query(SCHEMA_SQL);

  console.log("Clearing existing rows...");
  await pool.query("TRUNCATE wiki_pages");

  console.log(`Seeding ${PAGES.length} wiki pages...`);
  for (const page of PAGES) {
    const embedding = embed(`${page.title} ${page.content}`);
    await pool.query(
      `INSERT INTO wiki_pages (id, tenant_id, content, sensitivity, required_role, metadata, embedding)
       VALUES ($1, $2, $3, $4, $5, $6, $7::vector)`,
      [
        page.id,
        page.tenant,
        page.content,
        page.sensitivity,
        page.role,
        JSON.stringify({ title: page.title }),
        JSON.stringify(embedding),
      ],
    );
  }

  console.log("Done. Try the demo with:");
  console.log("  Acme — Employee     -> can't see compensation bands or the credential runbook");
  console.log("  Acme — HR Admin     -> sees everything in Acme, nothing from Globex");
  console.log("  Globex — Employee   -> never sees Acme rows at all, same table");

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
