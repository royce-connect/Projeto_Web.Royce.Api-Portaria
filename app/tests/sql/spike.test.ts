/**
 * T015 — spike: o driver mssql (tedious) funciona no Bun contra SQL Server real descartável?
 * Opt-in APP_IT_SQL=1 + Docker. Resultado registrado em specs/001-bun-elysia-rewrite/spikes/T015-bun-mssql.md.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import sql from "mssql";
import {
  type AmbienteSql,
  avisarSePulado,
  BANCOS_DE_TESTE,
  conexaoMssql,
  iniciarSqlServer,
  PODE_RODAR_SQL,
} from "./support.ts";

avisarSePulado();

describe.skipIf(!PODE_RODAR_SQL)("spike Bun + mssql (T015)", () => {
  let amb: AmbienteSql;

  beforeAll(async () => {
    amb = await iniciarSqlServer();
  }, 240_000);

  afterAll(async () => {
    await amb?.container.stop();
  });

  test("conecta_com_tls_e_executa_consulta_simples", async () => {
    const pool = await new sql.ConnectionPool(conexaoMssql(amb.conexao(BANCOS_DE_TESTE.a))).connect();
    const r = await pool.request().query("select @@version as Versao, db_name() as Banco");
    expect(r.recordset[0]?.Banco).toBe(BANCOS_DE_TESTE.a);
    expect(String(r.recordset[0]?.Versao)).toContain("Microsoft SQL Server");
    await pool.close();
  });

  test("50_execucoes_concorrentes_no_mesmo_pool", async () => {
    const pool = await new sql.ConnectionPool(conexaoMssql(amb.conexao(BANCOS_DE_TESTE.a))).connect();
    const resultados = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        pool.request().input("V_Id_Codigo", sql.Int, i).execute("SE_ROY_App_S_Sep1"),
      ),
    );
    expect(resultados.map((r) => r.recordset[0]?.Id_Codigo)).toEqual(Array.from({ length: 50 }, (_, i) => i));
    await pool.close();
  });
});
