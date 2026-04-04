import type { ZodTypeAny, output } from "zod";

/**
 * Parse a JSON string/Buffer and validate against a zod schema in one step.
 * Returns the validated data on success, or null on JSON parse failure or
 * schema validation failure.
 */
export function safeParseJson<S extends ZodTypeAny>(
  data: string | Buffer,
  schema: S,
): output<S> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(typeof data === "string" ? data : data.toString());
  } catch {
    return null;
  }
  const result = schema.safeParse(raw);
  return result.success ? result.data : null;
}
