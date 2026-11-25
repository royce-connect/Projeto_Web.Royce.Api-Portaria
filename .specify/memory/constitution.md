# Royce Portaria API Constitution

## Core Principles

### I. Trava de Banco (NON-NEGOTIABLE)

- O agente de IA MUST NOT executar `select`, `insert`, `update`, `delete`, `exec` de procedure nem abrir
  qualquer conexão aos bancos da aplicação (`manbrape_pro`, `royce`, `royce_ctg`, `Airo_DsAruja_Pro`),
  nem subir a API (legada ou nova) com acesso a eles.
- Toda dúvida que dependa do banco MUST virar um pedido em `.claude/db/docs/NNN-*.md`, executado pelo
  usuário. Decisões que dependem de um pedido pendente ficam marcadas como bloqueadas na task.
- A trava é aplicada pelo hook `.claude/hooks/trava-banco-royce.py` (com testes) e MUST ser atualizada
  sempre que o projeto ganhar um novo comando capaz de conectar no banco.
- O código novo MUST recusar conexão real sem `APP_DB_ALLOW_REAL=1` explícito.

Rationale: os únicos bancos existentes são de produção; um erro do agente grava ou expõe dados reais.

### II. Testes Primeiro com Prova de Regressão (NON-NEGOTIABLE)

- TDD: para cada critério de aceitação, teste vermelho (mostrando a asserção que falhou, pelo motivo
  esperado) → implementação mínima → verde → refatoração com a suíte verde.
- Todo bug encontrado (inclusive os do legado, R-01…R-09) MUST ganhar um **teste de regressão** com nome de
  história (`documento_sem_autorizacao_nao_responde_duas_vezes`) e **prova de mutação**: reverter só a
  correção e mostrar o teste falhando de novo.
- Pirâmide obrigatória, cada camada com propósito próprio:
  - **Unitário:** regras puras (domínio, normalização, mapeamento de erros, config).
  - **Integração:** app Elysia em memória (`app.handle(Request)`) com o `ProcedureGateway` falso; adapter
    SQL testado contra servidor TDS falso ou contêiner SQL Server descartável, nunca contra os bancos reais.
  - **E2E:** processo real do servidor Bun em porta efêmera, cliente HTTP real, gateway falso injetado por
    configuração de teste; opt-in `APP_E2E=1`.
  - **Contrato/regressão:** snapshots golden das respostas por rota, comparando com o comportamento
    documentado do legado.
- Fakes só na fronteira (gateway de procedure, relógio, gerador de ID); nunca mock do próprio código.
- Testes MUST ser determinísticos: sem rede, sem hora real, sem dependência de ordem. Teste intermitente é
  bug.
- Asserções fortes: status, corpo e headers exatos; erros conferidos por código e mensagem.
- Cobertura de linhas ≥ 95% em `src/domain` e `src/application`; cobertura não substitui a prova de mutação.

Rationale: é a regra mais importante do projeto, definida pelo usuário; o legado não tem nenhum teste.

### III. Tipagem Estrita de Ponta a Ponta

- TypeScript com `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `noImplicitOverride`, `noFallthroughCasesInSwitch`; `any` é proibido (lint), `unknown` + validação na
  fronteira.
- Schemas TypeBox (`t` do Elysia) são a fonte única de verdade de entrada e saída HTTP; tipos são
  derivados (`Static<typeof X>`), não duplicados.
- Cada procedure tem um descritor tipado (nome, parâmetros com tipo SQL, formato da linha de retorno);
  o gateway só aceita descritores.
- Erros esperados são valores (`Result`/união discriminada); `throw` só para falha inesperada.
- `tsc --noEmit` MUST passar sem erros nem `@ts-ignore`.

Rationale: o legado falha com `TypeError` em entradas ausentes; tipos e validação impedem isso por design.

### IV. Paridade de Contrato com o Legado

- Os apps em campo continuam funcionando sem atualização: mesmas rotas, métodos, nomes de campo, header
  `Authorization`, formato do recordset e de `{ Mensagem }`.
- Qualquer desvio (ex.: status 203 → 401, 404 genérico → 400/500) MUST estar listado na spec como decisão
  explícita, atrás de flag de compatibilidade (`LEGACY_COMPAT`) com padrão compatível, e coberto por teste
  nos dois modos.
- Bugs do legado são corrigidos (resposta dupla, requisição pendurada, pool compartilhado) desde que a
  correção não quebre um cliente que funcionava.

Rationale: reescrita que quebra o app de portaria para a operação do cliente.

### V. Design Simples com Fronteiras Explícitas

- Camadas: `domain` (puro, sem I/O) → `application` (casos de uso) → `infrastructure` (SQL, config,
  logger) → `http` (Elysia: rotas, schemas, plugins). Dependências só apontam para dentro.
- Handlers HTTP são finos: validam, chamam um caso de uso, mapeiam o resultado. Nenhuma regra em handler.
- Um pool de conexão por banco, criado no boot e reutilizado; nada de conexão global aberta/fechada por
  requisição.
- YAGNI: sem ORM, sem DI container, sem abstração sem segundo uso real.

### VI. Segredos Fora do Código

- Nenhuma credencial, host ou senha em código, teste, fixture, doc ou commit. Configuração vem de
  variáveis de ambiente validadas no boot (falha rápida com mensagem clara, sem ecoar o valor).
- Logs e respostas de erro MUST NOT conter segredos, connection strings ou dados pessoais além do
  necessário.

### VII. Observabilidade Útil

- Logs estruturados (JSON) com `requestId`, rota, status, duração e procedure chamada; sem
  `console.log` de depuração.
- Health check de liveness compatível (`/UptimeRobot`) e readiness separado que verifica os pools.

## Restrições Técnicas

- Runtime **Bun** (versão fixada em `package.json#engines` e `.bun-version`); framework **Elysia**;
  testes com `bun test`; lint/format com Biome; driver SQL Server definido no plano (research).
- Configuração por ambiente: `APP_ENV` (`test` | `development` | `production`), um bloco de conexão por
  banco, `LEGACY_COMPAT`, `APP_DB_ALLOW_REAL`.
- O código legado (`src/` em Node/Express) permanece intocado até o corte; o novo código vive em
  `app/` até substituir.

## Fluxo de Desenvolvimento e Quality Gates

- Spec-Driven Development com spec-kit: constitution → specify → plan → tasks → implement. Implementação
  só começa com ordem explícita do usuário.
- Gate local (`bun run check`) MUST passar antes de commit: `tsc --noEmit`, Biome, `bun test` (unit +
  integração + contrato), cobertura mínima, testes da trava de banco.
- Commits em Conventional Commits; teste junto com o código que ele cobre, no mesmo commit.
- Push, PR, deploy e qualquer contato com banco real só com OK explícito do usuário.
- Após cada lote de tasks, revisão independente do diff (subagente QA sem contexto da implementação).

## Governance

- Esta constituição prevalece sobre preferências individuais e templates. Em conflito, as instruções do
  usuário (CLAUDE.md global e da pasta Ace4) prevalecem, e esta constituição MUST ser emendada para
  refleti-las.
- Emendas: PR com a mudança, Sync Impact Report e versionamento semântico (MAJOR remove/redefine
  princípio, MINOR adiciona, PATCH esclarece).
- Toda revisão de task/PR confere os princípios I e II primeiro.

**Version**: 1.0.0 | **Ratified**: 2026-11-25 | **Last Amended**: 2026-11-25
