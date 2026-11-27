/**
 * Configuração por variáveis de ambiente (T022; research T-08; data-model.md AppConfig).
 *
 * Função pura: recebe o ambiente e um verificador de arquivo; devolve a config ou TODOS os erros.
 * Mensagens citam a variável e nunca o valor (FR-021). DB_DRIVER=mssql exige APP_DB_ALLOW_REAL=1
 * (FR-022, constituição I) e DB_DRIVER=fake é proibido em produção.
 */
import type { DatabaseAlias } from "../../domain/database.ts";
import { err, ok, type Result } from "../../domain/result.ts";

export type Env = Record<string, string | undefined>;
export type AppEnv = "test" | "development" | "production";

export type DbConnectionConfig = {
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string;
  readonly encrypt: boolean;
  readonly trustServerCertificate: boolean;
};

export type DbConfig =
  | { readonly driver: "fake"; readonly fixturesPath: string }
  | { readonly driver: "mssql"; readonly connections: Readonly<Record<DatabaseAlias, DbConnectionConfig>> };

export type AppConfig = {
  readonly env: AppEnv;
  readonly port: number;
  readonly legacyCompat: boolean;
  readonly clientTokens: readonly string[];
  readonly db: DbConfig;
  readonly dbRequestTimeoutMs: number;
  readonly httpTimeoutMs: number;
  readonly bodyLimitBytes: number;
};

export type ConfigError = { readonly messages: readonly string[] };

const PREFIXOS: Readonly<Record<DatabaseAlias, string>> = {
  manbrape: "DB_MANBRAPE",
  royce: "DB_ROYCE",
  royceCtg: "DB_ROYCE_CTG",
  ds: "DB_DS",
};

const INTEIRO = /^\d+$/;

class Coletor {
  readonly erros: string[] = [];

  constructor(private readonly env: Env) {}

  bruto(nome: string): string | undefined {
    const v = this.env[nome];
    return v === undefined || v.trim() === "" ? undefined : v.trim();
  }

  enumeracao<T extends string>(nome: string, opcoes: readonly T[]): T | undefined {
    const v = this.bruto(nome);
    const lista = opcoes.join(" | ");
    if (v === undefined) {
      this.erros.push(`${nome} é obrigatório (${lista})`);
      return undefined;
    }
    if (!(opcoes as readonly string[]).includes(v)) {
      this.erros.push(`${nome} inválido (${lista})`);
      return undefined;
    }
    return v as T;
  }

  porta(nome: string, padrao?: number): number {
    const v = this.bruto(nome);
    if (v === undefined && padrao !== undefined) return padrao;
    const n = v !== undefined && INTEIRO.test(v) ? Number(v) : Number.NaN;
    if (!(n >= 1 && n <= 65535)) this.erros.push(`${nome} deve ser inteiro entre 1 e 65535`);
    return n;
  }

  portaObrigatoria(nome: string, contexto: string): number {
    if (this.bruto(nome) === undefined) {
      this.erros.push(`${nome} é obrigatório ${contexto}`);
      return 0;
    }
    return this.porta(nome);
  }

  positivo(nome: string, padrao: number): number {
    const v = this.bruto(nome);
    if (v === undefined) return padrao;
    const n = INTEIRO.test(v) ? Number(v) : Number.NaN;
    if (!(n > 0)) this.erros.push(`${nome} deve ser inteiro positivo`);
    return n;
  }

  booleano(nome: string, padrao: boolean): boolean {
    const v = this.bruto(nome)?.toLowerCase();
    if (v === undefined) return padrao;
    if (v === "true") return true;
    if (v === "false") return false;
    this.erros.push(`${nome} deve ser true ou false`);
    return padrao;
  }

  obrigatorio(nome: string, contexto: string): string {
    const v = this.bruto(nome);
    if (v === undefined) this.erros.push(`${nome} é obrigatório ${contexto}`);
    return v ?? "";
  }
}

function conexao(c: Coletor, prefixo: string): DbConnectionConfig {
  const contexto = "para DB_DRIVER=mssql";
  return {
    host: c.obrigatorio(`${prefixo}_HOST`, contexto),
    port: c.portaObrigatoria(`${prefixo}_PORT`, contexto),
    database: c.obrigatorio(`${prefixo}_NAME`, contexto),
    user: c.obrigatorio(`${prefixo}_USER`, contexto),
    // A senha nunca é validada por conteúdo nem citada: só presença.
    password: c.obrigatorio(`${prefixo}_PASSWORD`, contexto),
    encrypt: c.booleano(`${prefixo}_ENCRYPT`, true),
    trustServerCertificate: c.booleano(`${prefixo}_TRUST_CERT`, false),
  };
}

export function loadConfig(env: Env, fileExists: (path: string) => boolean): Result<AppConfig, ConfigError> {
  const c = new Coletor(env);
  const appEnv = c.enumeracao<AppEnv>("APP_ENV", ["test", "development", "production"]);
  const driver = c.enumeracao<"mssql" | "fake">("DB_DRIVER", ["mssql", "fake"]);
  const port = c.porta("PORT", 3333);
  const legacyCompat = c.booleano("LEGACY_COMPAT", true);
  const dbRequestTimeoutMs = c.positivo("DB_REQUEST_TIMEOUT_MS", 15000);
  const httpTimeoutMs = c.positivo("HTTP_TIMEOUT_MS", 30000);
  const bodyLimitBytes = c.positivo("BODY_LIMIT_BYTES", 20 * 1024 * 1024);

  const tokensBrutos = c.bruto("API_CLIENT_TOKENS");
  const clientTokens = [
    ...new Set(
      (tokensBrutos ?? "")
        .split(",")
        .map((t) => t.trim())
        .filter((t) => t !== ""),
    ),
  ];
  if (tokensBrutos === undefined)
    c.erros.push("API_CLIENT_TOKENS é obrigatório (lista separada por vírgula)");
  else if (clientTokens.length === 0) c.erros.push("API_CLIENT_TOKENS não tem nenhum token");

  let db: DbConfig | undefined;
  if (driver === "fake") {
    if (appEnv === "production") c.erros.push("DB_DRIVER=fake não é permitido com APP_ENV=production");
    const fixturesPath = c.bruto("DB_FAKE_FIXTURES");
    if (fixturesPath === undefined) c.erros.push("DB_FAKE_FIXTURES é obrigatório para DB_DRIVER=fake");
    else if (!fileExists(fixturesPath)) c.erros.push("DB_FAKE_FIXTURES aponta para arquivo inexistente");
    else db = { driver: "fake", fixturesPath };
  } else if (driver === "mssql") {
    if (c.bruto("APP_DB_ALLOW_REAL") !== "1") {
      c.erros.push("APP_DB_ALLOW_REAL=1 é obrigatório para DB_DRIVER=mssql (acesso a banco real)");
    }
    const connections = {
      manbrape: conexao(c, PREFIXOS.manbrape),
      royce: conexao(c, PREFIXOS.royce),
      royceCtg: conexao(c, PREFIXOS.royceCtg),
      ds: conexao(c, PREFIXOS.ds),
    };
    db = { driver: "mssql", connections };
  }

  if (c.erros.length > 0 || appEnv === undefined || db === undefined) return err({ messages: c.erros });
  return ok({
    env: appEnv,
    port,
    legacyCompat,
    clientTokens,
    db,
    dbRequestTimeoutMs,
    httpTimeoutMs,
    bodyLimitBytes,
  });
}
