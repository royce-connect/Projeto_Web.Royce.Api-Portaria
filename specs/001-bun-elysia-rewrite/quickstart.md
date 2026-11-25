# Quickstart: validar a nova API sem tocar nos bancos

> Nada abaixo conecta em banco real. Comandos que conectariam são bloqueados pela trava
> (`.claude/hooks/trava-banco-royce.py`) e pela própria aplicação (`APP_DB_ALLOW_REAL`).

## Pré-requisitos

- Bun (versão de `app/.bun-version`), Node 24 (só para o harness de caracterização), Python 3 (testes da
  trava). Docker opcional (testes SQL).

## Comandos

```powershell
cd app
bun install
bun run check                 # gate completo: tsc, biome, testes, cobertura, segredos, trava
bun test tests/unit
bun test tests/integration
bun test tests/contract
bun test tests/regression
$env:APP_IT_SQL='1'; bun test tests/sql      # precisa de Docker; sem ele: pulado com aviso
$env:APP_E2E='1';    bun test tests/e2e
bun run characterize          # node --test: regenera/valida golden do legado (UPDATE_SNAPSHOTS=1 para regravar)
```

Rodar a API localmente com gateway falso (permitido pela trava):

```powershell
$env:DB_DRIVER='fake'; $env:APP_ENV='development'; $env:DB_FAKE_FIXTURES='tests/support/fixtures/dev.json'
$env:API_CLIENT_TOKENS='token-de-dev'; bun run dev
curl.exe -s http://localhost:3333/UptimeRobot
curl.exe -s -X POST http://localhost:3333/Portaria -H "Authorization: token-de-dev" -H "Content-Type: application/json" -d '{\"Id_Horario\":\"2024-01-24T9:05:00\"}'
```

## Cenários de validação (mapeados à spec)

| Cenário | Como verificar | Esperado |
|---|---|---|
| US1-1 horário normalizado | integração `portaria.test.ts` | gateway recebe `2024-01-24T09:05:00` |
| US1-5 sem autorização | integração + contrato | 203 + 0 chamadas ao gateway |
| US2-4 imagem com auth errada | regressão `R05` | 1 resposta, 0 chamadas |
| US2-7 base64 inválido | integração + D-05 | 404 `Arquivo_64 inválido`, 0 chamadas |
| US3-3 concorrência entre bancos | regressão `R03` | 50/50 respostas corretas |
| US5-3 config faltando | e2e boot | processo sai ≠ 0 citando a variável, sem valor |
| US5-4 banco real sem liberação | unit config + e2e | recusa com mensagem clara |

## Homologação (feita pelo usuário)

1. Executar os pedidos de `.claude/db/docs` e devolver resultados.
2. Subir a nova API no servidor em outra porta, com `APP_DB_ALLOW_REAL=1` definido **pelo usuário**.
3. Apontar um aparelho de teste de cada app para a nova porta e percorrer os fluxos US1–US4.
4. Corte: trocar a porta/serviço; legado fica parado de reserva até o OK final.
