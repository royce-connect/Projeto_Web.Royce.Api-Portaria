/**
 * `bun run characterize` (T012): executa o oráculo do legado.
 * 1. Instala as dependências do legado na raiz (`npm ci --ignore-scripts`) se faltarem — só instala pacotes.
 * 2. Roda os checks do mssql falso e do guard (`node --test *.check.cjs`).
 * 3. Roda o harness, que compara (ou regrava, com UPDATE_SNAPSHOTS=1) os golden.
 * O legado roda SEMPRE com mssql falso e guard de rede; nunca acessa banco.
 */
import { existsSync, readdirSync } from "node:fs";

const APP = `${import.meta.dir}/..`;
const RAIZ = `${APP}/..`;
const PASTA = `${APP}/tests/characterization`;

function rodar(cmd: string[], cwd: string): number {
  return Bun.spawnSync({ cmd, cwd, stdout: "inherit", stderr: "inherit", env: process.env }).exitCode;
}

if (!existsSync(`${RAIZ}/node_modules/express/package.json`)) {
  console.log("characterize: instalando dependências do legado (npm ci --ignore-scripts)");
  if (rodar(["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"], RAIZ) !== 0) process.exit(1);
}

// Todos os *.check.cjs da pasta (mssql falso, guard e, desde a spec 002, as regras de imagem do legado)
const checks = readdirSync(PASTA)
  .filter((f) => f.endsWith(".check.cjs"))
  .sort()
  .map((f) => `${PASTA}/${f}`);
if (rodar(["node", "--test", ...checks], APP) !== 0) process.exit(1);
process.exit(rodar(["node", `${PASTA}/legacy-harness.cjs`], APP));
