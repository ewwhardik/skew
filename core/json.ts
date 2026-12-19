export const JSON_LIMIT = 2 * 1024 * 1024;

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Both interchange schemas consume only integer number literals. JSON.parse
// rounds 1.000000000000000001 to 1 and discards duplicate keys. Validate syntax
// first, then scan whole string tokens (including escaped key names). Mask
// unsupported number literals as null so numeric fields reject them while
// unrelated Jaeger tags, which can legitimately be floats, remain ignorable.
export function readIntegerDocument(text: string): unknown {
  if (
    text.length > JSON_LIMIT ||
    new TextEncoder().encode(text).length > JSON_LIMIT
  )
    throw new Error("JSON exceeds 2 MiB.");
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON syntax.");
  }
  const scopes: Set<string>[] = [];
  const tokens =
    /"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const normalized = text.replace(tokens, (token) => {
    if (token === "{" || token === "[") {
      if (scopes.length >= 64)
        throw new Error("JSON nesting exceeds 64 levels.");
      scopes.push(new Set());
    } else if (token === "}" || token === "]") scopes.pop();
    else if (token.endsWith(":")) {
      const key: string = JSON.parse(token.slice(0, -1)),
        keys = scopes.at(-1)!;
      if (keys.has(key)) throw new Error("Duplicate JSON field.");
      keys.add(key);
    } else if (
      !token.startsWith('"') &&
      (token === "-0" || /[.eE]/.test(token))
    )
      return "null";
    return token;
  });
  return normalized === text ? document : JSON.parse(normalized);
}
