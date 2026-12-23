import { Validator } from "@cfworker/json-schema";

const nullable = (schema: object) => ({ anyOf: [schema, { type: "null" }] });

export const SCHEMA_VERSION = "extraction-3";

/**
 * Amounts are decimal strings, never JSON numbers, so no float is created on the way in.
 * There is no field for a tax, a rate, a total set aside or an approval: a model has no way
 * to express one.
 */
export const EXTRACTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "issuer", "lines", "questions"],
  properties: {
    kind: { type: "string", enum: ["statement", "receipt", "payout"] },
    issuer: nullable({ type: "string" }),
    questions: { type: "array", items: { type: "string" } },
    lines: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["date", "description", "direction", "amount", "currency", "sourceLine"],
        properties: {
          date: nullable({ type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" }),
          description: { type: "string" },
          direction: nullable({ type: "string", enum: ["in", "out"] }),
          amount: nullable({ type: "string", pattern: "^[0-9]{1,15}(\\.[0-9]{1,4})?$" }),
          currency: nullable({ type: "string", pattern: "^[A-Z]{3}$" }),
          sourceLine: nullable({ type: "integer" }),
        },
      },
    },
  },
} as const;

const validator = new Validator(EXTRACTION_SCHEMA as never, "2020-12", false);

/** Parses and validates. Returns readable errors, which are also what the repair attempt sees. */
export function checkExtraction(text: string): { value: unknown; errors: string[] } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { value: null, errors: ["The reply is not JSON"] };
  }
  const result = validator.validate(value);
  if (result.valid) return { value, errors: [] };
  const leaves = result.errors.filter((e) => ["pattern", "enum", "type", "required", "additionalProperties"].includes(e.keyword));
  const seen = new Map<string, string>();
  for (const e of leaves) {
    // A nullable field fails twice (pattern and null). Keep the one that says something.
    if (!seen.has(e.instanceLocation) || e.keyword === "pattern") seen.set(e.instanceLocation, `${e.instanceLocation}: ${e.error}`);
  }
  return { value, errors: seen.size ? [...seen.values()] : ["The reply does not fit the schema"] };
}
