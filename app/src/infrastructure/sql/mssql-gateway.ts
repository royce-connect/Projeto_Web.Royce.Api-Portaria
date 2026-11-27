/**
 * Gateway real sobre o pacote mssql (T032; contracts/procedure-gateway.md).
 * Um pool por banco (PoolRegistry), parâmetros sempre tipados (nunca SQL concatenado), só o 1º result set,
 * cancelamento via AbortSignal e erros classificados (classify-error).
 * A conexão real só é criada por createMssqlPoolFactory, que main.ts usa apenas com APP_DB_ALLOW_REAL=1.
 */
import sql from "mssql";
import type {
  DatabaseHealth,
  ExecuteOptions,
  GatewayError,
  ParamsOf,
  ProcedureDescriptor,
  ProcedureGateway,
  RowOf,
  SqlParamType,
} from "../../application/ports/procedure-gateway.ts";
import { DATABASE_ALIASES, type DatabaseAlias } from "../../domain/database.ts";
import { err, ok, type Result } from "../../domain/result.ts";
import type { DbConnectionConfig } from "../config/config.ts";
import { classifyDriverError } from "./classify-error.ts";
import type { PoolLike, PoolRegistry } from "./pool-registry.ts";

export interface MssqlRequestLike {
  input(name: string, type: unknown, value: unknown): MssqlRequestLike;
  execute(procedure: string): Promise<{ recordsets?: unknown; recordset?: unknown }>;
  cancel(): void;
}

export interface MssqlPoolLike extends PoolLike {
  request(): MssqlRequestLike;
}

export type SqlTypeMap = Readonly<Record<SqlParamType, unknown>>;

/** Tipos do driver equivalentes aos usados pelo legado (sql.VarChar, sql.Int, sql.Image). */
export const MSSQL_TYPES: SqlTypeMap = { varchar: sql.VarChar, int: sql.Int, image: sql.Image };

class Abortado extends Error {}

function paraODriver(valor: unknown): unknown {
  if (valor instanceof Uint8Array && !Buffer.isBuffer(valor)) return Buffer.from(valor);
  return valor ?? null;
}

function primeiroResultSet(resultado: { recordsets?: unknown; recordset?: unknown }): unknown[] {
  if (Array.isArray(resultado.recordsets)) {
    const primeiro: unknown = resultado.recordsets[0];
    return Array.isArray(primeiro) ? primeiro : [];
  }
  return Array.isArray(resultado.recordset) ? resultado.recordset : [];
}

export class MssqlProcedureGateway implements ProcedureGateway {
  constructor(
    private readonly registry: PoolRegistry<MssqlPoolLike>,
    private readonly types: SqlTypeMap = MSSQL_TYPES,
  ) {}

  async execute<D extends ProcedureDescriptor>(
    descriptor: D,
    params: ParamsOf<D>,
    options: ExecuteOptions = {},
  ): Promise<Result<RowOf<D>[], GatewayError>> {
    const { database, name } = descriptor;
    const cancelado = err({ kind: "DatabaseUnavailable", database, reason: "cancelled" } as const);
    const { signal } = options;
    if (signal?.aborted) return cancelado;

    let pool: MssqlPoolLike;
    try {
      pool = await this.registry.get(database);
    } catch (e) {
      return err(
        classifyDriverError(e, database) ?? { kind: "DatabaseUnavailable", database, reason: "connect" },
      );
    }
    if (signal?.aborted) return cancelado;

    const request = pool.request();
    const valores = params as Readonly<Record<string, unknown>>;
    for (const [param, tipo] of Object.entries(descriptor.params)) {
      request.input(param, this.types[tipo], paraODriver(valores[param]));
    }

    let aoAbortar: (() => void) | undefined;
    const abortado = new Promise<never>((_, rejeitar) => {
      aoAbortar = () => {
        request.cancel();
        rejeitar(new Abortado());
      };
      signal?.addEventListener("abort", aoAbortar, { once: true });
    });
    const execucao = request.execute(name);
    execucao.catch(() => undefined);

    try {
      const resultado = await Promise.race([execucao, abortado]);
      return ok(primeiroResultSet(resultado) as RowOf<D>[]);
    } catch (e) {
      if (e instanceof Abortado) return cancelado;
      const classificado = classifyDriverError(e, database);
      if (classificado !== undefined) return err(classificado);
      throw e;
    } finally {
      if (aoAbortar !== undefined) signal?.removeEventListener("abort", aoAbortar);
    }
  }

  async health(): Promise<DatabaseHealth> {
    const estados = await Promise.all(
      DATABASE_ALIASES.map(async (alias) => {
        try {
          await this.registry.get(alias);
          return [alias, "up"] as const;
        } catch {
          return [alias, "down"] as const;
        }
      }),
    );
    return Object.fromEntries(estados) as Record<DatabaseAlias, "up" | "down">;
  }

  close(): Promise<void> {
    return this.registry.closeAll();
  }
}

/** Fábrica de pools reais. Só chamada pelo composition root com APP_DB_ALLOW_REAL=1. */
export function createMssqlPoolFactory(
  connections: Readonly<Record<DatabaseAlias, DbConnectionConfig>>,
  requestTimeoutMs: number,
): (alias: DatabaseAlias) => MssqlPoolLike {
  return (alias) => {
    const c = connections[alias];
    return new sql.ConnectionPool({
      server: c.host,
      port: c.port,
      database: c.database,
      user: c.user,
      password: c.password,
      requestTimeout: requestTimeoutMs,
      connectionTimeout: requestTimeoutMs,
      options: { encrypt: c.encrypt, trustServerCertificate: c.trustServerCertificate },
    }) as unknown as MssqlPoolLike;
  };
}
