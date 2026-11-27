/** T039: tabela de contracts/error-mapping.md nos modos compat e strict (tabela de decisão). */
import { describe, expect, test } from "bun:test";
import { type AppError, AppErrors } from "../../../src/domain/errors.ts";
import { type HttpErrorResponse, toHttpResponse } from "../../../src/http/to-http-response.ts";

type Corpo = HttpErrorResponse["body"];

const casos: [string, AppError, number, Corpo, number, Corpo][] = [
  [
    "Unauthorized",
    AppErrors.unauthorized("Requisição não permitida!"),
    203,
    { success: false, message: "Requisição não permitida!" },
    401,
    { success: false, message: "Requisição não permitida!" },
  ],
  [
    "Unauthorized (/Documento)",
    AppErrors.unauthorized("Não permitido"),
    203,
    { success: false, message: "Não permitido" },
    401,
    { success: false, message: "Não permitido" },
  ],
  [
    "Validation",
    AppErrors.validation("Codigo", "deve ser um número inteiro"),
    404,
    { Mensagem: "Codigo deve ser um número inteiro" },
    400,
    { Mensagem: "Codigo deve ser um número inteiro", campo: "Codigo" },
  ],
  [
    "NotFound",
    AppErrors.notFound("Documento não encontrado"),
    404,
    { Mensagem: "Documento não encontrado" },
    404,
    { Mensagem: "Documento não encontrado" },
  ],
  [
    "ProcedureFailed",
    AppErrors.procedureFailed("Crachá não cadastrado"),
    404,
    { Mensagem: "Crachá não cadastrado" },
    422,
    { Mensagem: "Crachá não cadastrado" },
  ],
  [
    "DatabaseUnavailable",
    AppErrors.databaseUnavailable("royce"),
    404,
    { Mensagem: "Banco de dados indisponível" },
    503,
    { Mensagem: "Banco de dados indisponível" },
  ],
  [
    "PayloadTooLarge",
    AppErrors.payloadTooLarge(20 * 1024 * 1024),
    413,
    { Mensagem: "Corpo da requisição maior que o permitido" },
    413,
    { Mensagem: "Corpo da requisição maior que o permitido" },
  ],
  [
    "MalformedBody",
    AppErrors.malformedBody(),
    400,
    { Mensagem: "JSON inválido" },
    400,
    { Mensagem: "JSON inválido" },
  ],
  [
    "RouteNotFound",
    AppErrors.routeNotFound("/x"),
    404,
    { Mensagem: "Rota não encontrada" },
    404,
    { Mensagem: "Rota não encontrada" },
  ],
  [
    "Unexpected",
    AppErrors.unexpected(new Error("Login failed for user 'x' on SRV-01")),
    404,
    { Mensagem: "Erro interno" },
    500,
    { Mensagem: "Erro interno" },
  ],
];

describe("toHttpResponse", () => {
  test.each(casos)("%s", (_, erro, statusCompat, corpoCompat, statusStrict, corpoStrict) => {
    expect(toHttpResponse(erro, "compat")).toEqual({ status: statusCompat, body: corpoCompat });
    expect(toHttpResponse(erro, "strict")).toEqual({ status: statusStrict, body: corpoStrict });
  });

  test("cobre_todos_os_tipos_de_AppError", () => {
    expect(new Set(casos.map(([, e]) => e.kind)).size).toBe(9);
  });

  test("Mensagem_e_sempre_texto_e_nunca_carrega_a_causa_do_Unexpected_FR019_R08", () => {
    for (const [, erro] of casos) {
      for (const modo of ["compat", "strict"] as const) {
        const { body } = toHttpResponse(erro, modo);
        const mensagem = (body as { Mensagem?: unknown }).Mensagem;
        if (mensagem !== undefined) expect(typeof mensagem).toBe("string");
        expect(JSON.stringify(body)).not.toContain("SRV-01");
      }
    }
  });
});
