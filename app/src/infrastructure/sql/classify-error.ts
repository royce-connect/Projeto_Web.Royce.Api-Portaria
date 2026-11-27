/**
 * Classificação de erros do driver mssql (T028; contracts/error-mapping.md).
 *
 * - EREQUEST (erro vindo do SQL Server durante a procedure, ex. raiserror) → ProcedureFailed com a mesma
 *   mensagem que o legado devolvia (`originalError.info.message`); nunca serverName/procName.
 * - Erros de conexão/tempo/cancelamento → DatabaseUnavailable com motivo; mensagem do driver descartada
 *   (pode conter usuário e host: R-08).
 * - Qualquer outra coisa → undefined: é bug ou entrada que a validação deveria ter barrado (Unexpected).
 */
import type { DatabaseUnavailableReason, GatewayError } from "../../application/ports/procedure-gateway.ts";
import type { DatabaseAlias } from "../../domain/database.ts";

const MOTIVO_POR_CODIGO: Readonly<Record<string, DatabaseUnavailableReason>> = {
  ELOGIN: "login",
  ETIMEOUT: "timeout",
  ECANCEL: "cancelled",
  EABORT: "cancelled",
  ECONNCLOSED: "closed",
  ENOTOPEN: "closed",
  ENOCONN: "closed",
  ESOCKET: "connect",
  EINSTLOOKUP: "connect",
  ECONNRESET: "connect",
};

type ErroDoDriver = {
  name?: unknown;
  code?: unknown;
  message?: unknown;
  number?: unknown;
  originalError?: { info?: { message?: unknown; number?: unknown } };
};

export function classifyDriverError(e: unknown, database: DatabaseAlias): GatewayError | undefined {
  if (typeof e !== "object" || e === null) return undefined;
  const erro = e as ErroDoDriver;
  const code = typeof erro.code === "string" ? erro.code : undefined;

  if (code === "EREQUEST") {
    const info = erro.originalError?.info;
    const mensagem = typeof info?.message === "string" ? info.message : String(erro.message ?? "");
    const bruto = typeof info?.number === "number" ? info.number : erro.number;
    return { kind: "ProcedureFailed", message: mensagem, number: typeof bruto === "number" ? bruto : 0 };
  }

  const motivo = code === undefined ? undefined : MOTIVO_POR_CODIGO[code];
  if (motivo !== undefined) return { kind: "DatabaseUnavailable", database, reason: motivo };
  if (erro.name === "ConnectionError") return { kind: "DatabaseUnavailable", database, reason: "connect" };
  return undefined;
}
