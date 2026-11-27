/** Tabela única de erros → HTTP (T040; contracts/error-mapping.md). */
import { type AppError, assertNever } from "../domain/errors.ts";

export type ResponseMode = "compat" | "strict";
export type HttpErrorResponse = { readonly status: number; readonly body: Readonly<Record<string, unknown>> };

const mensagem = (texto: string) => ({ Mensagem: texto });

export function toHttpResponse(erro: AppError, modo: ResponseMode): HttpErrorResponse {
  const compat = modo === "compat";
  switch (erro.kind) {
    case "Unauthorized":
      return { status: compat ? 203 : 401, body: { success: false, message: erro.message } };
    case "Validation":
      return compat
        ? { status: 404, body: mensagem(erro.message) }
        : { status: 400, body: { ...mensagem(erro.message), campo: erro.field } };
    case "NotFound":
      return { status: 404, body: mensagem(erro.message) };
    case "ProcedureFailed":
      return { status: compat ? 404 : 422, body: mensagem(erro.message) };
    case "DatabaseUnavailable":
      return { status: compat ? 404 : 503, body: mensagem("Banco de dados indisponível") };
    case "PayloadTooLarge":
      return { status: 413, body: mensagem("Corpo da requisição maior que o permitido") };
    case "MalformedBody":
      return { status: 400, body: mensagem("JSON inválido") };
    case "RouteNotFound":
      return { status: 404, body: mensagem("Rota não encontrada") };
    case "Unexpected":
      return { status: compat ? 404 : 500, body: mensagem("Erro interno") };
    default:
      return assertNever(erro);
  }
}
