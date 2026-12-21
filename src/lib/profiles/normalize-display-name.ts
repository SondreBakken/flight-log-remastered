// The one rule for what a typed display name is stored as: a blank name becomes null. Pure and
// free of db imports so the client form can predict the stored value with the same function.
export function normalizeDisplayName(raw: string): string | null {
  return raw.trim() || null
}
