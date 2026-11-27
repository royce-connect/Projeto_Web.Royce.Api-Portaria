/** T008: cálculo de cobertura por pasta a partir do lcov (constituição: >= 95% em domain/application). */
import { describe, expect, test } from "bun:test";
import { coverageByPrefix } from "../../../scripts/coverage.ts";

const LCOV = [
  "SF:src\\domain\\a.ts",
  "LF:10",
  "LH:10",
  "end_of_record",
  "SF:src/domain/b.ts",
  "LF:10",
  "LH:8",
  "end_of_record",
  "SF:src/http/c.ts",
  "LF:100",
  "LH:0",
  "end_of_record",
].join("\n");

describe("coverageByPrefix", () => {
  test("soma_linhas_so_dos_arquivos_do_prefixo_normalizando_barras", () => {
    expect(coverageByPrefix(LCOV, "src/domain/")).toEqual({ found: 20, hit: 18, ratio: 0.9, files: 2 });
  });

  test("prefixo_sem_arquivos_retorna_razao_nula", () => {
    expect(coverageByPrefix(LCOV, "src/application/")).toEqual({ found: 0, hit: 0, ratio: null, files: 0 });
  });

  test("lcov_vazio_ou_truncado_nao_quebra", () => {
    expect(coverageByPrefix("", "src/")).toEqual({ found: 0, hit: 0, ratio: null, files: 0 });
    expect(coverageByPrefix("SF:src/x.ts\nLF:4", "src/")).toEqual({ found: 4, hit: 0, ratio: 0, files: 1 });
  });
});
