# Royce Portaria API

Instruções do projeto para agentes. Complementam `C:\Users\matth\source\repos\Ace4\CLAUDE.md` e o
CLAUDE.md global; em conflito sobre banco, **esta regra é a mais restritiva e prevalece**.

## Trava de banco (inegociável)

- O agente **nunca** executa `select`, `insert`, `update`, `delete`, `exec` de procedure nem qualquer
  conexão aos bancos desta aplicação (`manbrape_pro`, `royce`, `royce_ctg`, `Airo_DsAruja_Pro`).
- Nunca subir a API legada (`npm start`, `nodemon`, `node src/index.js`, `pm2`) nem a nova sem
  `DB_DRIVER=fake`. Nunca definir `APP_DB_ALLOW_REAL`.
- Tudo o que precisar ser validado no banco vira um pedido em `.claude/db/docs/NNN-*.md` (formato em
  `.claude/db/docs/README.md`), executado pelo usuário.
- Aplicada pelo hook `.claude/hooks/trava-banco-royce.py` (testes em
  `.claude/hooks/test_trava_banco_royce.py`). Ao surgir um comando novo capaz de conectar em banco,
  atualizar a trava com teste vermelho → verde.
- Hook (`.claude/settings.json` + `.claude/hooks/`) e pedidos de banco (`.claude/db/docs/`) são
  versionados junto com o projeto, para valerem em qualquer clone.

## Onde está o quê

- Legado (Node/Express, oráculo de comportamento): `src/`. Contexto e riscos: `.claude/project/`.
- Modernização (Spec-Driven Development com spec-kit): constituição em `.specify/memory/constitution.md`;
  feature em `specs/001-bun-elysia-rewrite/` (`spec.md`, `plan.md`, `research.md`, `data-model.md`,
  `contracts/`, `quickstart.md`, `tasks.md`).
- Foto do documento em WebP no legado (conversão no envio pela regra de imagem do ERP + rótulo na leitura):
  `specs/002-formato-webp/` (branch `fix-formato-webp`). A regra normativa e a ordem dos passos estão em
  `contracts/regra-imagem-erp.md`; os documentos de análise do usuário, em `referencias/`. Não crie pasta
  `docs/` na raiz: documentação de feature vai na pasta da spec, e a do projeto em `.claude/project/`.
- Definições de procedures/tabelas recebidas do usuário: `.claude/db/definicoes/` (texto como colado) e
  análise em `.claude/project/07-procedures.md`.
- Código novo (Bun + Elysia): `app/` (ainda não criado; implementação só com ordem do usuário).

## Testes

Regra mais importante do projeto: princípio II da constituição. Teste vermelho antes do código, prova de
mutação para cada regressão, nenhum teste contra banco real.
