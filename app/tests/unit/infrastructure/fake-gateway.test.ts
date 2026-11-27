/** T025: FakeProcedureGateway (contracts/procedure-gateway.md, seção FakeProcedureGateway). */
import { describe, expect, test } from "bun:test";
import { defineProcedure } from "../../../src/application/ports/procedure-gateway.ts";
import { createFakeGateway, FakeProcedureGateway } from "../../../src/infrastructure/sql/fake-gateway.ts";
import { decodeTagged } from "../../../src/infrastructure/sql/tagged-json.ts";

const P = defineProcedure({ database: "royce", name: "Proc_A", params: { V_A: "varchar", V_N: "int" } });
const Q = defineProcedure({ database: "ds", name: "Proc_B", params: {} });

describe("FakeProcedureGateway", () => {
  test("devolve_as_linhas_configuradas_e_grava_a_chamada_exata", async () => {
    const fake = new FakeProcedureGateway({ Proc_A: { rows: [{ x: 1 }] } });
    const r = await fake.execute(P, { V_A: "olá", V_N: null });
    expect(r).toEqual({ ok: true, value: [{ x: 1 }] });
    expect(fake.calls).toEqual([{ database: "royce", name: "Proc_A", params: { V_A: "olá", V_N: null } }]);
  });

  test("handler_recebe_os_parametros_e_pode_responder_dinamicamente", async () => {
    const fake = new FakeProcedureGateway({ Proc_A: (p) => ({ rows: [{ eco: p["V_A"] ?? null }] }) });
    expect(await fake.execute(P, { V_A: "x", V_N: 1 })).toEqual({ ok: true, value: [{ eco: "x" }] });
  });

  test("erro_programado_volta_como_valor", async () => {
    const erro = { kind: "ProcedureFailed", message: "Crachá inválido", number: 50000 } as const;
    const fake = new FakeProcedureGateway({ Proc_A: { error: erro } });
    expect(await fake.execute(P, { V_A: null, V_N: null })).toEqual({ ok: false, error: erro });
  });

  test("throws_programado_simula_bug_ou_erro_inesperado_do_driver", async () => {
    const fake = new FakeProcedureGateway({ Proc_A: { throws: new TypeError("sem info") } });
    await expect(fake.execute(P, { V_A: null, V_N: null })).rejects.toThrow("sem info");
  });

  test("procedure_sem_comportamento_e_erro_de_teste_explicito", async () => {
    const fake = new FakeProcedureGateway({});
    await expect(fake.execute(Q, {})).rejects.toThrow(
      'FakeProcedureGateway: nenhum comportamento para "Proc_B"',
    );
  });

  test("atraso_respeita_o_sleep_injetado_e_o_abort", async () => {
    const esperas: number[] = [];
    const fake = new FakeProcedureGateway(
      { Proc_B: { rows: [], delayMs: 250 } },
      { sleep: async (ms) => void esperas.push(ms) },
    );
    await fake.execute(Q, {});
    expect(esperas).toEqual([250]);

    const abortado = new FakeProcedureGateway({ Proc_B: { rows: [] } });
    const ctrl = new AbortController();
    ctrl.abort();
    expect(await abortado.execute(Q, {}, { signal: ctrl.signal })).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "ds", reason: "cancelled" },
    });
  });

  test("abort_durante_o_atraso_cancela", async () => {
    const fake = new FakeProcedureGateway({ Proc_B: { rows: [], delayMs: 10_000 } });
    const ctrl = new AbortController();
    const pendente = fake.execute(Q, {}, { signal: ctrl.signal });
    ctrl.abort();
    expect(await pendente).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "ds", reason: "cancelled" },
    });
  });

  test("banco_fora_programado_afeta_execute_e_health", async () => {
    const fake = new FakeProcedureGateway(
      { Proc_A: { rows: [] }, Proc_B: { rows: [] } },
      { down: ["royce"] },
    );
    expect(await fake.execute(P, { V_A: null, V_N: null })).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "royce", reason: "connect" },
    });
    expect((await fake.execute(Q, {})).ok).toBe(true);
    expect(await fake.health()).toEqual({ manbrape: "up", royce: "down", royceCtg: "up", ds: "up" });
  });

  test("depois_de_close_responde_banco_fechado", async () => {
    const fake = new FakeProcedureGateway({ Proc_B: { rows: [] } });
    await fake.close();
    expect(await fake.execute(Q, {})).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "ds", reason: "closed" },
    });
  });
});

describe("fixtures no formato dos cenários (tests/contract/scenarios.json → db)", () => {
  test("decodifica_date_buffer_e_erro_de_procedure", async () => {
    const fake = createFakeGateway("test", {
      Proc_A: { rows: [{ d: { $date: "2024-01-24T12:05:00.000Z" }, b: { $buffer: "AQL/" } }] },
      Proc_B: { error: { kind: "procedure", message: "Nota já embarcada" } },
    });
    const r = await fake.execute(P, { V_A: null, V_N: null });
    expect(r).toEqual({
      ok: true,
      value: [{ d: new Date("2024-01-24T12:05:00.000Z"), b: new Uint8Array([1, 2, 255]) }],
    });
    expect(await fake.execute(Q, {})).toEqual({
      ok: false,
      error: { kind: "ProcedureFailed", message: "Nota já embarcada", number: 50000 },
    });
  });

  test("conexao_que_falha_derruba_todos_os_bancos", async () => {
    const fake = createFakeGateway("test", {
      $connect: { error: { kind: "conexaoSemInfo" } },
      Proc_B: { rows: [] },
    });
    expect(await fake.execute(Q, {})).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "ds", reason: "connect" },
    });
  });

  test("recusado_em_producao", () => {
    expect(() => createFakeGateway("production", {})).toThrow(
      "FakeProcedureGateway não pode ser usado em produção",
    );
  });

  test("decodeTagged_e_recursivo_e_preserva_valores_comuns", () => {
    expect(decodeTagged({ a: [{ $buffer: "AA==" }], b: "x", c: null, d: 1 })).toEqual({
      a: [new Uint8Array([0])],
      b: "x",
      c: null,
      d: 1,
    });
  });
});
