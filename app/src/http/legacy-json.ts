/**
 * Serialização idêntica ao `res.json()` do Express no Node (T038; FR-003; research T-07):
 * Buffer/Uint8Array → {"type":"Buffer","data":[...]}, Date → ISO UTC, bigint → texto.
 * Explícito para não depender do comportamento implícito do runtime.
 */
export function legacyJsonString(valor: unknown): string {
  return JSON.stringify(valor, function substituir(this: unknown, chave: string, v: unknown) {
    // `v` de Date/Buffer já passou por toJSON; olhamos o valor original no objeto pai.
    const original = (this as Record<string, unknown>)[chave];
    if (original instanceof Uint8Array) return { type: "Buffer", data: Array.from(original) };
    if (typeof original === "bigint") return original.toString();
    return v;
  });
}
