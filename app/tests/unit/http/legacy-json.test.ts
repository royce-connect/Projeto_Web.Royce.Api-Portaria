/**
 * T037: serialização no formato do legado (FR-003; research T-07).
 * Oráculo: golden `pedirdocumento.sucesso` (Express res.json executado sobre as mesmas linhas).
 */
import { describe, expect, test } from "bun:test";
import { legacyJsonString } from "../../../src/http/legacy-json.ts";
import { decodeTagged } from "../../../src/infrastructure/sql/tagged-json.ts";

const CENARIOS = `${import.meta.dir}/../../contract/scenarios.json`;
const GOLDEN = `${import.meta.dir}/../../contract/golden/legacy/pedirdocumento.sucesso.json`;

describe("legacyJsonString", () => {
  test("mesmas_linhas_do_golden_serializam_igual_ao_express", async () => {
    const cenarios = (await Bun.file(CENARIOS).json()) as { fixtures: { linhaDocumento: unknown } };
    const golden = (await Bun.file(GOLDEN).json()) as { response: { body: unknown } };
    const linhas = [decodeTagged(cenarios.fixtures.linhaDocumento)];
    expect(JSON.parse(legacyJsonString(linhas))).toEqual(golden.response.body);
  });

  test("uint8array_vira_objeto_buffer_como_no_node", () => {
    expect(legacyJsonString({ c: new Uint8Array([1, 255]) })).toBe('{"c":{"type":"Buffer","data":[1,255]}}');
    expect(legacyJsonString({ c: Buffer.from([1, 255]) })).toBe('{"c":{"type":"Buffer","data":[1,255]}}');
  });

  test("data_em_iso_utc_bigint_em_texto_e_null_preservado", () => {
    expect(legacyJsonString([{ d: new Date("2024-01-24T12:05:00Z"), g: 9007199254740993n, n: null }])).toBe(
      '[{"d":"2024-01-24T12:05:00.000Z","g":"9007199254740993","n":null}]',
    );
  });

  test("texto_com_unicode_e_aspas_segue_o_json_stringify", () => {
    expect(legacyJsonString({ t: 'José "D\'Ávila" 😀\r\n' })).toBe(
      JSON.stringify({ t: 'José "D\'Ávila" 😀\r\n' }),
    );
  });

  test("lista_vazia", () => {
    expect(legacyJsonString([])).toBe("[]");
  });
});
