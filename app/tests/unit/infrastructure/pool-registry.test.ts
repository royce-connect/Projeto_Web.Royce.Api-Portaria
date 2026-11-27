/**
 * T029: PoolRegistry — um pool por banco, conexão sob demanda com single-flight (R-03; data-model.md,
 * "Estados e transições: Pool por banco"). Fábrica de pool falsa: nenhum socket é aberto.
 */
import { describe, expect, test } from "bun:test";
import type { DatabaseAlias } from "../../../src/domain/database.ts";
import { type PoolLike, PoolRegistry } from "../../../src/infrastructure/sql/pool-registry.ts";

class PoolFalso implements PoolLike {
  conexoes = 0;
  fechamentos = 0;
  private ouvintes: ((e: unknown) => void)[] = [];

  constructor(
    readonly alias: DatabaseAlias,
    private readonly conectar: () => Promise<void>,
  ) {}

  async connect(): Promise<unknown> {
    this.conexoes += 1;
    await this.conectar();
    return this;
  }

  async close(): Promise<unknown> {
    this.fechamentos += 1;
    return undefined;
  }

  on(_evento: "error", ouvinte: (e: unknown) => void): unknown {
    this.ouvintes.push(ouvinte);
    return this;
  }

  emitirErro(e: unknown) {
    for (const o of this.ouvintes) o(e);
  }
}

function fabrica(conectar: (alias: DatabaseAlias, tentativa: number) => Promise<void> = async () => {}) {
  const criados: PoolFalso[] = [];
  const tentativas = new Map<DatabaseAlias, number>();
  const criar = (alias: DatabaseAlias) => {
    const n = (tentativas.get(alias) ?? 0) + 1;
    tentativas.set(alias, n);
    const pool = new PoolFalso(alias, () => conectar(alias, n));
    criados.push(pool);
    return pool;
  };
  return { criar, criados };
}

/** Segura todas as conexões até liberar(); libera TODAS (um teste nunca pode ficar pendurado). */
function portao() {
  const pendentes: (() => void)[] = [];
  return {
    esperar: () => new Promise<void>((r) => pendentes.push(r)),
    liberar: () => {
      for (const r of pendentes.splice(0)) r();
    },
  };
}

describe("PoolRegistry", () => {
  test("cria_um_pool_por_banco_e_reutiliza", async () => {
    const f = fabrica();
    const reg = new PoolRegistry(f.criar);
    const a = await reg.get("royce");
    const b = await reg.get("royce");
    const c = await reg.get("ds");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(f.criados.map((p) => p.alias)).toEqual(["royce", "ds"]);
  });

  test("single_flight_10_chamadas_simultaneas_abrem_uma_conexao", async () => {
    const p = portao();
    const f = fabrica(p.esperar);
    const reg = new PoolRegistry(f.criar);
    const pendentes = Array.from({ length: 10 }, () => reg.get("manbrape"));
    p.liberar();
    const pools = await Promise.all(pendentes);
    expect(new Set(pools).size).toBe(1);
    expect(f.criados).toHaveLength(1);
    expect(f.criados[0]?.conexoes).toBe(1);
  });

  test("falha_de_conexao_nao_fica_em_cache_e_a_proxima_chamada_tenta_de_novo", async () => {
    const f = fabrica(async (_alias, tentativa) => {
      if (tentativa === 1) throw Object.assign(new Error("down"), { code: "ESOCKET" });
    });
    const reg = new PoolRegistry(f.criar);
    await expect(reg.get("royce")).rejects.toThrow("down");
    const pool = await reg.get("royce");
    expect(f.criados).toHaveLength(2);
    expect(pool).toBe(f.criados[1] as PoolFalso);
    expect(f.criados[0]?.fechamentos).toBe(1);
  });

  test("erro_emitido_pelo_pool_conectado_o_descarta_sem_afetar_outro_banco", async () => {
    const f = fabrica();
    const reg = new PoolRegistry(f.criar);
    const royce = (await reg.get("royce")) as PoolFalso;
    const ds = await reg.get("ds");
    royce.emitirErro(new Error("conexão caiu"));
    const novoRoyce = await reg.get("royce");
    expect(novoRoyce).not.toBe(royce);
    expect(await reg.get("ds")).toBe(ds);
    expect(royce.fechamentos).toBe(1);
  });

  test("estado_por_banco_reflete_conectado_ou_nao", async () => {
    const reg = new PoolRegistry(fabrica().criar);
    await reg.get("ds");
    expect(reg.connected()).toEqual({ manbrape: false, royce: false, royceCtg: false, ds: true });
  });

  test("closeAll_fecha_todos_e_bloqueia_novos_pedidos", async () => {
    const f = fabrica();
    const reg = new PoolRegistry(f.criar);
    await reg.get("royce");
    await reg.get("royceCtg");
    await reg.closeAll();
    expect(f.criados.map((p) => p.fechamentos)).toEqual([1, 1]);
    await expect(reg.get("royce")).rejects.toThrow("PoolRegistry fechado");
    await reg.closeAll();
  });

  test("close_durante_conexao_em_andamento_fecha_o_pool_que_chega_depois", async () => {
    const p = portao();
    const f = fabrica(p.esperar);
    const reg = new PoolRegistry(f.criar);
    const pendente = reg.get("royce");
    const fechando = reg.closeAll();
    p.liberar();
    await expect(pendente).rejects.toThrow("PoolRegistry fechado");
    await fechando;
    expect(f.criados[0]?.fechamentos).toBe(1);
  });
});
