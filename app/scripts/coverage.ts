/** Cobertura de linhas por prefixo de caminho a partir de um relatório lcov. */
export type PrefixCoverage = { found: number; hit: number; ratio: number | null; files: number };

export function coverageByPrefix(lcov: string, prefix: string): PrefixCoverage {
  let found = 0;
  let hit = 0;
  let files = 0;
  let dentro = false;
  for (const bruta of lcov.split(/\r?\n/)) {
    const linha = bruta.trim();
    if (linha.startsWith("SF:")) {
      const caminho = linha.slice(3).replaceAll("\\", "/");
      dentro = caminho.startsWith(prefix) || caminho.includes(`/${prefix}`);
      if (dentro) files += 1;
    } else if (dentro && linha.startsWith("LF:")) {
      found += Number(linha.slice(3)) || 0;
    } else if (dentro && linha.startsWith("LH:")) {
      hit += Number(linha.slice(3)) || 0;
    } else if (linha === "end_of_record") {
      dentro = false;
    }
  }
  return { found, hit, ratio: found === 0 ? null : hit / found, files };
}
