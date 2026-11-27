/**
 * T014: contracts/procedure-gateway.md garantia 1 — parâmetros têm exatamente as chaves e tipos do descritor.
 * As linhas com @ts-expect-error PRECISAM falhar na compilação; se a tipagem afrouxar, `tsc --noEmit`
 * acusa "Unused '@ts-expect-error' directive" e o gate (bun run check) fica vermelho.
 */
import { describe, expect, test } from "bun:test";
import { defineProcedure, type ParamsOf } from "../../../src/application/ports/procedure-gateway.ts";

const Exemplo = defineProcedure({
  database: "manbrape",
  name: "Sc_Exemplo",
  params: { V_Texto: "varchar", V_Numero: "int", V_Arquivo: "image" },
});

type P = ParamsOf<typeof Exemplo>;

describe("ParamsOf", () => {
  test("aceita_exatamente_as_chaves_com_tipos_corretos_e_null", () => {
    const completo: P = { V_Texto: "a", V_Numero: 1, V_Arquivo: new Uint8Array([1]) };
    const nulos: P = { V_Texto: null, V_Numero: null, V_Arquivo: null };
    expect([completo, nulos]).toHaveLength(2);
  });

  test("recusa_chave_faltando_sobrando_e_tipo_errado_em_tempo_de_compilacao", () => {
    // @ts-expect-error chave faltando (V_Arquivo)
    const faltando: P = { V_Texto: "a", V_Numero: 1 };
    // @ts-expect-error chave sobrando
    const sobrando: P = { V_Texto: "a", V_Numero: 1, V_Arquivo: null, V_Extra: "x" };
    // @ts-expect-error número em parâmetro varchar
    const textoErrado: P = { V_Texto: 1, V_Numero: 1, V_Arquivo: null };
    // @ts-expect-error texto em parâmetro int (conversão é responsabilidade de domain/values)
    const intErrado: P = { V_Texto: "a", V_Numero: "1", V_Arquivo: null };
    // @ts-expect-error undefined não é aceito: ausente é null explícito
    const indefinido: P = { V_Texto: undefined, V_Numero: 1, V_Arquivo: null };
    expect([faltando, sobrando, textoErrado, intErrado, indefinido]).toHaveLength(5);
  });

  test("descritor_e_imutavel_e_preserva_banco_nome_e_parametros", () => {
    expect(Exemplo).toEqual({
      database: "manbrape",
      name: "Sc_Exemplo",
      params: { V_Texto: "varchar", V_Numero: "int", V_Arquivo: "image" },
    });
    expect(Object.isFrozen(Exemplo)).toBe(true);
    expect(Object.isFrozen(Exemplo.params)).toBe(true);
  });
});
