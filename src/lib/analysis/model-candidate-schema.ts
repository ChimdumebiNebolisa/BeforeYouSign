export const MAX_AI_EXCERPTS = 16;

export function parseModelEvidenceIds(value: unknown): string[] | null {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 1 || !("evidenceIds" in value)) {
    return null;
  }
  const { evidenceIds } = value;
  if (
    !Array.isArray(evidenceIds) ||
    evidenceIds.length > MAX_AI_EXCERPTS ||
    !evidenceIds.every((id) => typeof id === "string" && /^[a-zA-Z0-9-]{1,160}$/.test(id))
  ) {
    return null;
  }
  return evidenceIds;
}
