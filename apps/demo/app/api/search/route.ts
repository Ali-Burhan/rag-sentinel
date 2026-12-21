import { NextResponse } from "next/server";
import { embed } from "@/lib/embed";
import { findSubject } from "@/lib/subjects";
import { getDemoRetriever } from "@/lib/retriever";

export async function POST(request: Request) {
  const body = (await request.json()) as { subjectId?: string; query?: string };
  const { subjectId, query } = body;

  if (!subjectId || !query) {
    return NextResponse.json({ error: "subjectId and query are required" }, { status: 400 });
  }

  let subject;
  try {
    subject = findSubject(subjectId);
  } catch {
    return NextResponse.json({ error: "unknown subjectId" }, { status: 400 });
  }

  const retriever = getDemoRetriever();
  const result = await retriever.retrieve(subject, {
    text: query,
    embedding: embed(query),
    topK: 8,
  });

  return NextResponse.json({
    allowed: result.chunks.map((chunk) => ({
      id: chunk.id,
      title: (chunk.metadata as { title?: string }).title ?? chunk.id,
      content: chunk.content,
      sensitivity: chunk.sensitivity,
      score: chunk.score,
    })),
    // Content is intentionally omitted for blocked chunks — the demo never ships
    // withheld content to the client, only enough metadata to show what was withheld.
    blocked: result.blocked.map((chunk) => ({
      id: chunk.id,
      title: (chunk.metadata as { title?: string }).title ?? chunk.id,
      sensitivity: chunk.sensitivity,
    })),
    mixedSensitivity: result.mixedSensitivity,
  });
}
