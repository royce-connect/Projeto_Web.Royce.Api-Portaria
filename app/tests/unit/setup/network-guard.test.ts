/**
 * T004: o guard de rede (preload de todos os testes) impede qualquer conexão fora do loopback.
 * Oráculo: constituição, princípio I (os únicos bancos existentes são de produção).
 * IP usado: 203.0.113.10 (TEST-NET-3, RFC 5737), nunca um host real.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import net from "node:net";
import tls from "node:tls";
import { isNetworkGuardInstalled, NetworkGuardError } from "../../setup/network-guard.ts";

const EXTERNO = "203.0.113.10";

/** Percorre originalError / cause / errors (AggregateError) em largura. */
function cadeiaDeErros(raiz: unknown): unknown[] {
  const vistos: unknown[] = [];
  const fila: unknown[] = [raiz];
  while (fila.length > 0 && vistos.length < 50) {
    const atual = fila.shift();
    if (atual === undefined || atual === null || vistos.includes(atual)) continue;
    vistos.push(atual);
    if (typeof atual === "object") {
      const o = atual as { originalError?: unknown; cause?: unknown; errors?: unknown };
      fila.push(o.originalError, o.cause);
      if (Array.isArray(o.errors)) fila.push(...o.errors);
    }
  }
  return vistos;
}

describe("guard de rede", () => {
  let server: ReturnType<typeof Bun.serve>;

  beforeAll(() => {
    server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("ok") });
  });

  afterAll(() => {
    server.stop(true);
  });

  test("esta_instalado_pelo_preload", () => {
    expect(isNetworkGuardInstalled()).toBe(true);
    expect(process.env["APP_ENV"]).toBe("test");
  });

  test("net_connect_para_host_externo_e_bloqueado_sem_tocar_a_rede", () => {
    expect(() => net.connect({ host: EXTERNO, port: 1433 })).toThrow(NetworkGuardError);
    expect(() => net.connect(1433, EXTERNO)).toThrow(NetworkGuardError);
    expect(() => new net.Socket().connect(1433, EXTERNO)).toThrow(NetworkGuardError);
  });

  test("hostname_externo_tambem_e_bloqueado", () => {
    expect(() => net.connect({ host: "exemplo.invalid", port: 1433 })).toThrow(NetworkGuardError);
  });

  test("tls_connect_para_host_externo_e_bloqueado", () => {
    expect(() => tls.connect({ host: EXTERNO, port: 443 })).toThrow(NetworkGuardError);
  });

  test("fetch_para_host_externo_e_bloqueado", async () => {
    await expect(fetch(`http://${EXTERNO}/`)).rejects.toBeInstanceOf(NetworkGuardError);
    await expect(fetch(new Request(`https://${EXTERNO}/x`))).rejects.toBeInstanceOf(NetworkGuardError);
  });

  test("bun_connect_para_host_externo_e_bloqueado", async () => {
    await expect(
      Bun.connect({ hostname: EXTERNO, port: 1433, socket: { data() {} } }),
    ).rejects.toBeInstanceOf(NetworkGuardError);
  });

  test("driver_mssql_real_e_barrado_antes_de_abrir_socket", async () => {
    const { default: sql } = await import("mssql");
    const pool = new sql.ConnectionPool({
      server: EXTERNO,
      port: 1433,
      database: "qualquer",
      user: "u",
      password: "p",
      connectionTimeout: 3000,
      options: { encrypt: false, trustServerCertificate: true },
    });
    const inicio = performance.now();
    const erro = await pool.connect().then(
      () => undefined,
      (e: unknown) => e,
    );
    // tedious reembrulha o erro (ConnectionError → AggregateError "Could not connect (sequence)");
    // a prova é achar o NetworkGuardError na cadeia de causas, não comparar texto.
    expect(cadeiaDeErros(erro).some((e) => e instanceof NetworkGuardError)).toBe(true);
    expect(performance.now() - inicio).toBeLessThan(2500);
    await pool.close().catch(() => undefined);
  });

  test("mensagem_explica_a_trava", () => {
    try {
      net.connect({ host: EXTERNO, port: 1433 });
      throw new Error("deveria ter bloqueado");
    } catch (e) {
      expect(e).toBeInstanceOf(NetworkGuardError);
      expect((e as Error).message).toContain(EXTERNO);
      expect((e as Error).message).toContain("loopback");
    }
  });

  test("loopback_continua_permitido_por_fetch", async () => {
    for (const host of ["127.0.0.1", "localhost"]) {
      const res = await fetch(`http://${host}:${server.port}/`);
      expect(await res.text()).toBe("ok");
    }
  });

  test("loopback_continua_permitido_por_net_connect", async () => {
    const conectou = await new Promise<boolean>((resolve, reject) => {
      const s = net.connect({ host: "127.0.0.1", port: Number(server.port) }, () => {
        s.end();
        resolve(true);
      });
      s.on("error", reject);
    });
    expect(conectou).toBe(true);
  });

  test("falha_ao_carregar_fora_do_ambiente_de_teste", () => {
    const proc = Bun.spawnSync({
      cmd: [process.execPath, "-e", "await import('./tests/setup/network-guard.ts')"],
      cwd: `${import.meta.dir}/../../..`,
      env: { ...process.env, APP_ENV: "production" },
      stderr: "pipe",
      stdout: "pipe",
    });
    expect(proc.exitCode).not.toBe(0);
    expect(proc.stderr.toString()).toContain("APP_ENV=test");
  });
});
