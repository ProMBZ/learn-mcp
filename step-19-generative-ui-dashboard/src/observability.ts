import { tracing } from "cloudflare:workers";

export type SpanAttributes = Record<string, string | number | boolean | undefined>;

const SENSITIVE_ATTRIBUTE = /(token|secret|password|email|prompt|payload|body|csv|argument|authorization|cookie|note|customer|product)/i;

function safeAttributes(attributes: SpanAttributes): SpanAttributes {
  const result: SpanAttributes = {};
  for (const [key, value] of Object.entries(attributes)) {
    if (SENSITIVE_ATTRIBUTE.test(key) || value === undefined) continue;
    if (typeof value === "string") result[key] = value.slice(0, 128);
    else if (typeof value === "number" && Number.isFinite(value)) result[key] = value;
    else if (typeof value === "boolean") result[key] = value;
  }
  return result;
}

/** Cloudflare-native span helper. Never attach raw inputs, business text or secrets. */
export async function withSpan<T>(
  name: string,
  attributes: SpanAttributes,
  operation: () => T | Promise<T>,
): Promise<T> {
  return tracing.enterSpan(name, async (span) => {
    span.setAttribute("service.name", "gearstock");
    span.setAttribute("gearstock.step", 17);
    span.setAttributes(safeAttributes(attributes));
    const startedAt = Date.now();
    try {
      const result = await operation();
      span.setAttribute("duration_ms", Date.now() - startedAt);
      span.setStatus({ code: "ok" });
      return result;
    } catch (error) {
      span.setAttribute("duration_ms", Date.now() - startedAt);
      span.setAttribute("error.type", error instanceof Error ? error.name : "unknown");
      span.setStatus({ code: "error" });
      throw error;
    }
  });
}
