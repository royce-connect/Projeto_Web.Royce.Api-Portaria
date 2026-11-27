/**
 * T031 (parte unitária): MssqlProcedureGateway com pool falso que imita a API do mssql
 * (request().input().execute(), cancel()). A parte contra SQL Server real em contêiner fica em
 * tests/sql/mssql-gateway.sql.test.ts (opt-in APP_IT_SQL=1).
 */
import { describe, expect, test } from "bun:test";
import { defineProcedure } from "../../../src/application/ports/procedure-gateway.ts";
import type { DatabaseAlias } from "../../../src/domain/database.ts";
import {
  type MssqlPoolLike,
  MssqlProcedureGateway,
  type MssqlRequestLike,
} from "../../../src/infrastructure/sql/mssql-gateway.ts";
import { PoolRegistry } from "../../../src/infrastructure/sql/pool-registry.ts";

const TIPOS = { varchar: "T_VARCHAR", int: "T_INT", image: "T_IMAGE" } as const;
const P = defineProcedure({
  database: "manbrape",
  name: "Sc_Teste",
  params: { V_A: "varchar", V_N: "int", V_B: "image" },
});

type Execucao = { recordsets?: unknown[][]; recordset?: unknown[] } | Error | Promise<never>;

class RequestFalsa implements MssqlRequestLike {
  inputs: [string, unknown, unknown][] = [];
  executada?: string;
  canceladas = 0;
  private rejeitar: ((e: unknown) => void) | undefined;

  constructor(private readonly resposta: (proc: string) => Execucao) {}

  input(name: string, type: unknown, value: unknown) {
    this.inputs.push([name, type, value]);
    return this;
  }

  execute(proc: string) {
    this.executada = proc;
    const r = this.resposta(proc);
    if (r instanceof Error) return Promise.reject(r);
    if (r instanceof Promise) return new Promise<never>((_, rej) => (this.rejeitar = rej));
    return Promise.resolve(r);
  }

  cancel() {
    this.canceladas += 1;
    this.rejeitar?.(Object.assign(new Error("Canceled."), { name: "RequestError", code: "ECANCEL" }));
  }
}

class PoolFalso implements MssqlPoolLike {
  requests: RequestFalsa[] = [];
  constructor(
    readonly alias: DatabaseAlias,
    private readonly resposta: (proc: string) => Execucao,
    private readonly falhaAoConectar?: Error,
  ) {}
  async connect() {
    if (this.falhaAoConectar) throw this.falhaAoConectar;
    return this;
  }
  async close() {}
  on() {
    return this;
  }
  request() {
    const r = new RequestFalsa(this.resposta);
    this.requests.push(r);
    return r;
  }
}

function montar(resposta: (proc: string) => Execucao, falhaAoConectar?: Error) {
  const pools: PoolFalso[] = [];
  const registry = new PoolRegistry<MssqlPoolLike>((alias) => {
    const p = new PoolFalso(alias, resposta, falhaAoConectar);
    pools.push(p);
    return p;
  });
  return { gateway: new MssqlProcedureGateway(registry, TIPOS), pools };
}

describe("MssqlProcedureGateway", () => {
  test("envia_cada_parametro_com_o_tipo_sql_e_buffer_para_binario", async () => {
    const { gateway, pools } = montar(() => ({ recordsets: [[{ ok: 1 }]] }));
    await gateway.execute(P, { V_A: "D'Ávila", V_N: 7, V_B: new Uint8Array([1, 2]) });
    const req = pools[0]?.requests[0];
    expect(req?.executada).toBe("Sc_Teste");
    expect(req?.inputs.map(([n, t]) => [n, t])).toEqual([
      ["V_A", "T_VARCHAR"],
      ["V_N", "T_INT"],
      ["V_B", "T_IMAGE"],
    ]);
    expect(req?.inputs[0]?.[2]).toBe("D'Ávila");
    expect(req?.inputs[1]?.[2]).toBe(7);
    expect(Buffer.isBuffer(req?.inputs[2]?.[2])).toBe(true);
    expect([...((req?.inputs[2]?.[2] as Buffer | undefined) ?? [])]).toEqual([1, 2]);
  });

  test("nulos_vao_como_null", async () => {
    const { gateway, pools } = montar(() => ({ recordsets: [[]] }));
    await gateway.execute(P, { V_A: null, V_N: null, V_B: null });
    expect(pools[0]?.requests[0]?.inputs.map(([, , v]) => v)).toEqual([null, null, null]);
  });

  test("devolve_so_o_primeiro_result_set", async () => {
    const { gateway } = montar(() => ({ recordsets: [[{ a: 1 }], [{ b: 2 }]] }));
    expect(await gateway.execute(P, { V_A: null, V_N: null, V_B: null })).toEqual({
      ok: true,
      value: [{ a: 1 }],
    });
  });

  test("procedure_sem_result_set_devolve_lista_vazia", async () => {
    const { gateway } = montar(() => ({ recordsets: [] }));
    expect(await gateway.execute(P, { V_A: null, V_N: null, V_B: null })).toEqual({ ok: true, value: [] });
  });

  test("raiserror_vira_ProcedureFailed", async () => {
    const e = Object.assign(new Error("Crachá não cadastrado"), {
      name: "RequestError",
      code: "EREQUEST",
      number: 50000,
    });
    const { gateway } = montar(() => e);
    expect(await gateway.execute(P, { V_A: null, V_N: null, V_B: null })).toEqual({
      ok: false,
      error: { kind: "ProcedureFailed", message: "Crachá não cadastrado", number: 50000 },
    });
  });

  test("falha_ao_conectar_vira_DatabaseUnavailable_do_banco_certo", async () => {
    const falha = Object.assign(new Error("Login failed for user 'x'"), {
      name: "ConnectionError",
      code: "ELOGIN",
    });
    const { gateway } = montar(() => ({ recordsets: [[]] }), falha);
    expect(await gateway.execute(P, { V_A: null, V_N: null, V_B: null })).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "manbrape", reason: "login" },
    });
  });

  test("abort_durante_execucao_cancela_a_requisicao_no_driver", async () => {
    const { gateway, pools } = montar(() => new Promise<never>(() => {}));
    const ctrl = new AbortController();
    const pendente = gateway.execute(P, { V_A: null, V_N: null, V_B: null }, { signal: ctrl.signal });
    await Bun.sleep(0);
    ctrl.abort();
    expect(await pendente).toEqual({
      ok: false,
      error: { kind: "DatabaseUnavailable", database: "manbrape", reason: "cancelled" },
    });
    expect(pools[0]?.requests[0]?.canceladas).toBe(1);
  });

  test("signal_ja_abortado_nao_abre_conexao", async () => {
    const { gateway, pools } = montar(() => ({ recordsets: [[]] }));
    const ctrl = new AbortController();
    ctrl.abort();
    expect((await gateway.execute(P, { V_A: null, V_N: null, V_B: null }, { signal: ctrl.signal })).ok).toBe(
      false,
    );
    expect(pools).toHaveLength(0);
  });

  test("erro_desconhecido_do_driver_e_relancado_para_virar_Unexpected", async () => {
    const { gateway } = montar(() => new TypeError("bug"));
    await expect(gateway.execute(P, { V_A: null, V_N: null, V_B: null })).rejects.toThrow("bug");
  });

  test("health_reporta_up_ou_down_por_banco", async () => {
    const pools: PoolFalso[] = [];
    const registry = new PoolRegistry<MssqlPoolLike>((alias) => {
      const p = new PoolFalso(alias, () => ({}), alias === "ds" ? new Error("down") : undefined);
      pools.push(p);
      return p;
    });
    const gateway = new MssqlProcedureGateway(registry, TIPOS);
    expect(await gateway.health()).toEqual({ manbrape: "up", royce: "up", royceCtg: "up", ds: "down" });
  });
});
