export type Cursor = { at: number; id: string };
export type Page<T> = { items: T[]; nextCursor: string | null };

const MAX_ID_LENGTH = 200;

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

/** Cursor comes from the URL (untrusted input): any invalid/tampered value returns null */
export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8")
    );
    if (typeof value !== "object" || value === null) return null;

    const { at, id } = value as Record<string, unknown>;
    if (typeof at !== "number" || !Number.isInteger(at) || at < 0) return null;
    if (typeof id !== "string" || id.length === 0 || id.length > MAX_ID_LENGTH) {
      return null;
    }
    return { at, id };
  } catch {
    return null;
  }
}

/** rows contains at most pageSize + 1 records: the extra row indicates a next page */
export function paginate<T extends { id: string; createdAt: number }>(
  rows: T[],
  pageSize: number
): Page<T> {
  const hasNext = rows.length > pageSize;
  const items = hasNext ? rows.slice(0, pageSize) : rows;
  const last = items[items.length - 1];

  return {
    items,
    nextCursor:
      hasNext && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null,
  };
}

/** Keyset query parameters: send neutral defaults instead of null when no cursor is provided */
export function cursorQueryParams(cursor: Cursor | null, pageSize: number) {
  return {
    hasCursor: cursor !== null,
    at: cursor?.at ?? 0,
    id: cursor?.id ?? "",
    limit: pageSize + 1, 
  };
}
