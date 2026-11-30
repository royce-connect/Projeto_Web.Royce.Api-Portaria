---

description: "Tasks da reescrita da Royce Portaria API em Bun + Elysia"
---

# Tasks: Reescrita da Royce Portaria API (Bun + Elysia)

**Input**: Design documents from `/specs/001-bun-elysia-rewrite/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: OBRIGATÓRIOS (pedido do usuário + constituição, princípio II). Em cada story, as tasks de teste
vêm antes da implementação e **precisam ser vistas falhando pelo motivo esperado** (registrar a asserção
que falhou no relatório da task). Tasks de regressão terminam com **prova de mutação**: reverter só a
correção, mostrar o teste vermelho, restaurar.

**Status**: aguardando ordem do usuário para `/speckit-implement`. Nenhuma task foi executada, exceto T009
(trava de banco, feita junto com a documentação por ser pré-condição de segurança).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: pode rodar em paralelo (arquivos diferentes, sem dependência de task incompleta)
- **[Story]**: US1…US5 (spec.md)
- **⛔ db/00N**: depende do pedido `.claude/db/docs/00N` (executado pelo usuário). A task é feita com o
  que o legado revela e reaberta quando o resultado chegar.
- Caminhos relativos à raiz do repositório.

## Regras de execução (valem para todas as tasks)

1. **Nunca** acessar banco; nunca rodar o legado fora do harness com `mssql` falso; nunca definir
   `APP_DB_ALLOW_REAL`. Dúvida de banco → novo pedido em `.claude/db/docs`.
2. Ciclo por task de teste: escrever → rodar → mostrar falha (mensagem da asserção) → só então implementar.
3. Asserções exatas (status, corpo, headers, parâmetros enviados ao gateway, `calls.length`).
4. Ao fim de cada fase: `bun run check` verde + revisão do diff. Commit por task (Conventional Commits,
   teste no mesmo commit), **só com OK do usuário**.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: pacote `app/`, ferramentas de qualidade e as defesas de segurança dos testes

- [x] T001 Criar `app/package.json` (nome `royce-portaria-api`, `type: module`, `engines.bun`, deps exatas `elysia` 1.4.x e `mssql`; dev `typescript`, `@biomejs/biome`, `@testcontainers/mssqlserver`, `@types/mssql`; scripts `test`, `check`, `dev`, `characterize`), `app/.bun-version` e `app/tsconfig.json` com `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax`
- [x] T002 [P] Criar `app/biome.json` com `noExplicitAny: error`, `noNonNullAssertion: error`, `useImportType`, formatter padrão
- [x] T003 [P] Criar `app/bunfig.toml` com `[test] preload = ["./tests/setup/network-guard.ts"]`, `coverageThreshold` e `coverageSkipTestFiles`
- [x] T004 Teste (vermelho) `app/tests/unit/setup/network-guard.test.ts`: conexão TCP/TLS/`fetch`/`Bun.connect` para `203.0.113.10` lança `NetworkGuardError` sem tocar a rede; `127.0.0.1`, `::1` e `localhost` permitidos; guard falha se `APP_ENV` ≠ `test`
- [x] T005 Implementar `app/tests/setup/network-guard.ts` (patch de `net.Socket.prototype.connect`, `tls.connect`, `globalThis.fetch`, `Bun.connect`; define `APP_ENV=test`)
- [x] T006 [P] Teste (vermelho) `app/tests/unit/scripts/check-secrets.test.ts`: detecta connection string com **valor não vazio** em `Password`/`Pwd`/`User Id`, IPs da lista de bancos do legado e tokens literais em arquivos de `app/` e `specs/`; ignora `src/` legado (R-01 conhecido) e `.claude/`; arquivo limpo passa; a menção ao nome do padrão em documentação (como nesta task) **não** dispara
- [x] T007 Implementar `app/scripts/check-secrets.ts` (lista arquivos versionados via `git ls-files`, sai ≠ 0 com arquivo:linha sem imprimir o valor)
- [x] T008 Implementar `app/scripts/check.ts` (gate `bun run check`: `tsc --noEmit`, `biome check`, `bun test` padrão, cobertura, `check-secrets`, `python -I .claude/hooks/test_trava_banco_royce.py` quando a trava existir; reporta qual etapa falhou)
- [x] T009 Trava de banco: hook `.claude/hooks/trava-banco-royce.py` + 49 casos em `.claude/hooks/test_trava_banco_royce.py`, cobrindo start da API nova sem `DB_DRIVER=fake` (feito em 2026-11-25, com vermelho → verde → mutação registrados)

**Checkpoint**: `bun run check` roda (mesmo sem código de produção) e o guard de rede está provado.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: oráculo do legado, domínio base, gateway, config e esqueleto HTTP

**⚠️ CRITICAL**: nenhuma user story começa antes do checkpoint desta fase.

### Oráculo do legado (harness de caracterização)

- [x] T010 Teste (vermelho) `app/tests/characterization/fake-mssql.test.cjs` (`node --test`): o `mssql` falso imita `connect/request/input/execute/close`, tipos `VarChar/Int/Image`, grava `{ database, procedure, inputs }` (só o `Database=` da connection string, nunca usuário/senha) e reproduz os 3 formatos de erro do legado (string, `originalError.info.message`, objeto)
- [x] T011 Implementar `app/tests/characterization/fake-mssql.cjs` e `app/tests/characterization/network-guard.cjs` (bloqueia sockets fora do loopback e aborta se o `mssql` real for resolvido)
- [x] T012 Implementar `app/tests/characterization/legacy.characterization.test.cjs`: monta `src/routes.js` num Express em porta efêmera de loopback com o `mssql` falso, roda os cenários de cada rota (sucesso, sem auth, auth errada, campo ausente, erro de procedure nos 3 formatos, zero linhas, 3 grafias de rota, JSON malformado, corpo > 20 MiB) e grava/compara `app/tests/contract/golden/legacy/<rota>.<cenario>.json` (status, `content-type` sem charset, corpo; regravar só com `UPDATE_SNAPSHOTS=1`); script `characterize` faz `npm ci` na raiz antes
- [x] T013 Revisar os golden gerados contra `.claude/project/02-endpoints.md`; registrar em `app/tests/contract/golden/legacy/README.md` cada comportamento surpreendente encontrado (vira D-xx ou novo teste de regressão)

### Spike de driver

- [x] T014 [P] Teste unitário de tipos `app/tests/unit/types/params-of.test.ts` (usa `@ts-expect-error`): `ParamsOf` recusa chave faltando, chave sobrando e tipo errado (contrato `contracts/procedure-gateway.md` garantia 1)
- [ ] T015 ⏳ (parcial; aguarda Docker — ver spikes/T015-bun-mssql.md) Spike `app/tests/sql/spike.test.ts` (opt-in `APP_IT_SQL=1`, pulado com aviso sem Docker): `mssql` no Bun contra SQL Server em contêiner via `@testcontainers/mssqlserver` — conexão com `encrypt`, `execute` com `varchar/int/image`, `raiserror`, timeout, cancelamento, 50 chamadas concorrentes. Registrar resultado e decisão (seguir / plano B sidecar) em `specs/001-bun-elysia-rewrite/spikes/T015-bun-mssql.md`
- [x] T016 Criar `app/tests/sql/fixtures/procedures-falsas.sql`: 9 procedures **falsas** com a mesma assinatura das reais (data-model.md, todas as entidades de entrada) que devolvem linhas determinísticas e `raiserror` sob gatilho ⛔ db/001

### Domínio base

- [x] T017 [P] Teste (vermelho) `app/tests/unit/domain/result.test.ts` e `app/tests/unit/domain/errors.test.ts`: `ok/err/map/flatMap`, exaustividade de `AppError` (data-model.md AppError)
- [x] T018 [P] Implementar `app/src/domain/result.ts` e `app/src/domain/errors.ts`
- [x] T019 [P] Teste (vermelho) `app/tests/unit/domain/values.test.ts`: `parseInt32` (data-model.md convenção Inteiro: `0`, `-1`, `2147483647`, `2147483648`, `-2147483649`, `1.5`, `"1,5"`, `"1e3"`, `""`, `" 7 "`, `null`, `undefined`, número JSON e texto) e `parseTexto` (data-model.md convenção Texto: acento, apóstrofo, emoji, CRLF, 4.000 e 4.001 caracteres, não-string)
- [x] T020 Implementar `app/src/domain/values.ts`

### Configuração

- [x] T021 Teste (vermelho) `app/tests/unit/infrastructure/config.test.ts`: `loadConfig(env)` com todos os invariantes de data-model.md AppConfig (`production` + `fake` recusado; `mssql` sem `APP_DB_ALLOW_REAL=1` recusado; `API_CLIENT_TOKENS` vazio recusado; `PORT` 0/65536 recusado; padrões `PORT=3333`, `LEGACY_COMPAT=true`, timeouts e `BODY_LIMIT_BYTES`); mensagens citam a variável e **nunca** o valor (asserção de que a senha de teste não aparece)
- [x] T022 Implementar `app/src/infrastructure/config/config.ts` (schema TypeBox, função pura)

### Gateway

- [x] T023 Implementar `app/src/application/ports/procedure-gateway.ts`, `ports/logger.ts`, `ports/clock.ts`, `ports/id.ts` (contrato `contracts/procedure-gateway.md`) até T014 ficar verde
- [x] T024 Implementar `app/src/application/procedures/catalog.ts`: os 9 descritores (data-model.md ProcedureDescriptor e entidades de entrada) ⛔ db/001
- [x] T025 [P] Teste (vermelho) `app/tests/unit/infrastructure/fake-gateway.test.ts`: grava chamadas, fixtures JSON, atraso, falha programada, recusa em `production`
- [x] T026 Implementar `app/src/infrastructure/sql/fake-gateway.ts`
- [x] T027 [P] Teste (vermelho) `app/tests/unit/infrastructure/classify-error.test.ts`: erro de `raiserror` (número ≥ 50000) → `ProcedureFailed` com mensagem; `ELOGIN`, `ESOCKET`, `ETIMEOUT`, `ECANCEL`, `ECONNCLOSED` → `DatabaseUnavailable` com `reason`; erro sem `originalError.info` (o que derrubava o legado, R-04) → `DatabaseUnavailable`; mensagem com host/usuário nunca vaza
- [x] T028 Implementar `app/src/infrastructure/sql/classify-error.ts`
- [x] T029 [P] Teste (vermelho) `app/tests/unit/infrastructure/pool-registry.test.ts` com fábrica de pool falsa: um pool por alias; single-flight (10 chamadas simultâneas → 1 conexão); falha de conexão não fica em cache (próxima tenta de novo); `close()` fecha todos; pools de aliases diferentes nunca compartilhados
- [x] T030 Implementar `app/src/infrastructure/sql/pool-registry.ts`
- [ ] T031 ⏳ (unitário com pool falso feito em tests/unit/infrastructure/mssql-gateway.test.ts; parte SQL aguarda Docker) Teste (vermelho, opt-in `APP_IT_SQL=1`) `app/tests/sql/mssql-gateway.sql.test.ts` contra o contêiner com `procedures-falsas.sql`: parâmetros chegam tipados (inclusive texto hostil e injeção `'; drop table x --` como literal), só o 1º result set volta, zero linhas, mapeamento de tipos de coluna (datetime, decimal, bigint, bit, varbinary, nulos) ⛔ db/001, `raiserror` → `ProcedureFailed`, login errado → `DatabaseUnavailable(login)`, timeout, `signal` abortado, 50 chamadas concorrentes em 2 bancos
- [x] T032 Implementar `app/src/infrastructure/sql/mssql-gateway.ts` (usa pool-registry, classify-error, timeout e `AbortSignal`)

### Observabilidade

- [ ] T033 [P] Teste (vermelho) `app/tests/unit/infrastructure/json-logger.test.ts`: uma linha JSON por evento; campos `ts`, `level`, `requestId`, `route`, `status`, `durationMs`, `procedure`, `errorKind`; `Documento`/`Cracha` mascarados; `Arquivo_64`/`Conteudo`/token nunca logados (relógio injetado)
- [ ] T034 Implementar `app/src/infrastructure/logging/json-logger.ts`

### HTTP base

- [ ] T035 [P] Teste (vermelho) `app/tests/unit/http/canonical-path.test.ts`: as 11 rotas em grafia original, minúscula, maiúscula e com barra final → canônica; rota desconhecida → `undefined`; `//Portaria`, `/Portaria?x`, encoding `%2F` tratados
- [ ] T036 Implementar `app/src/http/canonical-path.ts`
- [ ] T037 [P] Teste (vermelho) `app/tests/unit/http/legacy-json.test.ts`: `Buffer`/`Uint8Array` → `{"type":"Buffer","data":[...]}`, `Date` → ISO UTC, `bigint` → string, `null`, objetos aninhados; saída igual ao `JSON.stringify` do Express para as mesmas linhas (fixture gerada no T012)
- [ ] T038 Implementar `app/src/http/legacy-json.ts`
- [ ] T039 [P] Teste (vermelho) `app/tests/unit/http/to-http-response.test.ts`: todas as linhas de `contracts/error-mapping.md` nos modos `compat` e `strict` (tabela de decisão); `Mensagem` sempre string
- [ ] T040 Implementar `app/src/http/to-http-response.ts`
- [ ] T041 Teste (vermelho) `app/tests/integration/http-base.test.ts` via `app.handle()`: sem `Authorization` / vazio / `royceapp` / com espaço / repetido (D-12) → 203 e 0 chamadas; JSON malformado → 400 JSON; corpo > limite → 413 JSON; sem `Content-Type` → corpo `{}`; rota inexistente → 404 JSON; exceção inesperada no handler → **uma** resposta 404 `Erro interno` e processo vivo; `x-request-id` em todas; `/UptimeRobot` sem auth → `{"msg":"ok"}`; rotas em 3 grafias resolvem
- [ ] T042 Implementar `app/src/http/plugins/auth.ts`, `plugins/request-context.ts`, `plugins/error-boundary.ts`, `app/src/http/routes/health.ts` (só `/UptimeRobot`) e `app/src/http/create-app.ts` (`createApp(deps)` com wrapper de `canonicalizePath` no `fetch`)
- [ ] T043 Teste (vermelho) `app/tests/unit/main.test.ts` para `buildDependencies(config)`: `fake` → FakeProcedureGateway; `mssql` → MssqlProcedureGateway com fábrica injetada; nunca cria pool real em teste
- [ ] T044 Implementar `app/src/main.ts` (composition root: `loadConfig(process.env)` → dependências → `createApp` → `listen(PORT)`)

**Checkpoint**: fundação pronta; `bun run check` verde; golden do legado gerados e revisados.

---

## Phase 3: User Story 1 — Registro de portaria e saída por crachá (Priority: P1) 🎯 MVP

**Goal**: `POST /Portaria` e `GET /Saida` com paridade e horário normalizado.

**Independent Test**: com gateway falso, os cenários US1-1…US1-6 passam e os golden de `Portaria`/`Saida` conferem.

### Tests for User Story 1 ⚠️ (escrever primeiro, ver falhar)

- [ ] T045 [P] [US1] Teste unitário tabular `app/tests/unit/domain/horario.test.ts` para `normalizaHorario` (data-model.md EventoPortaria.Id_Horario: `T9:05:00`, `T09:05:00`, `T0:00`, só data, sem `T`, com `Z`, com `-03:00`, dois `T`, valor com 12/13 caracteres antes do `:`)
- [ ] T046 [P] [US1] Teste unitário `app/tests/unit/application/portaria.use-cases.test.ts`: `registrarEvento` envia ao gateway exatamente os 10 parâmetros (data-model.md EventoPortaria.*) com `null` nos ausentes; `consultarSaida` envia data-model.md ConsultaSaida.Cracha; erros do gateway propagados como `AppError`
- [ ] T047 [P] [US1] Teste de integração `app/tests/integration/portaria.routes.test.ts`: cenários US1-1…US1-6, texto hostil (`José D'Ávila`, emoji, CRLF), `Id_Portaria` nos limites int32, `Id_Horario` número em vez de texto, campos extras ignorados, `/portaria/` e `/PORTARIA`
- [ ] T048 [P] [US1] Teste de contrato `app/tests/contract/portaria.contract.test.ts`: respostas novas == golden `Portaria.*` e `Saida.*`; divergências só D-03 (com asserção própria)
- [ ] T049 [P] [US1] Teste de regressão `app/tests/regression/R07-portaria-sem-horario.test.ts`: `portaria_sem_horario_responde_mensagem_legivel_sem_chamar_procedure` (R-07, D-03)

### Implementation for User Story 1

- [ ] T050 [US1] Implementar `app/src/domain/portaria/horario.ts` (data-model.md EventoPortaria.Id_Horario)
- [ ] T051 [US1] Implementar `app/src/http/schemas/portaria.ts` (data-model.md EventoPortaria.*, ConsultaSaida.Cracha)
- [ ] T052 [US1] Implementar `app/src/application/use-cases/portaria/registrar-evento.ts` e `consultar-saida.ts`
- [ ] T053 [US1] Implementar `app/src/http/routes/portaria.ts` (rotas `/Portaria` e `/Saida`) e registrar em `create-app.ts`
- [ ] T054 [US1] Prova de mutação de T045 e T049 (reverter a normalização / a validação de `Id_Horario`, mostrar vermelho, restaurar); registrar em `specs/001-bun-elysia-rewrite/evidence/US1.md`

**Checkpoint**: US1 funcional e testada de forma independente (MVP).

---

## Phase 4: User Story 2 — Documentos da portaria (Priority: P1)

**Goal**: `GET /PedirDocumento`, `GET /DadosDoc`, `GET /Documento` (imagem), `POST /InserirDocumento`.

**Independent Test**: cenários US2-1…US2-9 com gateway falso; golden dos documentos conferem.

### Tests for User Story 2 ⚠️

- [ ] T055 [P] [US2] Teste unitário `app/tests/unit/domain/content-type.test.ts`: `tipoDoConteudo(bytes, tpArq)` (data-model.md ImagemDocumento) com a tabela C01–C23 de `specs/002-formato-webp/contracts/get-documento.md` (bytes × extensão, WebP, `RIFF…WAVE`, MP4 `ftyp`, BMP com cabeçalho inválido, menos de 12 bytes, ` .Webp `, vazio, `null`, desconhecido). Desbloqueada em 2026-11-30 (db/004 respondido em parte)
- [ ] T056 [P] [US2] Teste unitário `app/tests/unit/domain/base64.test.ts`: `decodeBase64Estrito` (data-model.md ArquivoDocumento.Arquivo_64: válido, com `data:image/jpeg;base64,`, com `\r\n`, sem padding, caractere inválido, só espaços, vazio → `null`, bytes conferidos)
- [ ] T057 [P] [US2] Teste unitário `app/tests/unit/application/documento.use-cases.test.ts`: os 4 casos de uso com gateway falso (parâmetros exatos de data-model.md ConsultaDocumento.Documento e ArquivoDocumento.*; imagem sem linha/conteúdo → `NotFound`)
- [ ] T058 [P] [US2] Teste de integração `app/tests/integration/documento.routes.test.ts`: cenários US2-1…US2-9, `Documento` repetido na query (D-11), autorização no header em vez da URL em `/Documento`, imagem com bytes exatos e `content-type`, corpo exatamente no limite e limite + 1
- [ ] T059 [P] [US2] Teste de contrato `app/tests/contract/documento.contract.test.ts`: golden de `PedirDocumento` (inclusive `Conteudo` como Buffer JSON), `DadosDoc`, `Documento`, `InserirDocumento`; divergências só D-05, D-06, D-07, D-08, D-11. Se a spec 002 já tiver entrado no legado, os golden de `documento.*` já refletem D-06/D-07 e deixam de ser divergência
- [ ] T060 [P] [US2] Regressão `app/tests/regression/R05-documento-auth-invalida.test.ts`: `documento_com_autorizacao_invalida_responde_uma_vez_sem_consultar_banco` (conta respostas e `fake.calls.length === 0`)
- [ ] T061 [P] [US2] Regressão `app/tests/regression/R06-base64-corrompido.test.ts`: `arquivo_base64_corrompido_nao_e_gravado` (D-05)
- [ ] T062 [P] [US2] Regressão `app/tests/regression/R10-imagem-inexistente.test.ts`: `imagem_de_documento_inexistente_responde_em_vez_de_pendurar` (R-10, D-07; golden F-02: o legado não respondia)

### Implementation for User Story 2

- [ ] T063 [P] [US2] Implementar `app/src/domain/documento/arquivo.ts` (`decodeBase64Estrito`, `tipoDoConteudo`, portando `src/imagem/formato.js` e `src/imagem/entrada.js` da spec 002; data-model.md ArquivoDocumento.Arquivo_64, ImagemDocumento)
- [ ] T063a [US2] Portar a regra de imagem do ERP da spec 002 (`src/imagem/{padrao,regra,motorSharp,tratarFoto}.js`) para `app/src/domain/imagem/` (regra pura tipada) e `app/src/infrastructure/imagem/` (sharp), com as tabelas R01–R16 e P01–P17 de `specs/002-formato-webp/contracts/` como testes. `PORTARIA_IMG_TRATAR` na config validada; recusa `422` atrás de `LEGACY_COMPAT` (compatível = `404 {Mensagem}`)
- [ ] T064 [US2] Implementar `app/src/http/schemas/documento.ts` (data-model.md ConsultaDocumento.*, ArquivoDocumento.*)
- [ ] T065 [US2] Implementar `app/src/application/use-cases/documento/{pedir-documento,dados-documento,imagem-documento,incluir-arquivo}.ts`
- [ ] T066 [US2] Implementar `app/src/http/routes/documento.ts` (auth por query **antes** do gateway, resposta binária, limite de corpo) e registrar em `create-app.ts`
- [ ] T067 [US2] Prova de mutação de T060–T062; evidência em `specs/001-bun-elysia-rewrite/evidence/US2.md`

**Checkpoint**: US1 e US2 funcionam de forma independente.

---

## Phase 5: User Story 3 — Apontamento de embarque por NF (Priority: P2)

**Goal**: `POST /nf/nota` (Royce) e `POST /ds/nf/nota` (DS Plastic).

**Independent Test**: cenários US3-1…US3-4 com gateway falso; teste de concorrência R-03 verde.

### Tests for User Story 3 ⚠️

- [ ] T068 [P] [US3] Teste unitário `app/tests/unit/application/nf.use-cases.test.ts`: empresa da rota escolhe descritor e banco (data-model.md NotaEmbarque.Num_Nota); corpo não troca empresa
- [ ] T069 [P] [US3] Teste de integração `app/tests/integration/nf.routes.test.ts`: cenários US3-1, US3-2, US3-4; `Num_Nota` ausente → `null`; chave de 44 dígitos; texto hostil
- [ ] T070 [P] [US3] Teste de contrato `app/tests/contract/nf.contract.test.ts` (golden `nf.nota.*`, `ds.nf.nota.*`)
- [ ] T071 [P] [US3] Regressão `app/tests/regression/R03-concorrencia-bancos.test.ts`: `requisicoes_simultaneas_em_bancos_diferentes_nao_interferem` — 50 requisições misturando os 4 bancos, gateway falso com atrasos aleatórios **com semente fixa**, cada resposta confere com o seu banco; e no nível do `pool-registry`, fechar um alias não afeta outro (US3-3, SC-004)

### Implementation for User Story 3

- [ ] T072 [US3] Implementar `app/src/http/schemas/nf.ts` (data-model.md NotaEmbarque.Num_Nota)
- [ ] T073 [US3] Implementar `app/src/application/use-cases/nf/apontar-embarque.ts`
- [ ] T074 [US3] Implementar `app/src/http/routes/nf.ts` e registrar em `create-app.ts`
- [ ] T075 [US3] Prova de mutação de T071 (trocar por pool único compartilhado aberto/fechado por requisição, como o legado → vermelho); evidência em `specs/001-bun-elysia-rewrite/evidence/US3.md`

**Checkpoint**: US1–US3 independentes.

---

## Phase 6: User Story 4 — Separação de pedidos (Priority: P2)

**Goal**: `GET /separacao/pedidos` e `GET /separacao/pedidos/item`.

**Independent Test**: cenários US4-1…US4-4 com gateway falso.

### Tests for User Story 4 ⚠️

- [ ] T076 [P] [US4] Teste unitário `app/tests/unit/application/separacao.use-cases.test.ts` (data-model.md ConsultaPedidos.Codigo, ConsultaItens.Pedido)
- [ ] T077 [P] [US4] Teste de integração `app/tests/integration/separacao.routes.test.ts`: cenários US4-1…US4-4; `Codigo` em `0`, `-1`, `2147483647`, `2147483648`, `1.5`, `1,5`, `1e3`, `""`, repetido
- [ ] T078 [P] [US4] Teste de contrato `app/tests/contract/separacao.contract.test.ts`; divergência só D-04
- [ ] T079 [P] [US4] Regressão `app/tests/regression/R07-codigo-invalido.test.ts`: `separacao_com_codigo_invalido_nao_chama_procedure` (D-04)

### Implementation for User Story 4

- [ ] T080 [US4] Implementar `app/src/http/schemas/separacao.ts` (data-model.md ConsultaPedidos.Codigo, ConsultaItens.Pedido)
- [ ] T081 [US4] Implementar `app/src/application/use-cases/separacao/{listar-pedidos,listar-itens}.ts`
- [ ] T082 [US4] Implementar `app/src/http/routes/separacao.ts` e registrar em `create-app.ts`
- [ ] T083 [US4] Prova de mutação de T079; evidência em `specs/001-bun-elysia-rewrite/evidence/US4.md`

**Checkpoint**: todas as rotas de negócio prontas.

---

## Phase 7: User Story 5 — Operação segura e observável (Priority: P3)

**Goal**: readiness, logs por requisição, boot seguro, falhas sem travar, desligamento limpo.

**Independent Test**: cenários US5-1…US5-6 (integração + e2e opt-in).

### Tests for User Story 5 ⚠️

- [ ] T084 [P] [US5] Regressão `app/tests/regression/R04-falha-sem-detalhe.test.ts`: `falha_de_conexao_sem_detalhes_responde_e_processo_continua` — gateway falso devolve `DatabaseUnavailable`, lança erro sem `info`, ou não responde (timeout via relógio injetado) → resposta única dentro de `HTTP_TIMEOUT_MS`, requisição seguinte atendida
- [ ] T085 [P] [US5] Regressão `app/tests/regression/R08-erro-sem-infra.test.ts`: `erro_de_banco_nao_expoe_host_nem_usuario` (mensagem do driver com host/usuário → resposta e log sem esses dados)
- [ ] T086 [P] [US5] Teste de integração `app/tests/integration/readiness.test.ts`: `/health/ready` com todos `up` → 200; um `down` → 503 só com o alias; exige auth
- [ ] T087 [P] [US5] Teste de integração `app/tests/integration/request-log.test.ts`: uma linha por requisição com os campos de T033, inclusive em erro e em 203
- [ ] T088 [P] [US5] E2E (opt-in `APP_E2E=1`) `app/tests/e2e/boot.e2e.test.ts` via `Bun.spawn` de `app/src/main.ts` em porta efêmera e `HOME/APPDATA` temporários em `.work/`: variável obrigatória ausente → sai ≠ 0 citando a variável sem valor; `DB_DRIVER=mssql` sem liberação → recusa; `DB_DRIVER=fake` sobe, `/UptimeRobot` ok, log JSON no stdout; SIGTERM fecha em < 5 s; supervisor com prazo mata o processo real ao fim

### Implementation for User Story 5

- [ ] T089 [US5] Implementar `/health/ready` em `app/src/http/routes/health.ts` (usa `gateway.health()`)
- [ ] T090 [US5] Implementar timeout de requisição e desligamento gracioso (SIGTERM/SIGINT → para de aceitar, espera em andamento, `gateway.close()`) em `app/src/main.ts` e `app/src/http/plugins/error-boundary.ts`
- [ ] T091 [US5] Prova de mutação de T084 e T085; evidência em `specs/001-bun-elysia-rewrite/evidence/US5.md`

**Checkpoint**: todas as stories prontas.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [ ] T092 [P] E2E de jornadas `app/tests/e2e/journeys.e2e.test.ts` (opt-in): processo real + `DB_FAKE_FIXTURES`, um fluxo por story (US1–US4) com cliente HTTP real
- [ ] T093 [P] Teste de sobrecarga `app/tests/perf/overhead.test.ts` (opt-in `APP_PERF=1`): p95 < 20 ms sobre o gateway falso em 1.000 requisições (SC-009)
- [ ] T094 [P] Teste `app/tests/contract/coverage.test.ts`: cada rota de `contracts/http-api.md` tem golden, teste de contrato e teste de integração; cada D-xx tem teste nomeado
- [ ] T095 Runbook de homologação e corte `specs/001-bun-elysia-rewrite/runbook.md` (variáveis, usuário de banco mínimo, porta lado a lado, checklist por app, rollback) ⛔ db/003
- [ ] T096 Revisão independente do diff completo por subagente QA sem contexto (regressões, asserções fracas, testes que passariam sem o fix, caminhos de erro silenciosos); achados em `specs/001-bun-elysia-rewrite/reviews/qa-01.md` e correção dos confirmados com o mesmo ciclo de teste
- [ ] T097 [P] `app/README.md` e atualização de `.claude/project/*` para a nova arquitetura; validar `quickstart.md` executando cada comando permitido
- [ ] T098 Reexecutar `python -I .claude/hooks/test_trava_banco_royce.py`; incluir na trava qualquer novo comando capaz de conectar em banco surgido na implementação (com teste vermelho → verde)
- [ ] T099 Relatório final (formato do CLAUDE.md global): o que mudou, testes e evidências de vermelho/mutação, comandos, validação no app com gateway falso, pendências db/00N e riscos

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (1)** → **Foundational (2)** → **US1 (3)** e **US2 (4)** (P1, podem andar em paralelo) →
  **US3 (5)** e **US4 (6)** (P2, paralelas) → **US5 (7)** → **Polish (8)**.
- US5 depende só da fundação para T084–T087; T088 precisa de `main.ts` (T044).

### Dentro da fundação

- T010 → T011 → T012 → T013 (oráculo). T012 precisa de `npm ci` na raiz (dependências do legado).
- T015 decide o driver: se o plano B for escolhido, T031/T032 mudam de forma (sidecar), o resto não.
- T014 → T023 → T024; T025 → T026; T027 → T028 → T029 → T030 → T031 → T032.
- T035–T040 antes de T041 → T042; T021 → T022 → T043 → T044.

### Story Dependencies

- Nenhuma story depende de outra; todas dependem de T042 (`create-app`) e T026 (gateway falso).
- Os testes de contrato (T048, T059, T070, T078) dependem dos golden (T012).

### Parallel Opportunities

- Setup: T002 ∥ T003 ∥ T006.
- Fundação: T017 ∥ T019 ∥ T025 ∥ T027 ∥ T029 ∥ T033 ∥ T035 ∥ T037 ∥ T039 (arquivos distintos).
- Dentro de cada story: todas as tasks de teste `[P]` juntas.

## Parallel Example: User Story 1

```text
T045 horario.test.ts        T046 portaria.use-cases.test.ts
T047 portaria.routes.test.ts T048 portaria.contract.test.ts  T049 R07-portaria-sem-horario.test.ts
→ todas vermelhas → T050 → T051 → T052 → T053 → verdes → T054 (mutação)
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fases 1 e 2 (com os golden do legado prontos).
2. US1 → validar com gateway falso e e2e de boot → parar e mostrar ao usuário (checkpoint).

### Incremental Delivery

US1 → US2 (portaria completa, pronta para homologar com o app de portaria) → US3 → US4 → US5 → Polish.
Cada incremento: `bun run check` verde, evidências em `specs/001-bun-elysia-rewrite/evidence/`, revisão
do diff, commit com OK do usuário.

### Checkpoints obrigatórios com o usuário

1. Antes de T001: confirmar D-01…D-12 (research.md) e executar os pedidos `.claude/db/docs` 001–005.
2. Após T013: golden do legado revisados.
3. Após T015: decisão do driver.
4. Ao fim de cada story e após T096.
