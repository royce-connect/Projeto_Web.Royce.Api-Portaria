/**
 * T027: classificação de erros do driver mssql 12 (contracts/error-mapping.md; R-04, R-08).
 * Formas reproduzidas de node_modules/mssql/lib/error (MSSQLError/RequestError/ConnectionError):
 * `code` vem do erro original quando existe; RequestError copia info.number/serverName.
 */
import { describe, expect, test } from "bun:test";
import { classifyDriverError } from "../../../src/infrastructure/sql/classify-error.ts";

function erroDoDriver(name: string, code: string, message: string, extra: Record<string, unknown> = {}) {
  return Object.assign(new Error(message), { name, code, ...extra });
}

const raiserror = (mensagem: string, numero: number) =>
  erroDoDriver("RequestError", "EREQUEST", mensagem, {
    number: numero,
    serverName: "SRV-PRODUCAO-01",
    procName: "Sc_Ger_I_Portaria",
    originalError: {
      message: mensagem,
      info: { message: mensagem, number: numero, serverName: "SRV-PRODUCAO-01" },
    },
  });

describe("classifyDriverError", () => {
  test("raiserror_vira_ProcedureFailed_com_mensagem_e_numero", () => {
    expect(classifyDriverError(raiserror("Crachá não cadastrado", 50000), "manbrape")).toEqual({
      kind: "ProcedureFailed",
      message: "Crachá não cadastrado",
      number: 50000,
    });
  });

  test("erro_sql_do_sistema_dentro_da_procedure_tambem_e_repassado_como_o_legado_fazia", () => {
    const fk = raiserror("The INSERT statement conflicted with the FOREIGN KEY constraint", 547);
    expect(classifyDriverError(fk, "manbrape")).toEqual({
      kind: "ProcedureFailed",
      message: "The INSERT statement conflicted with the FOREIGN KEY constraint",
      number: 547,
    });
  });

  test("resultado_nunca_carrega_serverName_nem_procName", () => {
    const json = JSON.stringify(classifyDriverError(raiserror("x", 50000), "manbrape"));
    expect(json).not.toContain("SRV-PRODUCAO-01");
    expect(json).not.toContain("procName");
  });

  test.each([
    ["ConnectionError", "ELOGIN", "login"],
    ["ConnectionError", "ETIMEOUT", "timeout"],
    ["RequestError", "ETIMEOUT", "timeout"],
    ["RequestError", "ECANCEL", "cancelled"],
    ["RequestError", "EABORT", "cancelled"],
    ["ConnectionError", "ESOCKET", "connect"],
    ["ConnectionError", "EINSTLOOKUP", "connect"],
    ["ConnectionError", "ECONNRESET", "connect"],
    ["ConnectionError", "ECONNCLOSED", "closed"],
    ["ConnectionError", "ENOTOPEN", "closed"],
    ["RequestError", "ENOCONN", "closed"],
    ["ConnectionError", "ECODIGO_NOVO", "connect"],
  ] as const)("%s %s → DatabaseUnavailable(%s)", (name, code, reason) => {
    const e = erroDoDriver(name, code, "Login failed for user 'usuario_x' on SRV-PRODUCAO-01");
    const r = classifyDriverError(e, "royce");
    expect(r).toEqual({ kind: "DatabaseUnavailable", database: "royce", reason });
    expect(JSON.stringify(r)).not.toContain("usuario_x");
  });

  test("conexao_com_originalError_sem_info_que_derrubava_o_legado_e_classificada_R04", () => {
    const e = erroDoDriver("ConnectionError", "ESOCKET", "Failed to connect", {
      originalError: { message: "Could not connect (sequence)" },
    });
    expect(classifyDriverError(e, "ds")).toEqual({
      kind: "DatabaseUnavailable",
      database: "ds",
      reason: "connect",
    });
  });

  test("raiserror_sem_numero_numerico_usa_zero", () => {
    const e = erroDoDriver("RequestError", "EREQUEST", "falha", { number: "ETIMEOUTX" });
    expect(classifyDriverError(e, "manbrape")).toEqual({
      kind: "ProcedureFailed",
      message: "falha",
      number: 0,
    });
  });

  test.each([
    ["bug de programação", new TypeError("x is undefined")],
    [
      "parâmetro inválido (EPARAM) que a validação deveria ter barrado",
      erroDoDriver("RequestError", "EPARAM", "x"),
    ],
    ["string", "falha em texto"],
    ["null", null],
    ["objeto qualquer", { a: 1 }],
  ])("nao_classifica_%s (vira Unexpected na camada de cima)", (_, e) => {
    expect(classifyDriverError(e, "manbrape")).toBeUndefined();
  });
});
