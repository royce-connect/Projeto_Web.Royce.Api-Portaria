# Implementation Plan: Reescrita da Royce Portaria API (Bun + Elysia)

**Branch**: `refactoring` | **Date**: 2026-11-25 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-bun-elysia-rewrite/spec.md`

## Summary

Reescrever a API de portaria/NF/separação (11 rotas que validam um token e chamam procedures SQL Server)
em Bun + Elysia, com **paridade de contrato** com o legado (provada por golden gerados executando o
próprio legado com `mssql` falso), correção dos defeitos R-03…R-08 com testes de regressão e prova de
mutação, tipagem estrita ponta a ponta e uma única fronteira de I/O (`ProcedureGateway`) que permite testar
tudo sem nunca tocar os bancos reais.

## Technical Context

**Language/Version**: TypeScript 7.0.2 (`strict` + flags da constituição; 5.x previsto, 7.0.2 era a `latest` estável na T001) no Bun 1.3.9 (fixado na T001;
local 1.3.9)

**Primary Dependencies**: `elysia` 1.4.x (TypeBox embutido via `t`), `mssql` (tedious) — fixados em
versão exata; dev: `@biomejs/biome`, `typescript`, `@testcontainers/mssqlserver`

**Storage**: SQL Server do ERP (4 bancos, somente via 9 procedures); nenhum armazenamento próprio

**Testing**: `bun test` (unit, integração HTTP, contrato, regressão, SQL opt-in, e2e opt-in);
`node --test` para o harness de caracterização do legado

**Target Platform**: servidor Windows ou Linux com Bun, atrás do proxy atual; porta 3333

**Project Type**: web-service (API HTTP)

**Performance Goals**: sobrecarga < 20 ms p95 sobre a procedure (gateway falso); 50 requisições
concorrentes sem erro (SC-004, SC-009)

**Constraints**: zero acesso a banco pelo agente; paridade com apps em campo; 20 MiB de corpo; timeout de
banco 15 s e de requisição 30 s; nenhum segredo em código

**Scale/Scope**: 11 rotas + readiness, 9 procedures, 4 bancos; poucos apps clientes

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Princípio | Como o plano cumpre | Status |
|---|---|---|
| I. Trava de Banco | hook com 49 casos testados; guard de rede no preload dos testes; `APP_DB_ALLOW_REAL` exigido; testes SQL só em contêiner local; pedidos em `.claude/db/docs` | ✅ |
| II. Testes primeiro + regressão | toda task de implementação é precedida por task de teste que precisa falhar; fase de regressão por R-xx com mutação; 6 camadas de teste (research T-05) | ✅ |
| III. Tipagem estrita | tsconfig estrito, Biome `noExplicitAny`, TypeBox como fonte única, descritores tipados, `Result` | ✅ |
| IV. Paridade | golden do legado; `LEGACY_COMPAT` padrão; divergências D-01…D-12 com teste | ✅ |
| V. Design simples | 4 camadas, handler fino, um pool por banco, sem ORM/DI container | ✅ |
| VI. Segredos fora do código | config por env validada; `check-secrets` no gate; logs mascarados | ✅ |
| VII. Observabilidade | log JSON por requisição, `x-request-id`, readiness por banco | ✅ |

Re-check pós-design (Phase 1): sem violações. Nenhuma entrada em Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/001-bun-elysia-rewrite/
├── plan.md
├── research.md            # decisões T-01…T-12 e D-01…D-12
├── data-model.md          # entradas, saídas, AppError, config, estados
├── quickstart.md          # como rodar e validar cada camada
├── contracts/
│   ├── http-api.md
│   ├── error-mapping.md
│   └── procedure-gateway.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
src/                                  # LEGADO (Node/Express) — intocado até o corte
app/
├── package.json  tsconfig.json  biome.json  bunfig.toml
├── scripts/
│   ├── check.ts                      # gate: tsc, biome, testes, cobertura, segredos, trava
│   └── check-secrets.ts
├── src/
│   ├── main.ts                       # composition root: config → gateway → app → listen
│   ├── domain/
│   │   ├── result.ts
│   │   ├── errors.ts                 # AppError
│   │   ├── values.ts                 # parseInt32, parseTexto
│   │   ├── portaria/horario.ts       # normalizaHorario
│   │   └── documento/arquivo.ts      # decodeBase64Estrito, contentTypeFromTpArq
│   ├── application/
│   │   ├── ports/procedure-gateway.ts
│   │   ├── ports/logger.ts  ports/clock.ts  ports/id.ts
│   │   ├── procedures/catalog.ts     # 9 descritores
│   │   └── use-cases/
│   │       ├── portaria/{registrar-evento,consultar-saida}.ts
│   │       ├── documento/{pedir-documento,dados-documento,imagem-documento,incluir-arquivo}.ts
│   │       ├── nf/apontar-embarque.ts
│   │       └── separacao/{listar-pedidos,listar-itens}.ts
│   ├── infrastructure/
│   │   ├── config/config.ts
│   │   ├── sql/{mssql-gateway,pool-registry,classify-error}.ts
│   │   ├── sql/fake-gateway.ts
│   │   └── logging/json-logger.ts
│   └── http/
│       ├── create-app.ts             # createApp(deps): Elysia (sem listen)
│       ├── canonical-path.ts
│       ├── legacy-json.ts            # toLegacyJson
│       ├── to-http-response.ts       # tabela error-mapping
│       ├── plugins/{auth,request-context,error-boundary}.ts
│       ├── schemas/{portaria,documento,nf,separacao}.ts
│       └── routes/{portaria,documento,nf,separacao,health}.ts
└── tests/
    ├── setup/network-guard.ts        # preload: só loopback
    ├── support/{fake-gateway-builders,request,fixtures}.ts
    ├── unit/
    ├── integration/                  # app.handle + fake gateway
    ├── contract/                     # nova API vs golden do legado
    │   └── golden/legacy/*.json
    ├── regression/                   # R-03…R-08 + bugs novos
    ├── sql/                          # opt-in APP_IT_SQL=1 (contêiner)
    │   └── fixtures/procedures-falsas.sql
    ├── e2e/                          # opt-in APP_E2E=1
    └── characterization/             # node --test: roda o legado com mssql falso
        ├── fake-mssql.cjs  network-guard.cjs
        └── legacy.characterization.test.cjs
```

**Structure Decision**: pacote novo em `app/` com camadas `domain → application → infrastructure → http`
(dependências só para dentro). O legado fica em `src/` como oráculo executável até o corte.

## Estratégia de testes por camada (oráculos)

| Camada | Oráculo | Exemplo |
|---|---|---|
| Unit | regra do legado lida no código / data-model | `normalizaHorario("2024-01-24T9:05:00") === "2024-01-24T09:05:00"` |
| Integração | contrato `http-api.md` + `error-mapping.md` | sem header → 203 e `fake.calls.length === 0` |
| Contrato | golden gerado executando o legado | resposta nova == golden (exceto D-xx com teste próprio) |
| Regressão | defeito observado no legado (R-xx) | `/Documento` com auth errada → 1 resposta, 0 chamadas |
| SQL | comportamento do driver contra SQL Server real descartável | `raiserror` vira `ProcedureFailed` com a mensagem |
| E2E | spec (cenários US5) | processo sobe com env de teste, `/UptimeRobot` ok, SIGTERM fecha pools |

## Riscos do plano

| Risco | Mitigação |
|---|---|
| `tedious` não funcionar bem no Bun | spike T015 logo na fundação; plano B sidecar Node (research T-02) |
| Testcontainers não rodar sob `bun test` no Windows | spike T015 cobre; alternativa: subir contêiner por script e passar a porta por env |
| Golden do legado dependerem de versão do Express | harness usa as dependências exatas do `package-lock.json` legado (`npm ci`) |
| Tipos reais das colunas diferentes do assumido | pedidos db/001 e db/002; teste SQL de mapeamento de tipos |
| Divergência sutil de serialização (datas/decimais) | teste de contrato + teste SQL de tipos |

## Complexity Tracking

Sem violações da constituição.
