/** T017: AppError (data-model.md AppError). */
import { describe, expect, test } from "bun:test";
import { APP_ERROR_KINDS, AppErrors, assertNever, isAppError } from "../../../src/domain/errors.ts";

describe("AppError", () => {
  test("construtores_produzem_as_formas_do_data_model", () => {
    expect(AppErrors.unauthorized("Não permitido")).toEqual({
      kind: "Unauthorized",
      message: "Não permitido",
    });
    expect(AppErrors.validation("Codigo", "deve ser um número inteiro")).toEqual({
      kind: "Validation",
      field: "Codigo",
      message: "Codigo deve ser um número inteiro",
    });
    expect(AppErrors.notFound("Documento não encontrado")).toEqual({
      kind: "NotFound",
      message: "Documento não encontrado",
    });
    expect(AppErrors.procedureFailed("Crachá inválido")).toEqual({
      kind: "ProcedureFailed",
      message: "Crachá inválido",
    });
    expect(AppErrors.databaseUnavailable("royce")).toEqual({
      kind: "DatabaseUnavailable",
      database: "royce",
    });
    expect(AppErrors.payloadTooLarge(10)).toEqual({ kind: "PayloadTooLarge", limitBytes: 10 });
    expect(AppErrors.malformedBody()).toEqual({ kind: "MalformedBody" });
    expect(AppErrors.routeNotFound("/x")).toEqual({ kind: "RouteNotFound", path: "/x" });
    const causa = new Error("bug");
    expect(AppErrors.unexpected(causa)).toEqual({ kind: "Unexpected", cause: causa });
  });

  test("lista_de_tipos_cobre_exatamente_os_9_do_data_model", () => {
    expect([...APP_ERROR_KINDS].sort() as string[]).toEqual(
      [
        "DatabaseUnavailable",
        "MalformedBody",
        "NotFound",
        "PayloadTooLarge",
        "ProcedureFailed",
        "RouteNotFound",
        "Unauthorized",
        "Unexpected",
        "Validation",
      ].sort(),
    );
  });

  test("isAppError_reconhece_so_formas_validas", () => {
    expect(isAppError(AppErrors.malformedBody())).toBe(true);
    expect(isAppError({ kind: "Outro" })).toBe(false);
    expect(isAppError(null)).toBe(false);
    expect(isAppError("Validation")).toBe(false);
  });

  test("assertNever_lanca_com_o_valor_inesperado", () => {
    expect(() => assertNever("x" as never)).toThrow('Caso não tratado: "x"');
  });
});
