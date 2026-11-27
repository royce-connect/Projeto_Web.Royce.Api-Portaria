/**
 * T006: varredura de segredos do gate (constituição, princípio VI; SC-006).
 * Os exemplos são montados por concatenação para que este arquivo não seja ele mesmo um achado.
 */
import { describe, expect, test } from "bun:test";
import { isScannedPath, scanText } from "../../../scripts/check-secrets.ts";

const ipLegado = ["191", "238", "219", "249"].join(".");
const senha = ["se", "gredo", "123"].join("");
const tokenApps = ["Royce", "App"].join("");

describe("scanText", () => {
  test("acusa_connection_string_com_senha_preenchida", () => {
    const achados = scanText("a.ts", `const c = "Server=x;Password=${senha};";`);
    expect(achados).toEqual([{ file: "a.ts", line: 1, rule: "senha-em-connection-string" }]);
  });

  test("acusa_pwd_e_user_id_preenchidos_sem_diferenciar_caixa", () => {
    const texto = ["linha ok", `pwd = ${senha}`, `USER ID=${["us", "uario"].join("")};`].join("\n");
    expect(scanText("b.md", texto).map((a) => [a.line, a.rule])).toEqual([
      [2, "senha-em-connection-string"],
      [3, "usuario-em-connection-string"],
    ]);
  });

  test("acusa_ip_de_banco_do_legado", () => {
    expect(scanText("c.ts", `host: "${ipLegado}"`)).toEqual([
      { file: "c.ts", line: 1, rule: "host-de-banco-do-legado" },
    ]);
  });

  test("acusa_token_literal_dos_apps", () => {
    expect(scanText("d.ts", `headers: { Authorization: "${tokenApps}" }`)).toEqual([
      { file: "d.ts", line: 1, rule: "token-literal-dos-apps" },
    ]);
  });

  test("mencao_ao_nome_do_padrao_em_documentacao_nao_dispara", () => {
    const doc =
      "detecta connection string com valor em `Password`/`Pwd`/`User Id`; ex.: `Password=`, `Pwd=` e `User Id=`";
    expect(scanText("tasks.md", doc)).toEqual([]);
  });

  test("placeholder_e_variavel_de_ambiente_nao_disparam", () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: o texto literal "${VAR}" é o caso testado
    const texto = ["Password=${DB_PASSWORD}", "Password=<senha>", "Password=***", "Password=;"].join("\n");
    expect(scanText("e.md", texto)).toEqual([]);
  });

  test("arquivo_limpo_nao_tem_achados", () => {
    expect(scanText("f.ts", "export const x = 1;\nconst y = 'olá, José';\n")).toEqual([]);
  });

  test("achado_nunca_carrega_o_valor", () => {
    const [achado] = scanText("g.ts", `Password=${senha}`);
    expect(JSON.stringify(achado)).not.toContain(senha);
  });
});

describe("isScannedPath", () => {
  test.each([
    ["app/src/main.ts", true],
    ["app/tests/unit/x.test.ts", true],
    ["specs/001-bun-elysia-rewrite/tasks.md", true],
    ["CLAUDE.md", true],
    [".specify/memory/constitution.md", true],
    ["src/Controllers/Portaria.js", false],
    [".claude/project/03-banco-de-dados.md", false],
    ["app/node_modules/x/index.js", false],
    ["app/bun.lock", false],
    ["package-lock.json", false],
  ])("%s → %p", (path, esperado) => {
    expect(isScannedPath(path)).toBe(esperado);
  });
});
