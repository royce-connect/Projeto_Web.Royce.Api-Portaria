/**
 * T024: o catálogo de procedures confere com as chamadas REAIS do legado (golden de caracterização).
 * Oráculo: tests/contract/golden/legacy/*.json (campo `calls`), gerado executando src/ com mssql falso.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { CATALOGO } from "../../../src/application/procedures/catalog.ts";
import type { DatabaseAlias } from "../../../src/domain/database.ts";

type GoldenCall = { database: string; procedure: string; inputs: { name: string; type: string }[] };

const PASTA = `${import.meta.dir}/../../contract/golden/legacy`;
const BANCO_DO_LEGADO: Record<DatabaseAlias, string> = {
  manbrape: "manbrape_pro",
  royce: "royce",
  royceCtg: "royce_ctg",
  ds: "Airo_DsAruja_Pro",
};
const TIPO_DO_LEGADO = { varchar: "VarChar", int: "Int", image: "Image" } as const;

async function chamadasDoLegado(): Promise<GoldenCall[]> {
  const arquivos = readdirSync(PASTA).filter((f) => f.endsWith(".json"));
  const chamadas: GoldenCall[] = [];
  for (const f of arquivos)
    chamadas.push(...((await Bun.file(`${PASTA}/${f}`).json()) as { calls: GoldenCall[] }).calls);
  return chamadas;
}

describe("catálogo de procedures", () => {
  test("tem_as_9_procedures_do_data_model", () => {
    expect(
      Object.values(CATALOGO)
        .map((d) => d.name)
        .sort(),
    ).toEqual(
      [
        "SE_ROY_App_M_EmbarqueAponta",
        "SE_ROY_App_S_Sep1",
        "SE_ROY_App_S_Sep2",
        "Sc_Ger_I_Portaria",
        "Sc_Ger_M_PortariaArquivo",
        "Sc_Ger_S_Portaria_Doc",
        "Sc_Ger_S_Portaria_Doc_Entrada",
        "Sc_Ger_S_Portaria_Doc_Saida",
        "Sc_Mob_M_TesteCodigoBarra",
      ].sort(),
    );
  });

  test("cada_procedure_chamada_pelo_legado_bate_em_banco_parametros_ordem_e_tipo", async () => {
    const chamadas = await chamadasDoLegado();
    const vistas = new Set<string>();
    for (const call of chamadas) {
      const descritor = Object.values(CATALOGO).find((d) => d.name === call.procedure);
      expect(descritor, `procedure do legado ausente no catálogo: ${call.procedure}`).toBeDefined();
      if (descritor === undefined) continue;
      vistas.add(descritor.name);
      expect(BANCO_DO_LEGADO[descritor.database]).toBe(call.database);
      expect(Object.entries(descritor.params).map(([n, t]) => [n, TIPO_DO_LEGADO[t]])).toEqual(
        call.inputs.map((i) => [i.name, i.type]),
      );
    }
    expect(vistas.size, "toda procedure do catálogo precisa aparecer em algum golden").toBe(9);
  });
});
