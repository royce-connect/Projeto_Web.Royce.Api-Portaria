/**
 * JSON com valores marcados (formato de tests/contract/scenarios.json e de DB_FAKE_FIXTURES):
 * {"$date": ISO} → Date, {"$buffer": base64} → Uint8Array. Recursivo; demais valores intactos.
 */
export function decodeTagged(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(decodeTagged);
  if (valor !== null && typeof valor === "object") {
    const o = valor as Record<string, unknown>;
    if (typeof o["$date"] === "string") return new Date(o["$date"]);
    if (typeof o["$buffer"] === "string") return new Uint8Array(Buffer.from(o["$buffer"], "base64"));
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, decodeTagged(v)]));
  }
  return valor;
}
