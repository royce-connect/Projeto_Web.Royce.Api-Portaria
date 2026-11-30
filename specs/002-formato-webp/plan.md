# Implementation Plan: Foto do documento da portaria em WebP, com a regra de imagem do ERP

**Branch**: `fix-formato-webp` | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-formato-webp/spec.md`

## Summary

Duas mudanças na API legada, sem mudança de banco:

1. **Envio** (`POST /InserirDocumento`): atrás de `PORTARIA_IMG_TRATAR=1`, a foto passa pela regra de imagem
   do ERP (`ImgAdequarAoPadrao`, como portada no Ace4Storage), na ordem do contrato `regra-imagem-erp.md`, e é
   gravada em WebP quando compensa, com `TpArq`/`Descricao` do formato real. Fotos fora do padrão ou ilegíveis
   são recusadas com a mensagem do ERP.
2. **Leitura** (`GET /Documento`): rótulo pelo formato real (mesma detecção), `nosniff` e 404 para foto
   inexistente.

A regra fica em funções puras com o codificador injetado (testadas por tabela), e o `sharp` é só a fronteira.

## Technical Context

**Language/Version**: JavaScript CommonJS no Node do legado (`src/`, Express 4.17.1, `mssql` 6.2.0); versão de
Node da Vercel a conferir (W-16)

**Primary Dependencies**: **nova:** `sharp` (versão exata a fixar na T002); nenhuma outra

**Storage**: SQL Server do ERP via `Sc_Ger_M_PortariaArquivo` e `Sc_Ger_S_Portaria_Doc_Entrada`, sem mudança

**Testing**: `node --test` (unitários puros e motor com fixtures) e harness de caracterização
(`bun run characterize`, golden com `mssql` falso); prova de mutação manual

**Target Platform**: função Node na Vercel (produção atual da API antiga); Windows local para desenvolvimento

**Project Type**: web-service (mudança no legado)

**Performance Goals**: < 2 s por foto típica do app (SC-006)

**Constraints**: zero acesso a banco pelo agente; desligado = byte a byte igual; corpo ≤ 4,5 MB na Vercel
(W-13); nenhum metadado pessoal gravado ou logado

**Scale/Scope**: 2 rotas; 6 módulos novos pequenos em `src/imagem/`; ~400 linhas de produção estimadas

## Constitution Check

| Princípio | Como esta entrega atende |
|---|---|
| I. Trava de banco | Nenhum teste nem comando toca banco. Medições e versões viram os pedidos db/004, db/006 e db/007. O legado roda só no harness com `mssql` falso |
| II. Testes primeiro | Tabelas R01–R16, C01–C26 e P01–P17 escritas antes; vermelho registrado; prova de mutação por regra crítica (T019) |
| III. Tipagem estrita | Legado em JS: JSDoc nos tipos de `src/imagem/` e validação na fronteira. A reescrita porta a regra tipada (spec 001, T063 e nova task) |
| IV. Paridade | Desligado = golden atuais idênticos. Desvios ligados explícitos: conversão, mensagens novas (W-10), 404 da leitura (W-03), `image/jpeg` (W-02) |
| V. Design simples | Funções puras + uma fronteira (`motorSharp`); uma dependência nova justificada (W-06) |
| VI. Segredos | Nenhum segredo novo. Configuração por variáveis sem valor sensível. Log sem dado pessoal (FR-007, FR-011). R-01 continua no arquivo tocado (preexistente) |

**Gate**: aprovado com uma justificativa em Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/002-formato-webp/
├── spec.md
├── plan.md                         # este arquivo
├── research.md                     # fatos L/B/S e decisões W-01…W-17
├── data-model.md
├── quickstart.md                   # validação em homologação (usuário)
├── contracts/
│   ├── regra-imagem-erp.md         # regra normativa, ordem dos passos, R01–R16
│   ├── post-inserirdocumento.md    # fluxo do envio, mensagens, P01–P17
│   └── get-documento.md            # rótulo na leitura, C01–C26
├── referencias/                    # documentos do usuário (movidos de docs/)
├── checklists/requirements.md
├── tasks.md
└── evidence.md                     # criado na implementação
```

### Source Code (repository root)

```text
src/
├── imagem/
│   ├── formato.js          # detectarFormato, extensao, tipoDoConteudo (puro)
│   ├── padrao.js           # interpretarPadrao(env) (puro)
│   ├── regra.js            # adequarAoPadrao(imagem, padrao, codificar) (puro, codificador injetado)
│   ├── entrada.js          # decodificaBase64Estrito, validaDocumento, montaDescricao (puro)
│   ├── motorSharp.js       # fronteira: decodificarEmPe, codificar (sharp)
│   └── tratarFoto.js       # orquestra os passos do envio; devolve { ok, parametros } | { erro }
├── Controllers/Documento.js  # IncluiDoc: chama tratarFoto se TRATAR=1; Imagem: tipoDoConteudo + 404
└── index.js                  # sem mudança (limite de corpo continua)

app/
├── scripts/characterize.ts             # inclui os novos *.check.cjs
└── tests/
    ├── characterization/
    │   ├── imagem-formato.check.cjs    # C01–C23 + tipoDoConteudo
    │   ├── imagem-padrao.check.cjs     # R11, R12, R15, R16
    │   ├── imagem-regra.check.cjs      # R01–R14 com codificador falso
    │   ├── imagem-entrada.check.cjs    # base64, documento, descrição
    │   └── imagem-motor.check.cjs      # sharp real com fixtures
    ├── fixtures/imagens/               # geradas por script determinístico (sem fotos pessoais)
    └── contract/scenarios.json + golden/legacy/   # P01–P17, C24–C26
```

**Structure Decision**: a regra é a parte que precisa ser idêntica à do ERP. Separada do codificador, ela é
testada por tabela, revisada contra o C# do Storage linha a linha e portada para a reescrita sem mudança.

## Sequência

1. Linha de base (harness e check verdes) e pedidos de ambiente (Vercel, db/007 "antes").
2. Leitura primeiro (menor risco, já necessária para qualquer WebP): C01–C26 vermelho → verde.
3. Regra pura: R01–R16 vermelho → verde, depois revisão contra o `TratamentoImagem.cs`.
4. Entrada e padrão puros; motor `sharp`; orquestração; rota (P01–P17).
5. Mutações, revisão independente, validação em homologação (quickstart), ligar em produção só com OK.

## Complexity Tracking

| Violação | Por que precisa | Alternativa mais simples rejeitada porque |
|---|---|---|
| Dependência nativa nova (`sharp`) | Codificar WebP com perda e redimensionar com qualidade no servidor | Puro JS (`jimp`) não tem codificador WebP comparável e é lento; chamar o Storage expõe serviço público (W-06) |
