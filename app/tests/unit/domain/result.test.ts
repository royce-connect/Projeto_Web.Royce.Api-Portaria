/** T017: Result (erros esperados como valores; constituição, princípio III). */
import { describe, expect, test } from "bun:test";
import { err, flatMap, isErr, isOk, map, mapErr, ok, unwrapOr } from "../../../src/domain/result.ts";

describe("Result", () => {
  test("ok_e_err_carregam_o_valor_e_o_erro", () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err("x")).toEqual({ ok: false, error: "x" });
    expect(isOk(ok(1))).toBe(true);
    expect(isErr(err("x"))).toBe(true);
  });

  test("map_so_transforma_ok", () => {
    expect(map(ok(2), (n) => n * 3)).toEqual(ok(6));
    expect(map(err<string>("e"), (n: number) => n * 3)).toEqual(err("e"));
  });

  test("flatMap_encadeia_e_para_no_primeiro_erro", () => {
    const metade = (n: number) => (n % 2 === 0 ? ok(n / 2) : err(`ímpar: ${n}`));
    expect(flatMap(ok(8), metade)).toEqual(ok(4));
    expect(flatMap(ok(3), metade)).toEqual(err("ímpar: 3"));
    expect(flatMap(err<string>("antes"), metade)).toEqual(err("antes"));
  });

  test("mapErr_so_transforma_err", () => {
    expect(mapErr(err("e"), (e) => e.toUpperCase())).toEqual(err("E"));
    expect(mapErr(ok(1), (e: string) => e.toUpperCase())).toEqual(ok(1));
  });

  test("unwrapOr_devolve_padrao_em_erro", () => {
    expect(unwrapOr(ok(1), 0)).toBe(1);
    expect(unwrapOr(err("e"), 0)).toBe(0);
  });
});
