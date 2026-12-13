export type Parsed<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function field(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "");
}

export function firstIssue(error: { issues: readonly { message: string }[] }): string {
  return error.issues[0]?.message ?? "طلب غير صالح";
}