# Research: Reescrita da Royce Portaria API (Bun + Elysia)

Phase 0 do `/speckit-plan`. Cada item: **Decisão**, **Por quê**, **Alternativas rejeitadas** e, quando a
decisão ainda depende de prova, o **spike** (task) que a confirma. Nada aqui foi validado contra banco.

## Decisões técnicas

### T-01: Runtime e framework
- **Decisão:** Bun (fixar a versão estável instalada na T001; máquina local tem 1.3.9) + Elysia 1.4.x
  (versão exata fixada no `package.json`, sem `^`).
- **Por quê:** pedido do usuário; Elysia traz validação TypeBox com inferência de tipos e `app.handle()`
  para testes em memória sem abrir porta.
- **Alternativas:** Hono (também tipado, mas o usuário pediu Elysia).

### T-02: Driver SQL Server
- **Decisão:** pacote `mssql` (sobre `tedious`, JavaScript puro), versão estável mais recente, com
  **um `ConnectionPool` por banco** (nunca o pool global).
- **Por quê:** é o mesmo driver do legado (menor risco de divergência de tipos de retorno); `Bun.sql` não
  suporta SQL Server; drivers nativos via FFI/ODBC estão em alfa e exigem ODBC instalado no servidor.
- **Risco:** não há fonte oficial confirmando `tedious` no Bun. **Spike T015**: rodar o adaptador contra
  SQL Server em contêiner (`APP_IT_SQL=1`) cobrindo conexão TLS, `execute` com todos os tipos usados,
  `raiserror`, timeout e cancelamento.
- **Plano B (se o spike falhar):** manter o adaptador SQL num processo Node mínimo (sidecar local, mesmo
  contrato `ProcedureGateway` via HTTP no loopback). O domínio e a camada HTTP não mudam.

### T-03: Fronteira de banco = `ProcedureGateway`
- **Decisão:** porta única `ProcedureGateway.execute(descriptor, params) → Promise<Result<Row[], GatewayError>>`.
  Cada procedure tem um **descritor tipado** (`defineProcedure`) com banco, nome, parâmetros (tipo SQL) e
  formato da linha. Implementações: `MssqlProcedureGateway` (produção) e `FakeProcedureGateway`
  (testes, e2e e desenvolvimento local).
- **Por quê:** o sistema inteiro é "validar → chamar procedure → devolver recordset"; essa é a única
  fronteira de I/O e o único ponto que precisa de dublê. Permite testar 100% sem banco (princípio I).
- **Alternativas:** repository por entidade (abstração sem segundo uso, YAGNI); ORM (não há tabelas, só
  procedures).

### T-04: Oráculo de paridade = harness de caracterização do legado
- **Decisão:** executar o **próprio código legado** (Express + controllers) em Node, dentro de testes,
  com o módulo `mssql` substituído por um falso que grava as chamadas e devolve fixtures. As respostas
  (status, headers relevantes, corpo) viram arquivos **golden** em
  `app/tests/contract/golden/legacy/`. Os testes de contrato da API nova comparam com esses golden; cada
  divergência só é aceita se estiver na lista D-xx e tiver teste próprio.
- **Por quê:** não existe ambiente de homologação e o agente não pode tocar o banco; o legado em si é o
  oráculo mais fiel para o formato de resposta (serialização de `Buffer`, 203, 404, caixa de rota).
- **Segurança:** o harness carrega **antes** um guard de rede que derruba qualquer socket para fora do
  loopback e verifica que o `mssql` real não foi carregado; o falso grava só o nome do banco da
  connection string, nunca usuário/senha.
- **Alternativa rejeitada:** escrever os golden à mão a partir da leitura (sujeito a erro de leitura).

### T-05: Pirâmide de testes e ferramentas
| Camada | Ferramenta | O que cobre | Banco |
|---|---|---|---|
| Unit | `bun test` | domínio puro, normalização, base64, content-type, config, mapeamento de erros, canonicalização de rota | nenhum |
| Integração HTTP | `bun test` + `app.handle(new Request(...))` | rota → schema → caso de uso → gateway falso → resposta | gateway falso |
| Contrato/paridade | `bun test` + golden do legado | formato exato por rota e cenário | gateway falso |
| Regressão | `bun test`, `tests/regression/` | um arquivo por defeito (R-03…R-08 e novos), nome de história, prova de mutação no relatório | gateway falso |
| Integração SQL | `bun test` + `@testcontainers/mssqlserver` (opt-in `APP_IT_SQL=1`) | `MssqlProcedureGateway` contra SQL Server descartável com procedures **falsas** de mesma assinatura | contêiner local |
| E2E | `bun test` (opt-in `APP_E2E=1`) + `Bun.spawn` do servidor real em porta efêmera | processo real, config por env, logs, health, desligamento | gateway falso via `DB_DRIVER=fake` |
| Caracterização | `node --test` (Node 24) | executa o legado e gera/valida golden | `mssql` falso |
- Sem Docker ativo, a camada SQL é **pulada com aviso explícito** (nunca falha, nunca finge passar).
  Docker 29.2 está instalado, mas o daemon estava parado em 2026-11-25.
- Guard de rede em todos os testes (`bunfig.toml` `[test] preload`): permite só `127.0.0.1`/`::1`/
  `localhost`; teste próprio prova que o guard bloqueia (usando IP de documentação `203.0.113.10`).

### T-06: Rotas sem diferenciar caixa e com barra final
- **Decisão:** função pura `canonicalizePath(pathname) → rota canônica | undefined` aplicada num
  wrapper do `fetch` antes do roteador do Elysia (reescreve a URL para a grafia canônica).
- **Por quê:** Express aceita `/portaria`, `/PORTARIA/`; o roteador do Elysia é sensível a caixa.
  `strictPath: false` só resolve a barra final.
- **Teste:** tabela de casos unitária + integração para cada rota em 3 grafias.

### T-07: Serialização no formato do legado
- **Decisão:** serializador explícito `toLegacyJson(rows)`: `Buffer`/`Uint8Array` → `{ "type": "Buffer",
  "data": [...] }`; `Date` → ISO UTC (`toISOString`); `bigint` → string; `null` mantido.
- **Por quê:** `res.json()` do Express usa `JSON.stringify`; depender do comportamento implícito do Bun
  é frágil. Tipos exatos por coluna dependem do pedido `.claude/db/docs/001`.

### T-08: Configuração
- **Decisão:** `loadConfig(env)` puro, validado com TypeBox; variáveis: `APP_ENV`, `PORT` (3333),
  `LEGACY_COMPAT` (`true`), `API_CLIENT_TOKENS` (lista; inclui o valor atual dos apps em produção),
  `DB_DRIVER` (`mssql` | `fake`), `APP_DB_ALLOW_REAL`, `DB_FAKE_FIXTURES`, e um bloco por banco
  (`DB_MANBRAPE_*`, `DB_ROYCE_*`, `DB_ROYCE_CTG_*`, `DB_DS_*`: host, porta, banco, usuário, senha,
  encrypt, trustServerCertificate), `DB_REQUEST_TIMEOUT_MS` (15000), `HTTP_TIMEOUT_MS` (30000),
  `BODY_LIMIT_BYTES` (20 MiB).
- Regras: `DB_DRIVER=fake` proibido em `production`; `DB_DRIVER=mssql` exige `APP_DB_ALLOW_REAL=1`;
  erro cita a variável, nunca o valor.

### T-09: Erros como valores
- **Decisão:** `Result<T, E>` próprio (pequeno, sem dependência) e união discriminada `AppError`
  (`Unauthorized | Validation | NotFound | ProcedureFailed | DatabaseUnavailable | PayloadTooLarge |
  MalformedBody | RouteNotFound | Unexpected`). Um único `toHttpResponse(error, mode)` aplica a tabela
  de `contracts/error-mapping.md`.

### T-10: Logs
- **Decisão:** logger JSON mínimo próprio (uma linha por evento, `stdout`), `requestId` (gerador
  injetável), sem corpo de requisição, sem `Arquivo_64`, sem `Conteudo`; documento e crachá mascarados.

### T-11: Lint, formato e gate
- **Decisão:** Biome (`noExplicitAny: error`), `tsc --noEmit`, varredura de segredos própria
  (`scripts/check-secrets.ts`, com testes), cobertura do `bun test --coverage` com limite em
  `bunfig.toml`. `bun run check` encadeia tudo + testes da trava (`python -I .claude/hooks/...`).

### T-12: Localização do código novo e corte
- **Decisão:** novo código em `app/` (pacote próprio). O legado em `src/` não é alterado até o corte.
  Homologação: nova API em outra porta (ex.: 3334) ao lado da legada; corte troca a porta/serviço.
  Remoção do legado é feature futura, com OK do usuário.

## Decisões de comportamento (D-xx): confirmar com o usuário antes de `/speckit-implement`

Padrão escolhido entre parênteses. Todas valem no modo compatível (padrão); o modo estrito está em
`contracts/error-mapping.md`.

| ID | Situação | Legado | Novo (padrão) | Motivo |
|---|---|---|---|---|
| D-01 | Modo de compatibilidade | n/a | `LEGACY_COMPAT=true` | apps em campo não mudam |
| D-02 | Credencial dos apps | token único fixo no código (`src/padrao.js`) | lista em `API_CLIENT_TOKENS`, valor atual incluído | permite rotacionar/ter um token por app sem quebrar |
| D-03 | Campo obrigatório ausente (`Id_Horario`) | 404 `{"Mensagem":{}}` | 404 `{"Mensagem":"Id_Horario é obrigatório"}` | FR-018/FR-019 |
| D-04 | Inteiro inválido (`Codigo=abc`, `1.5`, overflow) | 404 com objeto de erro do driver | 404 `{"Mensagem":"Codigo deve ser um número inteiro"}` | mensagem legível; aceitar só `^-?\d+$` dentro de int32 |
| D-05 | Base64 inválido | grava bytes corrompidos | 404 `{"Mensagem":"Arquivo_64 inválido"}`; prefixo `data:` aceito | integridade do documento |
| D-06 | Content-type da imagem | sempre `image/jpg` | assinatura do conteúdo, depois `TpArq`, padrão `image/jpeg` (revisado em 2026-11-30 pela spec 002, W-01) | FR-013; `TpArq` confirmado no result set (db/004). Quando a spec 002 entrar no legado, os golden de `documento.*` já trazem esse comportamento |
| D-07 | Imagem inexistente | **sem resposta** (requisição pendurada, R-10; golden F-02) | 404 `{"Mensagem":"Documento não encontrado"}` | FR-019 |
| D-08 | Auth errada na imagem | abre conexão no banco + resposta dupla; corpo `{"success":false,"message":"Não permitido"}` | 203 único com o **mesmo corpo**, sem banco | R-05 (golden F-01/F-03) |
| D-09 | Erro de conexão/timeout | requisição pendurada ou objeto de erro | 404 `{"Mensagem":"Banco de dados indisponível"}` | R-04, FR-010 |
| D-10 | Rota inexistente / JSON malformado / corpo grande | HTML do Express (404/400/413) | mesmo status, corpo `{ "Mensagem": ... }` | cliente JSON consistente |
| D-11 | Query repetida (`?Documento=a&Documento=b`) | array passado ao driver (indefinido) | 404 `{"Mensagem":"Documento informado mais de uma vez"}` | entrada ambígua |
| D-12 | Header `Authorization` repetido | Node usa o primeiro | recusado (valor combinado não confere) | caso raro; mais seguro |

## Pendências que dependem do banco (executadas pelo usuário)

| Pedido | Bloqueia |
|---|---|
| `.claude/db/docs/001` assinaturas e result sets | descritores (T024), fixtures SQL (T016), tipos de coluna (T031) |
| `.claude/db/docs/002` amostras anonimizadas | fixtures realistas de contrato (T048, T059, T070, T078) |
| `.claude/db/docs/003` usuário mínimo | runbook de implantação (T095) |
| `.claude/db/docs/004` valores de `TpArq` | respondido em parte em 2026-11-30 (`TpArq` vem no result set); não bloqueia mais T055/T063 |
| `.claude/db/docs/005` procedure da DS | confirmação de US3 cenário 2 (T069) |

Enquanto pendentes, as tasks usam o que o código legado revela e ficam marcadas `⛔ bloqueio: db/00N` para o
ajuste final.

## Fontes consultadas (2026-11-25)

- Elysia: configuração `strictPath` ([elysiajs.com/patterns/configuration](https://elysiajs.com/patterns/configuration)),
  releases 1.4.x ([newreleases.io](https://newreleases.io/project/github/elysiajs/elysia/release/1.4.22)).
- Testcontainers para Node: [node.testcontainers.org/modules/mssqlserver](https://node.testcontainers.org/modules/mssqlserver).
- Driver: `tedious` com TDS 8 / `encrypt: 'strict'`; nenhuma confirmação oficial de Bun (daí o spike T015);
  alternativa FFI em alfa: [github.com/tsdrivers/mssql](https://github.com/tsdrivers/mssql).
