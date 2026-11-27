/**
 * Varredura de segredos (T007; constituição, princípio VI; SC-006).
 *
 * Escopo: código novo (`app/`), specs, `.specify/memory` e o `CLAUDE.md` da raiz. O legado (`src/`) tem
 * credenciais conhecidas (R-01) e fica fora até o corte; `.claude/` é documentação local do agente.
 * Saída: `arquivo:linha regra`, nunca o valor encontrado.
 */

export type Finding = { file: string; line: number; rule: string };

// Valores literais (não placeholder/variável): não começam com aspas, crase, espaço, ;, $, < ou *.
const VALOR = String.raw`\s*=\s*[^\s;"'\x60$<*][^\s;"'\x60]*`;

// Montados por partes para que este arquivo não seja um achado de si mesmo.
const IPS_DO_LEGADO = [
  ["191", "238", "219", "249"],
  ["191", "252", "157", "184"],
  ["191", "242", "243", "14"],
].map((partes) => partes.join("\\."));
const TOKEN_DOS_APPS = ["Royce", "App"].join("");

const REGRAS: ReadonlyArray<{ rule: string; pattern: RegExp }> = [
  { rule: "senha-em-connection-string", pattern: new RegExp(String.raw`\b(password|pwd)${VALOR}`, "i") },
  { rule: "usuario-em-connection-string", pattern: new RegExp(String.raw`\buser\s+id${VALOR}`, "i") },
  { rule: "host-de-banco-do-legado", pattern: new RegExp(String.raw`\b(${IPS_DO_LEGADO.join("|")})\b`) },
  { rule: "token-literal-dos-apps", pattern: new RegExp(String.raw`\b${TOKEN_DOS_APPS}\b`) },
];

export function scanText(file: string, content: string): Finding[] {
  const achados: Finding[] = [];
  content.split(/\r?\n/).forEach((texto, indice) => {
    for (const { rule, pattern } of REGRAS) {
      if (pattern.test(texto)) achados.push({ file, line: indice + 1, rule });
    }
  });
  return achados;
}

const LOCKFILES = /(^|\/)(bun\.lockb?|package-lock\.json)$/;

export function isScannedPath(path: string): boolean {
  const p = path.replaceAll("\\", "/");
  if (p.includes("/node_modules/") || LOCKFILES.test(p)) return false;
  return (
    p.startsWith("app/") || p.startsWith("specs/") || p.startsWith(".specify/memory/") || p === "CLAUDE.md"
  );
}

async function main(): Promise<number> {
  const raiz = `${import.meta.dir}/../..`;
  const git = Bun.spawnSync({
    cmd: ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
    cwd: raiz,
    stdout: "pipe",
  });
  if (git.exitCode !== 0) {
    console.error("check-secrets: falha ao listar arquivos com git ls-files");
    return 2;
  }
  const arquivos = git.stdout
    .toString()
    .split("\n")
    .filter((p) => p !== "" && isScannedPath(p));
  const achados: Finding[] = [];
  for (const arquivo of arquivos) {
    const handle = Bun.file(`${raiz}/${arquivo}`);
    if (!(await handle.exists())) continue;
    achados.push(...scanText(arquivo, await handle.text()));
  }
  for (const a of achados) console.error(`${a.file}:${a.line} ${a.rule}`);
  console.log(`check-secrets: ${arquivos.length} arquivos, ${achados.length} achado(s)`);
  return achados.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exit(await main());
