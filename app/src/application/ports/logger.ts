/** Porta de log estruturado (research T-10). Campos são dados, nunca texto livre com valores pessoais. */
export type LogLevel = "info" | "warn" | "error";
export type LogFields = Readonly<Record<string, string | number | boolean | null | undefined>>;

export interface Logger {
  log(level: LogLevel, event: string, fields?: LogFields): void;
}
