/**
 * Suporte aos testes SQL opt-in (APP_IT_SQL=1): SQL Server DESCARTÁVEL em contêiner local, com as
 * procedures falsas de fixtures/procedures-falsas.sql. Nunca aponta para os bancos da aplicação.
 * Sem opt-in ou sem Docker: pula com aviso explícito (nunca falha, nunca finge que passou).
 */
import { MSSQLServerContainer, type StartedMSSQLServerContainer } from "@testcontainers/mssqlserver";
import sql from "mssql";
import type { DatabaseAlias } from "../../src/domain/database.ts";
import type { DbConnectionConfig } from "../../src/infrastructure/config/config.ts";

export const IMAGEM_SQL_SERVER = "mcr.microsoft.com/mssql/server:2022-latest";
export const BANCOS_DE_TESTE = { a: "portaria_teste_a", b: "portaria_teste_b" } as const;

function dockerDisponivel(): boolean {
  try {
    return Bun.spawnSync({ cmd: ["docker", "info"], stdout: "pipe", stderr: "pipe" }).exitCode === 0;
  } catch {
    return false;
  }
}

const optIn = process.env["APP_IT_SQL"] === "1";
export const PODE_RODAR_SQL = optIn && dockerDisponivel();
export const MOTIVO_PULO = !optIn
  ? "testes SQL pulados: defina APP_IT_SQL=1 para rodar contra SQL Server em contêiner"
  : "testes SQL pulados: APP_IT_SQL=1, mas o Docker não está disponível (daemon parado?)";

export function avisarSePulado(): void {
  if (!PODE_RODAR_SQL) console.warn(`AVISO: ${MOTIVO_PULO}`);
}

export type AmbienteSql = {
  readonly container: StartedMSSQLServerContainer;
  readonly conexao: (banco: string) => DbConnectionConfig;
  readonly aliases: Readonly<Record<DatabaseAlias, DbConnectionConfig>>;
};

export async function iniciarSqlServer(): Promise<AmbienteSql> {
  const container = await new MSSQLServerContainer(IMAGEM_SQL_SERVER).acceptLicense().start();
  const conexao = (banco: string): DbConnectionConfig => ({
    host: container.getHost(),
    port: container.getPort(),
    database: banco,
    user: container.getUsername(),
    password: container.getPassword(),
    encrypt: true,
    trustServerCertificate: true,
  });

  const master = await new sql.ConnectionPool({
    server: container.getHost(),
    port: container.getPort(),
    user: container.getUsername(),
    password: container.getPassword(),
    database: "master",
    options: { encrypt: true, trustServerCertificate: true },
  }).connect();
  const script = await Bun.file(`${import.meta.dir}/fixtures/procedures-falsas.sql`).text();
  const lotes = script.split(/^\s*go\s*$/im).filter((l) => l.trim() !== "" && !/^(\s*--.*\n?)*\s*$/.test(l));
  for (const banco of Object.values(BANCOS_DE_TESTE)) {
    await master.request().batch(`create database ${banco}`);
    const pool = await new sql.ConnectionPool({ ...conexaoMssql(conexao(banco)) }).connect();
    for (const lote of lotes) await pool.request().batch(lote);
    await pool.close();
  }
  await master.close();

  const a = conexao(BANCOS_DE_TESTE.a);
  const b = conexao(BANCOS_DE_TESTE.b);
  return { container, conexao, aliases: { manbrape: a, royceCtg: a, royce: b, ds: b } };
}

export function conexaoMssql(c: DbConnectionConfig): sql.config {
  return {
    server: c.host,
    port: c.port,
    database: c.database,
    user: c.user,
    password: c.password,
    options: { encrypt: c.encrypt, trustServerCertificate: c.trustServerCertificate },
  };
}
