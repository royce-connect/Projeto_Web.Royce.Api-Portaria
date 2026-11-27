/** T033: logger JSON (research T-10; FR-023; constituição VI e VII). Relógio injetado. */
import { describe, expect, test } from "bun:test";
import { createJsonLogger, mascarar } from "../../../src/infrastructure/logging/json-logger.ts";

function capturar() {
  const linhas: string[] = [];
  const logger = createJsonLogger({
    write: (l) => linhas.push(l),
    clock: () => Date.UTC(2026, 10, 25, 12, 0, 0),
  });
  return { logger, linhas, ultima: () => JSON.parse(linhas.at(-1) ?? "null") as Record<string, unknown> };
}

describe("json-logger", () => {
  test("uma_linha_json_por_evento_com_campos_padrao", () => {
    const { logger, linhas, ultima } = capturar();
    logger.log("info", "http.request", {
      requestId: "req-1",
      route: "/Portaria",
      status: 200,
      durationMs: 12,
      procedure: "Sc_Ger_I_Portaria",
      errorKind: undefined,
    });
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).not.toContain("\n");
    expect(ultima()).toEqual({
      ts: "2026-11-25T12:00:00.000Z",
      level: "info",
      event: "http.request",
      requestId: "req-1",
      route: "/Portaria",
      status: 200,
      durationMs: 12,
      procedure: "Sc_Ger_I_Portaria",
    });
  });

  test("documento_cracha_e_placa_sao_mascarados", () => {
    const { logger, ultima } = capturar();
    logger.log("info", "x", { Documento: "11122233344", cracha: "123456", PLACA: "ABC1D23" });
    expect(ultima()).toMatchObject({ Documento: "********344", cracha: "***456", PLACA: "****D23" });
  });

  test("conteudo_de_arquivo_tokens_e_senhas_nunca_sao_logados", () => {
    const { logger, linhas } = capturar();
    logger.log("error", "x", {
      Arquivo_64: "AAAA-SEGREDO-1",
      Conteudo: "AAAA-SEGREDO-2",
      authorization: "SEGREDO-3",
      token: "SEGREDO-4",
      password: "SEGREDO-5",
      senha: "SEGREDO-6",
    });
    expect(linhas[0]).not.toContain("SEGREDO");
    expect(JSON.parse(linhas[0] ?? "{}")).toEqual({
      ts: "2026-11-25T12:00:00.000Z",
      level: "error",
      event: "x",
    });
  });

  test("campos_padrao_nao_podem_ser_sobrescritos", () => {
    const { logger, ultima } = capturar();
    logger.log("warn", "evento", { ts: "falso", level: "info", event: "outro" });
    expect(ultima()).toMatchObject({ ts: "2026-11-25T12:00:00.000Z", level: "warn", event: "evento" });
  });

  test.each([
    ["", ""],
    ["1", "*"],
    ["123", "***"],
    ["1234", "*234"],
    [null, null],
  ])("mascarar(%p) → %p", (entrada, saida) => {
    expect(mascarar(entrada)).toBe(saida);
  });
});
