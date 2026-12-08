/** True when the API refused a record by id with 404 (nothing there) or 403 (not for this person): both show the same page, so a hidden record is not revealed. */
export const isMissing = (reason: unknown): boolean => [403, 404].includes((reason as { status?: number } | null)?.status ?? 0);
