/**
 * T019: conversão de valores de entrada (data-model.md, convenções Inteiro e Texto; D-04).
 * Técnicas: partição de equivalência e valor-limite (int32), entradas hostis.
 */
import { describe, expect, test } from "bun:test";
import { parseInt32, parseTexto, TEXTO_MAX } from "../../../src/domain/values.ts";

const invalidoInt = (campo: string) =>
  ({
    ok: false,
    error: { kind: "Validation", field: campo, message: `${campo} deve ser um número inteiro` },
  }) as const;

describe("parseInt32 (data-model.md convenção Inteiro)", () => {
  test.each([
    [0, 0],
    [-1, -1],
    [2147483647, 2147483647],
    [-2147483648, -2147483648],
    ["10", 10],
    ["-7", -7],
    [" 7 ", 7],
    ["007", 7],
  ])("aceita %p → %p", (entrada, esperado) => {
    expect(parseInt32(entrada, "Codigo")).toEqual({ ok: true, value: esperado });
  });

  test.each([[null], [undefined], [""], ["   "]])("ausente %p → null (legado mandava null)", (entrada) => {
    expect(parseInt32(entrada, "Codigo")).toEqual({ ok: true, value: null });
  });

  test.each([
    [2147483648],
    [-2147483649],
    ["2147483648"],
    [1.5],
    ["1.5"],
    ["1,5"],
    ["1e3"],
    ["abc"],
    ["0x10"],
    [Number.NaN],
    [Number.POSITIVE_INFINITY],
    [true],
    [{}],
    [["1"]],
  ])("recusa %p (D-04)", (entrada) => {
    expect(parseInt32(entrada, "Codigo")).toEqual(invalidoInt("Codigo"));
  });
});

describe("parseTexto (data-model.md convenção Texto)", () => {
  test.each([
    ["José D'Ávila", "José D'Ávila"],
    ["😀 emoji", "😀 emoji"],
    ["linha1\r\nlinha2", "linha1\r\nlinha2"],
    ["'; drop table x --", "'; drop table x --"],
    ["  com espaços  ", "  com espaços  "],
    ["", ""],
  ])("preserva %p sem alterar", (entrada, esperado) => {
    expect(parseTexto(entrada, "Condutor")).toEqual({ ok: true, value: esperado });
  });

  test("numero_e_booleano_viram_texto_como_o_driver_do_legado_fazia", () => {
    expect(parseTexto(123, "Cracha")).toEqual({ ok: true, value: "123" });
    expect(parseTexto(false, "Cracha")).toEqual({ ok: true, value: "false" });
  });

  test.each([[null], [undefined]])("ausente %p → null", (entrada) => {
    expect(parseTexto(entrada, "Placa")).toEqual({ ok: true, value: null });
  });

  test("limite_de_4000_caracteres_aceito_e_4001_recusado", () => {
    expect(TEXTO_MAX).toBe(4000);
    expect(parseTexto("a".repeat(4000), "Descricao")).toEqual({ ok: true, value: "a".repeat(4000) });
    expect(parseTexto("a".repeat(4001), "Descricao")).toEqual({
      ok: false,
      error: { kind: "Validation", field: "Descricao", message: "Descricao excede 4000 caracteres" },
    });
  });

  test("emoji_conta_como_caracteres_de_codigo_e_nao_bytes", () => {
    expect(parseTexto("😀".repeat(4000), "Descricao").ok).toBe(true);
  });

  test.each([[{}], [[]], [["a", "b"]]])("objeto ou lista %p é recusado", (entrada) => {
    expect(parseTexto(entrada, "Placa")).toEqual({
      ok: false,
      error: { kind: "Validation", field: "Placa", message: "Placa deve ser texto" },
    });
  });
});
