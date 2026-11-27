/**
 * T021: loadConfig (data-model.md AppConfig; research T-08; FR-021, FR-022, FR-024).
 * Técnicas: tabela de decisão (APP_ENV × DB_DRIVER × APP_DB_ALLOW_REAL), valor-limite (PORT), negativos.
 */
import { describe, expect, test } from "bun:test";
import { type Env, loadConfig } from "../../../src/infrastructure/config/config.ts";

const SENHA = "S3nh@-Que-Nao-Pode-Vazar";
const existe = (p: string) => p === "fixtures/dev.json";

function bancos(prefixos = ["MANBRAPE", "ROYCE", "ROYCE_CTG", "DS"]): Env {
  const env: Env = {};
  for (const p of prefixos) {
    env[`DB_${p}_HOST`] = `host-${p.toLowerCase()}.local`;
    env[`DB_${p}_PORT`] = "1433";
    env[`DB_${p}_NAME`] = `banco_${p.toLowerCase()}`;
    env[`DB_${p}_USER`] = "api_portaria";
    env[`DB_${p}_PASSWORD`] = SENHA;
  }
  return env;
}

const baseFake: Env = {
  APP_ENV: "development",
  DB_DRIVER: "fake",
  DB_FAKE_FIXTURES: "fixtures/dev.json",
  API_CLIENT_TOKENS: "token-a, token-b",
};

const baseReal: Env = {
  APP_ENV: "production",
  DB_DRIVER: "mssql",
  APP_DB_ALLOW_REAL: "1",
  API_CLIENT_TOKENS: "token-a",
  ...bancos(),
};

function erros(env: Env): string[] {
  const r = loadConfig(env, existe);
  if (r.ok) throw new Error("esperava erro de configuração");
  return [...r.error.messages];
}

function semVazamento(env: Env, mensagens: string[]) {
  const texto = mensagens.join("\n");
  for (const [chave, valor] of Object.entries(env)) {
    if (
      valor !== undefined &&
      valor.length >= 3 &&
      !["fake", "mssql", "production", "development", "test"].includes(valor)
    ) {
      expect(texto.includes(valor), `mensagem vazou o valor de ${chave}`).toBe(false);
    }
  }
}

describe("loadConfig: padrões", () => {
  test("fake_em_desenvolvimento_usa_os_padroes", () => {
    const r = loadConfig(baseFake, existe);
    expect(r).toEqual({
      ok: true,
      value: {
        env: "development",
        port: 3333,
        legacyCompat: true,
        clientTokens: ["token-a", "token-b"],
        db: { driver: "fake", fixturesPath: "fixtures/dev.json" },
        dbRequestTimeoutMs: 15000,
        httpTimeoutMs: 30000,
        bodyLimitBytes: 20 * 1024 * 1024,
      },
    });
  });

  test("mssql_liberado_monta_as_quatro_conexoes_com_encrypt_ligado_por_padrao", () => {
    const r = loadConfig(baseReal, existe);
    if (!r.ok) throw new Error(r.error.messages.join("; "));
    expect(r.value.db.driver).toBe("mssql");
    if (r.value.db.driver !== "mssql") return;
    expect(Object.keys(r.value.db.connections).sort()).toEqual(["ds", "manbrape", "royce", "royceCtg"]);
    expect(r.value.db.connections.royceCtg).toEqual({
      host: "host-royce_ctg.local",
      port: 1433,
      database: "banco_royce_ctg",
      user: "api_portaria",
      password: SENHA,
      encrypt: true,
      trustServerCertificate: false,
    });
  });

  test("valores_explicitos_sobrescrevem_padroes", () => {
    const r = loadConfig(
      {
        ...baseFake,
        PORT: "3334",
        LEGACY_COMPAT: "false",
        DB_REQUEST_TIMEOUT_MS: "5000",
        HTTP_TIMEOUT_MS: "10000",
        BODY_LIMIT_BYTES: "1024",
      },
      existe,
    );
    expect(
      r.ok && [
        r.value.port,
        r.value.legacyCompat,
        r.value.dbRequestTimeoutMs,
        r.value.httpTimeoutMs,
        r.value.bodyLimitBytes,
      ],
    ).toEqual([3334, false, 5000, 10000, 1024]);
  });
});

describe("loadConfig: trava de banco (FR-022, constituição I)", () => {
  test("mssql_sem_APP_DB_ALLOW_REAL_e_recusado", () => {
    const env = { ...baseReal, APP_DB_ALLOW_REAL: undefined };
    const msgs = erros(env);
    expect(msgs).toContain("APP_DB_ALLOW_REAL=1 é obrigatório para DB_DRIVER=mssql (acesso a banco real)");
    semVazamento(env, msgs);
  });

  test.each([["0"], ["true"], ["yes"], [""]])("APP_DB_ALLOW_REAL=%p não libera", (valor) => {
    expect(erros({ ...baseReal, APP_DB_ALLOW_REAL: valor })).toContain(
      "APP_DB_ALLOW_REAL=1 é obrigatório para DB_DRIVER=mssql (acesso a banco real)",
    );
  });

  test("fake_em_producao_e_recusado", () => {
    expect(erros({ ...baseFake, APP_ENV: "production" })).toContain(
      "DB_DRIVER=fake não é permitido com APP_ENV=production",
    );
  });

  test("fake_sem_arquivo_de_fixtures_existente_e_recusado", () => {
    expect(erros({ ...baseFake, DB_FAKE_FIXTURES: "nao/existe.json" })).toContain(
      "DB_FAKE_FIXTURES aponta para arquivo inexistente",
    );
    expect(erros({ ...baseFake, DB_FAKE_FIXTURES: undefined })).toContain(
      "DB_FAKE_FIXTURES é obrigatório para DB_DRIVER=fake",
    );
  });
});

describe("loadConfig: validação (FR-021: cita a variável, nunca o valor)", () => {
  test.each([
    [{ APP_ENV: undefined }, "APP_ENV é obrigatório (test | development | production)"],
    [{ APP_ENV: "homolog" }, "APP_ENV inválido (test | development | production)"],
    [{ DB_DRIVER: undefined }, "DB_DRIVER é obrigatório (mssql | fake)"],
    [{ DB_DRIVER: "postgres" }, "DB_DRIVER inválido (mssql | fake)"],
    [{ API_CLIENT_TOKENS: undefined }, "API_CLIENT_TOKENS é obrigatório (lista separada por vírgula)"],
    [{ API_CLIENT_TOKENS: " , ," }, "API_CLIENT_TOKENS não tem nenhum token"],
    [{ PORT: "0" }, "PORT deve ser inteiro entre 1 e 65535"],
    [{ PORT: "65536" }, "PORT deve ser inteiro entre 1 e 65535"],
    [{ PORT: "33a" }, "PORT deve ser inteiro entre 1 e 65535"],
    [{ LEGACY_COMPAT: "talvez" }, "LEGACY_COMPAT deve ser true ou false"],
    [{ DB_REQUEST_TIMEOUT_MS: "-1" }, "DB_REQUEST_TIMEOUT_MS deve ser inteiro positivo"],
    [{ HTTP_TIMEOUT_MS: "0" }, "HTTP_TIMEOUT_MS deve ser inteiro positivo"],
    [{ BODY_LIMIT_BYTES: "1.5" }, "BODY_LIMIT_BYTES deve ser inteiro positivo"],
  ])("%p → %p", (patch, mensagem) => {
    const env = { ...baseFake, ...patch };
    const msgs = erros(env);
    expect(msgs).toContain(mensagem);
    semVazamento(env, msgs);
  });

  test("PORT_nos_limites_1_e_65535_e_aceito", () => {
    expect(loadConfig({ ...baseFake, PORT: "1" }, existe).ok).toBe(true);
    expect(loadConfig({ ...baseFake, PORT: "65535" }, existe).ok).toBe(true);
  });

  test("tokens_repetidos_e_espacos_sao_normalizados", () => {
    const r = loadConfig({ ...baseFake, API_CLIENT_TOKENS: " a ,a, b " }, existe);
    expect(r.ok && r.value.clientTokens).toEqual(["a", "b"]);
  });

  test("banco_incompleto_lista_cada_variavel_faltante_sem_mostrar_senha", () => {
    const env = { ...baseReal, DB_ROYCE_HOST: undefined, DB_DS_PORT: "x", DB_MANBRAPE_ENCRYPT: "sim" };
    const msgs = erros(env);
    expect(msgs).toEqual(
      expect.arrayContaining([
        "DB_ROYCE_HOST é obrigatório para DB_DRIVER=mssql",
        "DB_DS_PORT deve ser inteiro entre 1 e 65535",
        "DB_MANBRAPE_ENCRYPT deve ser true ou false",
      ]),
    );
    semVazamento(env, msgs);
    expect(msgs.join("\n")).not.toContain(SENHA);
  });

  test("varios_erros_sao_reportados_juntos", () => {
    expect(erros({ APP_ENV: "x", DB_DRIVER: "y" }).length).toBeGreaterThanOrEqual(3);
  });
});
