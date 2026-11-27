/**
 * Gate local `bun run check` (T008; constituição: Fluxo de Desenvolvimento e Quality Gates).
 * Ordem: tipos → lint → testes com cobertura → cobertura por pasta → segredos → trava de banco.
 * Para na primeira etapa vermelha e diz qual foi.
 */
import { coverageByPrefix } from "./coverage.ts";

const APP = `${import.meta.dir}/..`;
const RAIZ = `${APP}/..`;
const LCOV = `${RAIZ}/.work/coverage/lcov.info`;
const LIMITE = 0.95;
const PASTAS_COM_LIMITE = ["src/domain/", "src/application/"];

type Etapa = { nome: string; cmd: string[]; cwd: string };

const etapas: Etapa[] = [
  { nome: "tipos (tsc --noEmit)", cmd: ["bunx", "tsc", "--noEmit"], cwd: APP },
  { nome: "lint/format (biome)", cmd: ["bunx", "biome", "check", "."], cwd: APP },
  { nome: "testes + cobertura", cmd: ["bun", "test", "--coverage"], cwd: APP },
  { nome: "segredos", cmd: ["bun", "scripts/check-secrets.ts"], cwd: APP },
];

function rodar(etapa: Etapa): boolean {
  console.log(`\n▶ ${etapa.nome}`);
  const r = Bun.spawnSync({ cmd: etapa.cmd, cwd: etapa.cwd, stdout: "inherit", stderr: "inherit" });
  return r.exitCode === 0;
}

async function coberturaOk(): Promise<boolean> {
  console.log("\n▶ cobertura por pasta (>= 95%)");
  const arquivo = Bun.file(LCOV);
  if (!(await arquivo.exists())) {
    console.error(`  lcov não encontrado em ${LCOV}`);
    return false;
  }
  const lcov = await arquivo.text();
  let ok = true;
  for (const pasta of PASTAS_COM_LIMITE) {
    const c = coverageByPrefix(lcov, pasta);
    if (c.ratio === null) {
      console.log(`  ${pasta}: sem arquivos ainda`);
      continue;
    }
    const pct = (c.ratio * 100).toFixed(1);
    console.log(`  ${pasta}: ${pct}% (${c.hit}/${c.found} linhas, ${c.files} arquivos)`);
    if (c.ratio < LIMITE) ok = false;
  }
  return ok;
}

function travaOk(): boolean {
  const teste = `${RAIZ}/.claude/hooks/test_trava_banco_royce.py`;
  console.log("\n▶ trava de banco (testes do hook)");
  if (!require("node:fs").existsSync(teste)) {
    console.log("  AVISO: testes da trava não encontrados; etapa pulada");
    return true;
  }
  const r = Bun.spawnSync({ cmd: ["python", "-I", teste], cwd: RAIZ, stdout: "inherit", stderr: "inherit" });
  return r.exitCode === 0;
}

async function main(): Promise<number> {
  for (const etapa of etapas.slice(0, 3)) {
    if (!rodar(etapa)) return falhou(etapa.nome);
  }
  if (!(await coberturaOk())) return falhou("cobertura por pasta");
  const segredos = etapas[3];
  if (segredos !== undefined && !rodar(segredos)) return falhou(segredos.nome);
  if (!travaOk()) return falhou("trava de banco");
  console.log("\n✔ check verde");
  return 0;
}

function falhou(nome: string): number {
  console.error(`\n✘ check vermelho na etapa: ${nome}`);
  return 1;
}

process.exit(await main());
