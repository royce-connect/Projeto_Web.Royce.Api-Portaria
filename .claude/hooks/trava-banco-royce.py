"""Trava de banco do projeto Royce Portaria (hook PreToolUse para Bash/PowerShell).

Regra do usuário (2026-11-25): o agente NUNCA executa select, insert, update, delete nem qualquer outro
acesso aos bancos SQL Server desta aplicação. O que precisar ser validado no banco é documentado em
.claude/db/docs para o usuário executar.

Bloqueia: clientes SQL, drivers carregados em linha de comando, hosts/bancos da aplicação e o start da API
(legada ou nova), que conectaria nos bancos reais. Testes (`bun test`) usam fakes e continuam liberados.
Testes deste hook: .claude/hooks/test_trava_banco_royce.py
"""

import json
import re
import sys

REGRAS: list[tuple[str, str]] = [
    (r"\b(sqlcmd|osql|isql|bcp|mssql-cli|sqlpackage|azuredatastudio|ssms)(\.exe)?\b", "cliente SQL"),
    (r"\binvoke-sqlcmd\b", "cliente SQL (PowerShell)"),
    (r"\b(system\.data\.sqlclient|microsoft\.data\.sqlclient|sqlconnection)\b", "driver .NET de SQL Server"),
    (r"\b191\.238\.219\.249\b|\b191\.252\.157\.184\b|\b191\.242\.243\.14\b", "host de banco da aplicação"),
    (r"\b(manbrape_pro|royce_ctg|airo_dsaruja_pro)\b", "banco da aplicação"),
    (r"(database|initial\s+catalog)\s*=\s*royce\b", "banco da aplicação"),
    (r"(\s-d\s+|--database[\s=]+)royce\b", "banco da aplicação"),
    (r"""(require\(|from\s+|import\s*\(?)\s*['"](mssql|tedious)['"]""", "driver mssql/tedious em linha"),
    (r"\b(npm|bun|pnpm|yarn)\s+(run\s+)?start\b", "start da API (conecta nos bancos reais)"),
    (r"\bnodemon\b", "start da API legada"),
    (r"\b(node|bun)\s+(run\s+)?\S*src[\\/]index\.(js|ts)\b", "start da API"),
    (r"\bpm2\s+(start|restart|reload)\b", "start da API via pm2"),
    (r"\bAPP_DB_ALLOW_REAL\b", "liberação de banco real"),
]

# Start da API nova: liberado apenas com gateway falso declarado no próprio comando.
REGRAS_APP_NOVO: list[tuple[str, str]] = [
    (r"\bmain\.ts\b", "start da API nova sem DB_DRIVER=fake"),
    (r"\b(bun|npm|pnpm|yarn)\s+run\s+(dev|serve)\b", "start da API nova sem DB_DRIVER=fake"),
]
GATEWAY_FALSO = r"""\bDB_DRIVER\s*=\s*['"]?fake\b"""

MOTIVO = (
    "TRAVA DE BANCO (Royce Portaria): acesso a banco bloqueado ({regra}). O agente nunca executa "
    "select/insert/update/delete nem conecta nos bancos desta aplicação. Documente o que precisa ser "
    "validado em .claude/db/docs (ver .claude/db/docs/README.md) e peça ao usuário para executar. "
    "Para ler código use Read/Grep; para testar use `bun test` (fakes)."
)


def main() -> int:
    try:
        data = json.loads(sys.stdin.read() or "{}")
    except json.JSONDecodeError:
        return 0
    if data.get("tool_name") not in ("Bash", "PowerShell"):
        return 0
    command = str((data.get("tool_input") or {}).get("command") or "")
    regras = list(REGRAS)
    if not re.search(GATEWAY_FALSO, command, re.IGNORECASE):
        regras += REGRAS_APP_NOVO
    for padrao, regra in regras:
        if re.search(padrao, command, re.IGNORECASE):
            saida = json.dumps(
                {
                    "hookSpecificOutput": {
                        "hookEventName": "PreToolUse",
                        "permissionDecision": "deny",
                        "permissionDecisionReason": MOTIVO.format(regra=regra),
                    }
                },
                ensure_ascii=False,
            )
            # UTF-8 explícito: no Windows o stdout de pipe usa cp1252 e corrompe os acentos.
            sys.stdout.buffer.write(saida.encode("utf-8"))
            sys.stdout.flush()
            return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
