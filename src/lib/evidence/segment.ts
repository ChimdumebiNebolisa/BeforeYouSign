import { createHash } from "node:crypto";

import type { ExtractedTextPage } from "@/lib/pdf/extract-text";
import type { EvidenceChunk } from "@/lib/evidence/types";

const MAX_CHUNK_CHARS = 800;

function hashChunkId(documentId: string, page: number, start: number, end: number): string {
  const payload = `${documentId}:${page}:${start}:${end}`;
  return `ev-${createHash("sha256").update(payload).digest("hex").slice(0, 12)}`;
}

function splitParagraphs(text: string): string[] {
  return text
    // Intake collapses blank lines. Retain boundaries after complete sentences.
    .split(/\n{2,}|(?<=[.!?])\n|(?<=\))\n(?=[a-z]\.\s)/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

function splitLongParagraph(paragraph: string): string[] {
  if (paragraph.length <= MAX_CHUNK_CHARS) return [paragraph];
  // Split before the separator so joining sentences preserves the source offsets.
  const sentences = paragraph.split(/(?<=[.!?])(?=\s)/);
  const out: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    const next = current + sentence;
    if (next.length > MAX_CHUNK_CHARS && current) {
      out.push(current);
      current = sentence.trimStart();
    } else {
      current = next;
    }
  }
  if (current) out.push(current);
  return out;
}

export function segmentDocument(
  documentId: string,
  pages: ExtractedTextPage[],
): EvidenceChunk[] {
  const chunks: EvidenceChunk[] = [];
  let ordinal = 0;

  for (const page of pages) {
    // Skip printed form headers without moving the source offsets.
    const header = page.text.match(/^(?:OMB Control No\.[^\n]*\n\(exp\.[^\n]*\)\n|Previous editions are obsolete )?Page \d+ of \d+ form [^\n]+\n(?:\(\d{1,2}\/\d{4}\)\n)?/i);
    let searchFrom = header?.[0].length ?? 0;
    const paragraphs = splitParagraphs(page.text.slice(searchFrom));
    for (const paragraph of paragraphs) {
      for (const segment of splitLongParagraph(paragraph)) {
        // Search forward from the previous match so repeated clauses receive
        // their own offsets and stable IDs instead of all pointing at the first
        // occurrence on the page.
        const startIndex = page.text.indexOf(segment, searchFrom);
        if (startIndex < 0) continue;
        const endIndex = startIndex + segment.length;
        searchFrom = endIndex;
        chunks.push({
          id: hashChunkId(documentId, page.page, startIndex, endIndex),
          page: page.page,
          startIndex,
          endIndex,
          text: segment,
          ordinal: ordinal++,
        });
      }
    }
  }

  return chunks;
}

export function findChunkForSpan(
  chunks: EvidenceChunk[],
  page: number,
  startIndex: number,
  endIndex: number,
): EvidenceChunk | null {
  return (
    chunks.find(
      (chunk) =>
        chunk.page === page &&
        chunk.startIndex <= startIndex &&
        chunk.endIndex >= endIndex,
    ) ?? null
  );
}

export function resolveQuoteToChunk(
  chunks: EvidenceChunk[],
  page: number,
  quote: string,
): EvidenceChunk | null {
  const pageChunks = chunks.filter((c) => c.page === page);
  const trimmed = quote.trim();
  if (!trimmed) return null;

  for (const chunk of pageChunks) {
    if (chunk.text.includes(trimmed)) return chunk;
  }

  const collapsed = trimmed.replace(/\s+/g, " ");
  if (collapsed.length < 20) return null;

  for (const chunk of pageChunks) {
    if (chunk.text.replace(/\s+/g, " ").includes(collapsed)) return chunk;
  }

  return null;
}
