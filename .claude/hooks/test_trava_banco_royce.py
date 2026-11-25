"""Testes da trava de banco do projeto Royce Portaria.

Oráculo: regra do usuário (2026-11-25): o agente NUNCA executa select/insert/update/delete nem qualquer
acesso aos bancos desta aplicação; o que precisar ser validado vai para .claude/db/docs.

Rodar: python -I .claude/hooks/test_trava_banco_royce.py
"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

HOOK = Path(__file__).with_name("trava-banco-royce.py")


def run_hook(tool_name: str, command: str) -> dict | None:
    payload = json.dumps({"tool_name": tool_name, "tool_input": {"command": command}})
    proc = subprocess.run(
        [sys.executable, "-I", str(HOOK)],
        input=payload,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=20,
    )
    assert proc.returncode == 0, f"hook saiu com {proc.returncode}: {proc.stderr}"
    out = proc.stdout.strip()
    return json.loads(out) if out else None


def decision(result: dict | None) -> str:
    if result is None:
        return "allow"
    return result["hookSpecificOutput"]["permissionDecision"]


class BloqueiaAcessoAoBanco(unittest.TestCase):
    CASOS_BLOQUEADOS = [
        ("Bash", "sqlcmd -S 10.0.0.1 -Q \"select 1\""),
        ("Bash", "SQLCMD.EXE -S host -d qualquer"),
        ("PowerShell", "Invoke-Sqlcmd -Query 'select 1' -ServerInstance x"),
        ("Bash", "bcp Tabela out arq.dat -S x"),
        ("Bash", "osql -E -Q \"delete from X\""),
        ("Bash", "mssql-cli -S x"),
        ("Bash", "sqlpackage /Action:Extract"),
        ("PowerShell", "$c = New-Object System.Data.SqlClient.SqlConnection 'x'"),
        ("Bash", "curl http://191.238.219.249:1822"),
        ("Bash", "nc -z 191.252.157.184 1822"),
        ("PowerShell", "Test-NetConnection 191.242.243.14 -Port 1844"),
        ("Bash", "echo 'Database=manbrape_pro' > x"),
        ("Bash", "node -e \"x('Database=royce;')\""),
        ("Bash", "tool -d royce_ctg"),
        ("Bash", "tool --database Airo_DsAruja_Pro"),
        ("Bash", "node -e \"require('mssql').connect('x')\""),
        ("Bash", "bun -e \"import sql from 'mssql'\""),
        ("Bash", "npm start"),
        ("Bash", "npm run start"),
        ("Bash", "npx nodemon src/index.js"),
        ("Bash", "node src/index.js"),
        ("Bash", "bun src/index.js"),
        ("Bash", "pm2 start src/index.js"),
        ("Bash", "cd x && npm   start"),
        ("Bash", "APP_DB_ALLOW_REAL=1 bun run start"),
        ("Bash", "bun app/src/main.ts"),
        ("Bash", "bun --watch app/src/main.ts"),
        ("Bash", "cd app && bun run dev"),
        ("Bash", "bun run serve"),
        ("PowerShell", "bun run src/main.ts"),
        ("Bash", "DB_DRIVER=fake npm start"),
        ("Bash", "DB_DRIVER=mssql bun run dev"),
        ("Bash", "DB_DRIVER=fake APP_DB_ALLOW_REAL=1 bun run dev"),
    ]

    def test_bloqueia_comandos_que_acessam_ou_podem_acessar_o_banco(self):
        for tool, cmd in self.CASOS_BLOQUEADOS:
            with self.subTest(tool=tool, cmd=cmd):
                result = run_hook(tool, cmd)
                self.assertEqual(decision(result), "deny", cmd)
                assert result is not None
                self.assertIn(".claude/db/docs", result["hookSpecificOutput"]["permissionDecisionReason"])


class PermiteComandosSemBanco(unittest.TestCase):
    CASOS_PERMITIDOS = [
        ("Bash", "git status"),
        ("Bash", "bun test"),
        ("Bash", "bun test tests/unit"),
        ("Bash", "bun install"),
        ("Bash", "ls src/Controllers"),
        ("Bash", "cat Projeto_Web.Royce.Api-Portaria/README.md"),
        ("PowerShell", "Get-ChildItem specs"),
        ("Bash", "npm ls express"),
        ("Bash", "echo royce"),
        ("Bash", "uvx --from git+https://github.com/github/spec-kit.git specify check"),
        ("Bash", "cd app && DB_DRIVER=fake APP_ENV=development bun run dev"),
        ("PowerShell", "$env:DB_DRIVER='fake'; bun app/src/main.ts"),
        ("Bash", "APP_E2E=1 bun test tests/e2e"),
        ("Bash", "node --test app/tests/characterization"),
    ]

    def test_permite_comandos_que_nao_tocam_banco(self):
        for tool, cmd in self.CASOS_PERMITIDOS:
            with self.subTest(tool=tool, cmd=cmd):
                self.assertEqual(decision(run_hook(tool, cmd)), "allow", cmd)

    def test_ignora_ferramentas_que_nao_sao_shell(self):
        self.assertEqual(decision(run_hook("Write", "sqlcmd -S x")), "allow")

    def test_entrada_malformada_nao_quebra_o_hook(self):
        proc = subprocess.run(
            [sys.executable, "-I", str(HOOK)], input="{nao-json", capture_output=True, text=True, timeout=20
        )
        self.assertEqual(proc.returncode, 0)
        self.assertEqual(proc.stdout.strip(), "")


if __name__ == "__main__":
    unittest.main(verbosity=1)
