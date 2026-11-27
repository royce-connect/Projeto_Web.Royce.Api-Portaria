/**
 * T031 — MssqlProcedureGateway contra SQL Server DESCARTÁVEL em contêiner (procedures falsas).
 * Opt-in APP_IT_SQL=1 + Docker. Oráculo: contracts/procedure-gateway.md (garantias 2–6) e research T-07.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { CATALOGO } from "../../src/application/procedures/catalog.ts";
import { createMssqlPoolFactory, MssqlProcedureGateway } from "../../src/infrastructure/sql/mssql-gateway.ts";
import { PoolRegistry } from "../../src/infrastructure/sql/pool-registry.ts";
import {
  type AmbienteSql,
  avisarSePulado,
  BANCOS_DE_TESTE,
  iniciarSqlServer,
  PODE_RODAR_SQL,
} from "./support.ts";

avisarSePulado();

const portariaVazia = {
  V_Id_Portaria: null,
  V_Id_Horario: null,
  V_Veiculo: null,
  V_Placa: null,
  V_Condutor: null,
  V_Flg_Tipo: null,
  V_Empresa: null,
  V_Documento: null,
  V_Flg_Origem: null,
  V_Cracha: null,
} as const;

describe.skipIf(!PODE_RODAR_SQL)("MssqlProcedureGateway contra SQL Server em contêiner", () => {
  let amb: AmbienteSql;
  let gateway: MssqlProcedureGateway;

  beforeAll(async () => {
    amb = await iniciarSqlServer();
    gateway = new MssqlProcedureGateway(new PoolRegistry(createMssqlPoolFactory(amb.aliases, 2000)));
  }, 240_000);

  afterAll(async () => {
    await gateway?.close();
    await amb?.container.stop();
  });

  test("parametros_tipados_chegam_intactos_inclusive_texto_hostil_e_injecao", async () => {
    const r = await gateway.execute(CATALOGO.RegistrarPortaria, {
      ...portariaVazia,
      V_Id_Portaria: 2147483647,
      V_Id_Horario: "2024-01-24T09:05:00",
      V_Condutor: "José D'Ávila'; drop table x --",
    });
    expect(r).toEqual({
      ok: true,
      value: [
        {
          Retorno: 1,
          Id_Portaria: 2147483647,
          Id_Horario: "2024-01-24T09:05:00",
          Condutor: "José D'Ávila'; drop table x --",
        },
      ],
    });
  });

  test("so_o_primeiro_result_set_e_tipos_de_coluna_mapeados", async () => {
    const r = await gateway.execute(CATALOGO.DocumentoEntrada, { V_Documento: "111" });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.value).toHaveLength(1);
    const linha = r.value[0];
    expect(linha?.["Dt_Entrada"]).toEqual(new Date("2024-01-24T12:05:00.000Z"));
    expect(linha?.["Valor"]).toBe(12.5);
    expect(linha?.["Grande"]).toBe("9007199254740993");
    expect(linha?.["Ativo"]).toBe(true);
    expect([...((linha?.["Conteudo"] as Uint8Array | undefined) ?? [])]).toEqual([0xff, 0xd8, 0xff, 0xe0]);
    expect(linha?.["Obs"]).toBeNull();
    expect(linha).not.toHaveProperty("SegundoResultSet");
  });

  test("zero_linhas_devolve_lista_vazia", async () => {
    expect(await gateway.execute(CATALOGO.DadosDocumento, { V_Documento: null })).toEqual({
      ok: true,
      value: [],
    });
  });

  test("binario_chega_com_o_tamanho_certo", async () => {
    const r = await gateway.execute(CATALOGO.ManterArquivoDocumento, {
      V_TpOperacao: "I",
      V_Documento: null,
      V_Id_Arquivo: null,
      V_Id_TpArquivo: null,
      V_Descricao: null,
      V_TpArq: null,
      V_Conteudo: new Uint8Array(1024 * 1024),
    });
    expect(r).toEqual({ ok: true, value: [{ Tamanho: 1024 * 1024, TpOperacao: "I" }] });
  });

  test("raiserror_vira_ProcedureFailed", async () => {
    expect(
      await gateway.execute(CATALOGO.RegistrarPortaria, { ...portariaVazia, V_Cracha: "__raiserror__" }),
    ).toEqual({
      ok: false,
      error: { kind: "ProcedureFailed", message: "Crachá não cadastrado", number: 50000 },
    });
  });

  test("timeout_da_requisicao_vira_DatabaseUnavailable_timeout", async () => {
    const r = await gateway.execute(CATALOGO.RegistrarPortaria, { ...portariaVazia, V_Cracha: "__demora__" });
    expect(r).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "manbrape", reason: "timeout" },
    });
  });

  test("abort_cancela_a_procedure_em_andamento", async () => {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 200);
    const r = await gateway.execute(
      CATALOGO.RegistrarPortaria,
      { ...portariaVazia, V_Cracha: "__demora__" },
      { signal: ctrl.signal },
    );
    expect(r).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "manbrape", reason: "cancelled" },
    });
  });

  test("login_errado_vira_DatabaseUnavailable_login_sem_vazar_usuario", async () => {
    const errado = { ...amb.aliases.manbrape, password: "senha-errada" };
    const g = new MssqlProcedureGateway(
      new PoolRegistry(createMssqlPoolFactory({ ...amb.aliases, manbrape: errado }, 2000)),
    );
    const r = await g.execute(CATALOGO.DadosDocumento, { V_Documento: "1" });
    expect(r).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "manbrape", reason: "login" },
    });
    expect(JSON.stringify(r)).not.toContain(amb.aliases.manbrape.user);
    await g.close();
  });

  test("50_chamadas_concorrentes_em_dois_bancos_nao_se_misturam_R03", async () => {
    const chamadas = Array.from({ length: 50 }, (_, i) =>
      i % 2 === 0
        ? gateway.execute(CATALOGO.SaidaPorCracha, { V_Cracha: String(i) })
        : gateway.execute(CATALOGO.ApontarEmbarqueRoyce, { V_Chave: String(i) }),
    );
    const resultados = await Promise.all(chamadas);
    resultados.forEach((r, i) => {
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      const esperado = i % 2 === 0 ? BANCOS_DE_TESTE.a : BANCOS_DE_TESTE.b;
      expect(r.value[0]?.["Banco"]).toBe(esperado);
    });
  });

  test("health_up_para_todos", async () => {
    expect(await gateway.health()).toEqual({ manbrape: "up", royce: "up", royceCtg: "up", ds: "up" });
  });
});
