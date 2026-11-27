/** Erros da aplicação (data-model.md AppError; contracts/error-mapping.md). */
import type { DatabaseAlias } from "./database.ts";

export type AppError =
  | { readonly kind: "Unauthorized"; readonly message: string }
  | { readonly kind: "Validation"; readonly field: string; readonly message: string }
  | { readonly kind: "NotFound"; readonly message: string }
  | { readonly kind: "ProcedureFailed"; readonly message: string }
  | { readonly kind: "DatabaseUnavailable"; readonly database: DatabaseAlias }
  | { readonly kind: "PayloadTooLarge"; readonly limitBytes: number }
  | { readonly kind: "MalformedBody" }
  | { readonly kind: "RouteNotFound"; readonly path: string }
  | { readonly kind: "Unexpected"; readonly cause: unknown };

export type AppErrorKind = AppError["kind"];

const KINDS = {
  Unauthorized: true,
  Validation: true,
  NotFound: true,
  ProcedureFailed: true,
  DatabaseUnavailable: true,
  PayloadTooLarge: true,
  MalformedBody: true,
  RouteNotFound: true,
  Unexpected: true,
} as const satisfies Record<AppErrorKind, true>;

export const APP_ERROR_KINDS: readonly AppErrorKind[] = Object.keys(KINDS) as AppErrorKind[];

export const AppErrors = {
  unauthorized: (message: string): AppError => ({ kind: "Unauthorized", message }),
  validation: (field: string, motivo: string): AppError => ({
    kind: "Validation",
    field,
    message: `${field} ${motivo}`,
  }),
  notFound: (message: string): AppError => ({ kind: "NotFound", message }),
  procedureFailed: (message: string): AppError => ({ kind: "ProcedureFailed", message }),
  databaseUnavailable: (database: DatabaseAlias): AppError => ({ kind: "DatabaseUnavailable", database }),
  payloadTooLarge: (limitBytes: number): AppError => ({ kind: "PayloadTooLarge", limitBytes }),
  malformedBody: (): AppError => ({ kind: "MalformedBody" }),
  routeNotFound: (path: string): AppError => ({ kind: "RouteNotFound", path }),
  unexpected: (cause: unknown): AppError => ({ kind: "Unexpected", cause }),
} as const;

export function isAppError(value: unknown): value is AppError {
  if (typeof value !== "object" || value === null) return false;
  const kind = (value as { kind?: unknown }).kind;
  return typeof kind === "string" && Object.hasOwn(KINDS, kind);
}

export function assertNever(value: never): never {
  throw new Error(`Caso não tratado: ${JSON.stringify(value)}`);
}
