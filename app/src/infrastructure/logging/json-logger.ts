/**
 * Logger JSON (T034; research T-10; FR-023). Uma linha por evento.
 * Nunca registra conteúdo de arquivo, token ou senha; documento, crachá e placa saem mascarados.
 */
import type { LogFields, Logger, LogLevel } from "../../application/ports/logger.ts";
import type { Clock } from "../../application/ports/runtime.ts";

const DESCARTADOS = new Set(["arquivo_64", "conteudo", "authorization", "token", "password", "senha"]);
const MASCARADOS = new Set(["documento", "cracha", "placa"]);
const RESERVADOS = new Set(["ts", "level", "event"]);

/** Mantém só os 3 últimos caracteres. */
export function mascarar(valor: string | null): string | null {
  if (valor === null) return null;
  const chars = [...valor];
  if (chars.length <= 3) return "*".repeat(chars.length);
  return "*".repeat(chars.length - 3) + chars.slice(-3).join("");
}

export function createJsonLogger(deps: { write: (line: string) => void; clock: Clock }): Logger {
  return {
    log(level: LogLevel, event: string, fields: LogFields = {}) {
      const registro: Record<string, unknown> = { ts: new Date(deps.clock()).toISOString(), level, event };
      for (const [chave, valor] of Object.entries(fields)) {
        const nome = chave.toLowerCase();
        if (valor === undefined || DESCARTADOS.has(nome) || RESERVADOS.has(nome)) continue;
        registro[chave] = MASCARADOS.has(nome) ? mascarar(valor === null ? null : String(valor)) : valor;
      }
      deps.write(JSON.stringify(registro));
    },
  };
}

export const stdoutLogger = (clock: Clock): Logger =>
  createJsonLogger({ write: (linha) => process.stdout.write(`${linha}\n`), clock });
