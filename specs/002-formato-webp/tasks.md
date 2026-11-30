---

description: "Tasks da foto do documento em WebP com a regra de imagem do ERP"
---

# Tasks: Foto do documento da portaria em WebP, com a regra de imagem do ERP

**Input**: Design documents from `/specs/002-formato-webp/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (regra-imagem-erp, post-inserirdocumento,
get-documento), quickstart.md

**Tests**: OBRIGATÓRIOS (constituição, princípio II). Toda task de teste é vista falhando **pelo motivo
esperado**, com a asserção registrada em `evidence.md`, antes da implementação. As regras críticas ganham
prova de mutação (T019).

**Status**: em implementação desde 2026-11-30. T001–T020 feitas (evidências em `evidence.md`); T021 em
andamento; T004, T023–T025 dependem do usuário. Desvios registrados: T003 gera as imagens em memória (sem
binário versionado); T016 virou `imagem-rota.check.cjs` (asserções semânticas na rota real com mssql falso)
em vez de golden por cenário, porque o conteúdo tratado tem centenas de KB.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: pode rodar em paralelo (arquivos diferentes, sem dependência de task incompleta)
- **[Story]**: US1…US5 (spec.md)
- **⛔**: depende de algo executado pelo usuário (pedido de banco ou painel)

## Regras de execução

1. **Nunca** acessar banco nem subir o legado fora do harness (`mssql` falso). Dúvida de banco → pedido em
   `.claude/db/docs`.
2. Golden só são regravados com `UPDATE_SNAPSHOTS=1` depois do verde, com o diff revisado: com o tratamento
   desligado, **nenhum** golden de `inserirdocumento.*` pode mudar.
3. Fixtures de imagem geradas por script determinístico, sem foto de pessoa nem documento real.
4. Commits em Conventional Commits, com teste e correção no mesmo commit, **só com OK do usuário**.

---

## Phase 1: Setup

- [X] T001 Linha de base: `cd app && bun run characterize` e `bun run check` verdes; registrar em
  `specs/002-formato-webp/evidence.md`.
- [X] T002 Adicionar `sharp` ao `package.json` da raiz com versão exata (estável há ≥ 2 semanas) e
  `engines.node` compatível; `npm install`; registrar a versão e o motivo em `research.md` W-16. Conferir que
  `require("sharp")` carrega no Windows local e que o `package-lock.json` traz o binário Linux x64 (Vercel).
- [X] T003 [P] Script `app/tests/fixtures/imagens/gerar.cjs` (usa `sharp`) que cria, de forma determinística:
  JPEG 1200×1600 com textura e texto; JPEG com EXIF de orientação 6; JPEG com GPS; PNG com alfa; PNG opaco;
  WebP; JPEG truncado (cabeçalho válido, corpo cortado); PNG 10001×10000 de uma cor (> 100 MP); arquivo
  `%PDF-`. Gravar as fixtures e um `README.md` com o que cada uma prova.
- [ ] T004 ⛔ Pedir ao usuário: dados do painel da Vercel (quickstart §0) e o bloco "antes" do db/007.

---

## Phase 2: Leitura (US4, US5): base para qualquer WebP

- [X] T005 [P] [US4] Teste `app/tests/characterization/imagem-formato.check.cjs`: `detectarFormato` e
  `tipoDoConteudo` com C01–C23 de `contracts/get-documento.md`, um `test` por caso com nome de história
  (`webp_rotulado_jpg_sai_como_webp`). Incluir na lista de checks de `app/scripts/characterize.ts`.
  Vermelho esperado: módulo inexistente, depois falha por valor.
- [X] T006 [P] [US4][US5] Cenários de leitura no harness: novos `documento.imagem-webp` (C01),
  `documento.imagem-webp-rotulada-jpg` (C02), `documento.conteudo-nulo` (C25), `documento.conteudo-vazio`
  (C26); alterados `documento.imagem` (`image/jpeg`), `documento.imagem-png` (`image/png`),
  `documento.zero-linhas` (404 com mensagem, `unhandled: []`). Golden escritos à mão, com `nosniff`.
  Vermelho esperado: diferença de cabeçalhos e de status.
- [X] T007 [US4] Implementar `src/imagem/formato.js` (port de `FormatoImagem.Detectar` e mapa de
  `content-type`). T005 verde.
- [X] T008 [US4][US5] Alterar `Imagem` em `src/Controllers/Documento.js`: ler a linha antes de responder; 404
  sem linha/conteúdo; `content-type` por `tipoDoConteudo` e `X-Content-Type-Options: nosniff`. Não mexer na
  autorização (R-05). T006 verde; regravar e revisar o diff dos golden.

---

## Phase 3: Regra do ERP, pura (US1, US2)

- [X] T009 [P] [US1][US2] Teste `app/tests/characterization/imagem-regra.check.cjs`: `adequarAoPadrao` com o
  codificador falso de `contracts/regra-imagem-erp.md` §7, casos R01–R10, R13 e R14. Asserções exatas: tipo
  de resultado, formato, largura, altura, qualidade, rodada, lista de rodadas tentadas e texto da mensagem.
  Um teste extra conta as chamadas ao codificador por rodada, para provar a ordem: mínimo primeiro, depois
  máximo → mínimo, e o alternativo só depois de caber.
- [X] T010 [P] [US1] Teste `app/tests/characterization/imagem-padrao.check.cjs`: `interpretarPadrao` com R11,
  R12, R15 e R16, mais ausência total (padrão `SIS_IMG*`), `" 80 "`, `"80.5"`, `"1e2"`, `"+75"`,
  `TRATAR` = `"1"`, `"true"`, `"0"`, ausente.
- [X] T011 [US1][US2] Implementar `src/imagem/padrao.js` e `src/imagem/regra.js` (arredondamento meio para o
  par explícito, constantes do contrato §2, ordem do §4). T009 e T010 verdes.
- [X] T012 [US1] Revisão da regra contra `Ace4.Arquivos.Web/Servicos/TratamentoImagem.cs` (`9de9cfb`), passo
  a passo, registrando em `evidence.md` a linha do C# que corresponde a cada passo do port e qualquer
  diferença. Só leitura no Storage.

---

## Phase 4: Entrada, motor e rota (US1, US2, US3)

- [X] T013 [P] [US2] Teste `app/tests/characterization/imagem-entrada.check.cjs`: `decodificaBase64Estrito`
  (válido, `data:` prefixo, `\r\n`, sem padding, caractere inválido, só espaços, vazio, bytes conferidos),
  `validaDocumento` (vazio, espaços, 14, 15, `:`, `\`, acento e apóstrofo, número) e `montaDescricao`
  (normal, nome com 100+ caracteres mantendo `.webp`).
- [X] T014 [P] [US1][US2] Teste `app/tests/characterization/imagem-motor.check.cjs` com `sharp` real e as
  fixtures de T003: JPEG 1200×1600 → resultado `tratado` webp ≤ 350 KB e menor que a entrada; orientação 6
  → saída em pé; GPS → saída sem EXIF; PNG com alfa → sem fundo preto; truncado → mensagem de ilegível;
  > 100 MP → mensagem de grande demais; PDF → ilegível. Se o `sharp` não carregar, **pular com aviso
  explícito**, nunca passar em silêncio.
- [X] T015 [US1][US2] Implementar `src/imagem/entrada.js`, `src/imagem/motorSharp.js` e
  `src/imagem/tratarFoto.js` (ordem do contrato de `POST /InserirDocumento`). T013 e T014 verdes. Conferir
  a orientação EXIF do PNG (research W-06) e registrar.
- [X] T016 [P] [US1][US2][US3] Cenários de envio no harness, P01–P17 de `contracts/post-inserirdocumento.md`,
  com variável de ambiente por cenário (estender o harness para aceitar `env` no cenário, se ainda não
  aceitar). P01/P02 usam os golden atuais **sem mudança**. Nas recusas, conferir `calls.length === 0`.
- [X] T017 [US1][US2][US3] Alterar `IncluiDoc` em `src/Controllers/Documento.js`: com `TRATAR=1` e
  `TpOperacao === "I"`, chamar `tratarFoto` antes do `sql.connect`. Em erro, `404 {Mensagem}` sem abrir
  conexão; em sucesso, os parâmetros do resultado. Senão, o caminho de hoje sem nenhuma mudança. Log de uma
  linha (W-15). T016 verde.
- [X] T018 [US1] Medir o tempo de `tratarFoto` no JPEG 1200×1600 e no pior caso (4000×3000 com
  `TamMaxKB=50`) localmente; registrar. Se passar de 2 s no caso típico, investigar antes de seguir.

---

## Phase 5: Prova e revisão

- [X] T019 Prova de mutação (cópia em `.work/`, restaurar ao fim), cada uma com o teste que deve ficar
  vermelho:
  1. `Math.round` no lugar do arredondamento para o par → R13, R14;
  2. comparar com a original **antes** das tentativas (gravar a original direto quando serve) → R01;
  3. alternativo com `<=` em vez de `<` → um caso de empate a acrescentar em T009;
  4. não pular a rodada quando a mínima não cabe → teste de contagem de chamadas de T009;
  5. qualidades sem incluir o mínimo → R11;
  6. condição de parada sem `n > 4` quando o piso é 0 → R07;
  7. `writeHead` antes da leitura → `documento.zero-linhas`;
  8. tratar com `TRATAR` ausente → P01.
- [X] T020 Suíte completa: `cd app && bun run characterize && bun run check` (inclui `check-secrets`).
- [ ] T021 Revisão independente do `git diff` (subagente ou sessão nova, sem o contexto da implementação).

---

## Phase 6: Alinhamento e validação

- [ ] T022 [P] Spec 001: a task de port já foi registrada (T063a, em 2026-11-30). Ao fechar esta spec,
  conferir se os nomes de módulo e as tabelas citadas em T055, T063 e T063a ainda batem; se a regra mudou,
  atualizar lá.
- [ ] T023 ⛔ Validação em homologação pelo usuário (quickstart §1 a §4), com o resultado em `evidence.md`.
- [ ] T024 ⛔ Com o OK do usuário e os dados do painel: ligar em produção (`PORTARIA_IMG_TRATAR=1`), rodar
  db/007 "depois" e acompanhar os logs no primeiro dia.
- [ ] T025 ⛔ db/004 e db/006: se aparecer formato ou versão inesperados, novo caso nas tabelas, teste
  vermelho e ajuste.

---

## Dependencies & Execution Order

- T001 → T002 → T003. T004 corre em paralelo.
- Leitura: (T005, T006) → T007 → T008.
- Regra: (T009, T010) → T011 → T012.
- Envio: (T013, T014 depois de T003) → T015 → T016 → T017 → T018. Depende de T011.
- T019 → T020 → T021 → T023 → T024.

## Checkpoints obrigatórios com o usuário

1. Depois de T004: confirmar o painel da Vercel, D1 e a mensagem de documento inválido (spec, Assumptions).
2. Depois de T012: mostrar a revisão da regra contra o C# do Storage.
3. Depois de T019: mostrar a prova de mutação e o diff dos golden.
4. Antes de commit, push, deploy ou de ligar a variável em produção: OK explícito.
