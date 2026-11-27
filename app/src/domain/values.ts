/**
 * Conversão de valores de entrada para parâmetros de procedure (data-model.md, convenções Inteiro e Texto).
 * Ausente → null, como o legado enviava (FR-006).
 */
import { type AppError, AppErrors } from "./errors.ts";
import { err, ok, type Result } from "./result.ts";

export const TEXTO_MAX = 4000;
const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;
const INTEIRO = /^-?\d+$/;

/** D-04: só inteiros decimais dentro de int32; texto é aparado (o driver do legado aceitava " 7 "). */
export function parseInt32(raw: unknown, field: string): Result<number | null, AppError> {
  if (raw === null || raw === undefined) return ok(null);
  let numero: number;
  if (typeof raw === "number") {
    numero = raw;
  } else if (typeof raw === "string") {
    const texto = raw.trim();
    if (texto === "") return ok(null);
    if (!INTEIRO.test(texto)) return err(AppErrors.validation(field, "deve ser um número inteiro"));
    numero = Number(texto);
  } else {
    return err(AppErrors.validation(field, "deve ser um número inteiro"));
  }
  if (!Number.isInteger(numero) || numero < INT32_MIN || numero > INT32_MAX) {
    return err(AppErrors.validation(field, "deve ser um número inteiro"));
  }
  return ok(numero);
}

/** Texto preservado como veio; número/booleano viram texto (o driver do legado convertia). */
export function parseTexto(raw: unknown, field: string, max = TEXTO_MAX): Result<string | null, AppError> {
  if (raw === null || raw === undefined) return ok(null);
  if (typeof raw === "number" || typeof raw === "boolean") return ok(String(raw));
  if (typeof raw !== "string") return err(AppErrors.validation(field, "deve ser texto"));
  if ([...raw].length > max) return err(AppErrors.validation(field, `excede ${max} caracteres`));
  return ok(raw);
}
