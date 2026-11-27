# Spike T015: mssql (tedious) no Bun

- **Status:** parcial — execução contra SQL Server real descartável **pendente** (daemon do Docker parado
  em 2026-11-25; ligar o Docker Desktop abriria janela na máquina do usuário, então não foi feito sem OK).
- **Decisão provisória:** seguir com `mssql` 12.8.1 (plano A). Reavaliar quando o spike rodar.

## Evidência já obtida (sem banco)

| Evidência | Como | Resultado |
|---|---|---|
| `mssql` 12.8.1 + `tedious` carregam e executam a lógica de conexão no Bun 1.3.9 | `tests/unit/setup/network-guard.test.ts` → `driver_mssql_real_e_barrado_antes_de_abrir_socket` | o driver resolve o host, chama `net.connect` e o guard barra a tentativa (`NetworkGuardError` na cadeia de causas) |
| Formato de erro do `mssql` 12 | leitura de `node_modules/mssql/lib/error/*.js` | `RequestError` copia `info.number`, `serverName`, `procName`; códigos repassados do tedious (`ELOGIN`, `ETIMEOUT`, `ESOCKET`...) |
| Adaptador com pool por banco, cancelamento e classificação | `tests/unit/infrastructure/mssql-gateway.test.ts` (pool falso com a API do mssql) | 10/10, cancelamento provado por mutação |

## Pendente (rodar quando o Docker estiver ativo)

```powershell
cd app
$env:APP_IT_SQL='1'; bun test tests/sql
```

Cobre: TLS (`encrypt` + `trustServerCertificate`), tipos de coluna (datetime, decimal, bigint, bit,
varbinary, null), só o 1º result set, `raiserror` → `ProcedureFailed`, timeout, cancelamento, login
errado, 50 chamadas concorrentes em dois bancos (R-03), health.

Critério de go/no-go: todos verdes → plano A confirmado. Qualquer falha do driver no Bun (não do teste) →
plano B (adaptador SQL em processo Node no loopback; research T-02).
