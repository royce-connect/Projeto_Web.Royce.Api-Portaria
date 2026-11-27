/**
 * T035: canonicalização de rota (FR-002; research T-06). Oráculo: Express 4 (strict=false,
 * caseSensitive=false) — caixa indiferente e UMA barra final opcional; nada de decodificar ou colapsar.
 * Confirmado no golden `portaria.rota-minuscula-com-barra`.
 */
import { describe, expect, test } from "bun:test";
import { canonicalizePath, ROTAS_LEGADAS } from "../../../src/http/canonical-path.ts";

describe("canonicalizePath", () => {
  test("as_11_rotas_do_legado", () => {
    expect<string[]>([...ROTAS_LEGADAS].sort()).toEqual(
      [
        "/PedirDocumento",
        "/Documento",
        "/DadosDoc",
        "/InserirDocumento",
        "/Saida",
        "/Portaria",
        "/nf/nota",
        "/ds/nf/nota",
        "/separacao/pedidos",
        "/separacao/pedidos/item",
        "/UptimeRobot",
      ].sort(),
    );
  });

  test.each(
    ROTAS_LEGADAS.flatMap((r) =>
      [r, r.toLowerCase(), r.toUpperCase(), `${r}/`, `${r.toLowerCase()}/`].map((v) => [v, r]),
    ),
  )("%s → %s", (entrada, esperado) => {
    expect(canonicalizePath(entrada)).toBe(esperado);
  });

  test.each([
    ["/NaoExiste"],
    ["/"],
    [""],
    ["//Portaria"],
    ["/Portaria//"],
    ["/Port%61ria"],
    ["/separacao%2Fpedidos"],
    ["/separacao"],
    ["/separacao/pedidos/item/extra"],
    ["/health/ready"],
  ])("%s → undefined", (entrada) => {
    expect(canonicalizePath(entrada)).toBeUndefined();
  });
});
