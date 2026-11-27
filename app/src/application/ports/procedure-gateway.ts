/**
 * Porta única de I/O do sistema (T023; contracts/procedure-gateway.md; research T-03).
 * Toda procedure é chamada por um descritor tipado; parâmetros têm exatamente as chaves do descritor.
 */
import type { DatabaseAlias } from "../../domain/database.ts";
import type { Result } from "../../domain/result.ts";

export type SqlParamType = "varchar" | "int" | "image";

export type ParamValue<T extends SqlParamType> = T extends "varchar"
  ? string | null
  : T extends "int"
    ? number | null
    : Uint8Array | null;

export type ParamSpec = Readonly<Record<string, SqlParamType>>;

/** Valor de coluna devolvido pelo driver (research T-07). */
export type SqlValue = string | number | boolean | null | Date | Uint8Array | bigint;
export type Row = Readonly<Record<string, SqlValue>>;

export type ProcedureDescriptor<P extends ParamSpec = ParamSpec, R extends Row = Row> = {
  readonly database: DatabaseAlias;
  readonly name: string;
  readonly params: P;
  /** Marcador de tipo da linha; nunca preenchido em runtime. */
  readonly __row?: R;
};

export type ParamsOf<D> =
  D extends ProcedureDescriptor<infer P, Row> ? { readonly [K in keyof P]: ParamValue<P[K]> } : never;

export type RowOf<D> = D extends ProcedureDescriptor<ParamSpec, infer R> ? R : never;

export function defineProcedure<const P extends ParamSpec, R extends Row = Row>(descritor: {
  database: DatabaseAlias;
  name: string;
  params: P;
}): ProcedureDescriptor<P, R> {
  return Object.freeze({
    database: descritor.database,
    name: descritor.name,
    params: Object.freeze({ ...descritor.params }),
  });
}

export type DatabaseUnavailableReason = "connect" | "login" | "timeout" | "cancelled" | "closed";

export type GatewayError =
  | { readonly kind: "ProcedureFailed"; readonly message: string; readonly number: number }
  | {
      readonly kind: "DatabaseUnavailable";
      readonly database: DatabaseAlias;
      readonly reason: DatabaseUnavailableReason;
    };

export type ExecuteOptions = { readonly signal?: AbortSignal };

export type DatabaseHealth = Readonly<Record<DatabaseAlias, "up" | "down">>;

export interface ProcedureGateway {
  execute<D extends ProcedureDescriptor>(
    descriptor: D,
    params: ParamsOf<D>,
    options?: ExecuteOptions,
  ): Promise<Result<RowOf<D>[], GatewayError>>;
  health(): Promise<DatabaseHealth>;
  close(): Promise<void>;
}
