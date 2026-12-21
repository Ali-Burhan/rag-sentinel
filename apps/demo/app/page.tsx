"use client";

import { useState } from "react";
import { DEMO_SUBJECTS } from "@/lib/subjects";

type Sensitivity = "public" | "internal" | "confidential" | "restricted";

interface AllowedResult {
  id: string;
  title: string;
  content: string;
  sensitivity?: Sensitivity;
  score?: number;
}

interface BlockedResult {
  id: string;
  title: string;
  sensitivity?: Sensitivity;
}

interface SearchResponse {
  allowed: AllowedResult[];
  blocked: BlockedResult[];
  mixedSensitivity: boolean;
}

const SAMPLE_QUERIES = [
  "remote work policy",
  "compensation bands for engineering",
  "how do I rotate production credentials",
  "engineering onboarding",
];

const SENSITIVITY_STYLES: Record<Sensitivity, string> = {
  public: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  internal: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  confidential: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  restricted: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

function SensitivityBadge({ level }: { level?: Sensitivity }) {
  const value = level ?? "public";
  return (
    <span className={`rounded-full border px-2 py-0.5 text-xs font-medium uppercase tracking-wide ${SENSITIVITY_STYLES[value]}`}>
      {value}
    </span>
  );
}

export default function Home() {
  const [subjectId, setSubjectId] = useState(DEMO_SUBJECTS[0].id);
  const [query, setQuery] = useState(SAMPLE_QUERIES[0]);
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runSearch(nextQuery: string, nextSubjectId: string) {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectId: nextSubjectId, query: nextQuery }),
      });
      if (!response.ok) {
        throw new Error(`Request failed: ${response.status}`);
      }
      setResult((await response.json()) as SearchResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <p className="text-sm font-medium uppercase tracking-wide text-slate-400">rag-sentinel demo</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-50 sm:text-3xl">Acme Wiki</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-400">
          One `wiki_pages` table, two tenants, four sensitivity levels. Switch identities below and run the same
          query — the rows that come back (and the ones openly withheld) are enforced by Postgres Row-Level
          Security plus rag-sentinel&apos;s sensitivity guard, not by filtering in this page.
        </p>
      </header>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold text-slate-300">Logged in as</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {DEMO_SUBJECTS.map((subject) => (
            <button
              key={subject.id}
              type="button"
              onClick={() => {
                setSubjectId(subject.id);
                if (result) void runSearch(query, subject.id);
              }}
              className={`rounded-lg border p-3 text-left text-sm transition ${
                subjectId === subject.id
                  ? "border-sky-400 bg-sky-500/10 text-slate-50"
                  : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700"
              }`}
            >
              <div className="font-medium">{subject.label}</div>
              <div className="mt-1 text-xs text-slate-400">{subject.description}</div>
            </button>
          ))}
        </div>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold text-slate-300">Query</h2>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch(query, subjectId);
          }}
        >
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ask the wiki something..."
            className="flex-1 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            {loading ? "Searching..." : "Search"}
          </button>
        </form>
        <div className="mt-2 flex flex-wrap gap-2">
          {SAMPLE_QUERIES.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setQuery(sample);
                void runSearch(sample, subjectId);
              }}
              className="rounded-full border border-slate-800 px-3 py-1 text-xs text-slate-400 hover:border-slate-600 hover:text-slate-200"
            >
              {sample}
            </button>
          ))}
        </div>
      </section>

      {error && <p className="mb-6 text-sm text-rose-400">{error}</p>}

      {result && (
        <section className="space-y-6">
          {result.mixedSensitivity && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              This answer&apos;s context spans more than one sensitivity level for this subject — rag-sentinel flags
              that as a signal, it&apos;s not blocked on its own.
            </p>
          )}

          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-300">
              Returned to the model ({result.allowed.length})
            </h3>
            {result.allowed.length === 0 && (
              <p className="text-sm text-slate-500">Nothing matched for this subject.</p>
            )}
            <ul className="space-y-2">
              {result.allowed.map((chunk) => (
                <li key={chunk.id} className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-100">{chunk.title}</span>
                    <SensitivityBadge level={chunk.sensitivity} />
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{chunk.content}</p>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-300">
              Withheld from this subject ({result.blocked.length})
            </h3>
            {result.blocked.length === 0 && (
              <p className="text-sm text-slate-500">Nothing was withheld — everything matching was in scope.</p>
            )}
            <ul className="space-y-2">
              {result.blocked.map((chunk) => (
                <li
                  key={chunk.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-800 bg-slate-900/20 p-3 text-slate-500"
                >
                  <span className="text-sm">🔒 {chunk.title}</span>
                  <SensitivityBadge level={chunk.sensitivity} />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-600">
              Content for withheld pages is never sent to this page — only the title and sensitivity label, so you
              can see what was blocked without the demo itself leaking it.
            </p>
          </div>
        </section>
      )}
    </main>
  );
}
