# Referências da demanda (documentos do usuário)

Documentos de análise escritos em 2026-11-27 e entregues pelo usuário em 2026-11-30 na pasta `docs/` da raiz.
Foram movidos para cá com o conteúdo conferido por hash SHA-256 antes e depois, e a pasta `docs/` foi
removida. **Única alteração posterior:** o valor literal do token fixo dos apps foi trocado por
`<token-dos-apps>` (5 ocorrências em `01` e 5 em `02`). A constituição (princípio VI) e o `check-secrets`
proíbem segredo literal em `specs/`, e o valor continua no código legado (R-02).

| Arquivo | Nome original | Conteúdo |
|---|---|---|
| [01-app-antigo-x-app-ace4.md](01-app-antigo-x-app-ace4.md) | `Portaria Royce - app antigo x app Ace4.md` | Os dois apps (antigo → esta API; novo → API v2), as URLs, os três caminhos de upload (portaria, Airo, Ace4Storage) e a autenticação |
| [02-upload-de-fotos-e-webp.md](02-upload-de-fotos-e-webp.md) | `Portaria Royce - upload de fotos e WebP.md` | Fluxo do upload do aparelho ao banco, `Sc_Ger_M_Arquivo`, versões A a E da conversão e o plano de QA |
| [03-webp-com-regras-do-ace4storage.md](03-webp-com-regras-do-ace4storage.md) | `Portaria Royce - WebP com regras do Ace4Storage.md` | Proposta escolhida: conversão na API com a regra do ERP já implementada no Ace4Storage (versão A + C) |

## Como estes documentos entram na spec

A decisão do documento 03 (conversão na API, regra do ERP, sem mudança de banco) é o escopo da spec
[`../spec.md`](../spec.md). A ordem normativa da regra está em
[`../contracts/regra-imagem-erp.md`](../contracts/regra-imagem-erp.md).

## Correções em relação a estes documentos

Levantadas em 2026-11-30, por leitura do código do Ace4Storage (`Ace4.Arquivos.Web`, `main` em `9de9cfb`) e
das definições de banco recebidas. Quando houver divergência, **valem a spec e o contrato**.

| Documento | O que diz | O que vale | Fonte |
|---|---|---|---|
| 02 §4.5, 03 §11 item 7 | Definição de `Sc_Ger_S_Portaria_Doc_Entrada` não enviada; ordem das fotos desconhecida | Recebida: devolve só o `max(Id_Arquivo)` do documento, com `TpArq` | `.claude/project/07-procedures.md` |
| 03 §2.2 passo 1 | Formato pelos bytes (lista de assinaturas) | Também exige **pelo menos 12 bytes**, e o BMP exige 18 bytes com tamanho de cabeçalho válido. MP4/MOV (`ftyp` sem marca HEIF/AVIF) não é imagem | `Servicos/FormatoImagem.cs` |
| 03 §2.2 passo 9 | Dimensões × 0,85ⁿ | O arredondamento é o `Math.Round` do .NET, que **arredonda .5 para o par**. O port em JavaScript precisa repetir isso, senão as dimensões divergem (ex.: 4000×3001 → 2000×**1500**, não 1501) | `Servicos/TratamentoImagem.cs` |
| 03 §1, 01 | Storage em `41e7a2b` | Lido em `9de9cfb`. A regra de tratamento é a mesma | `git log` do Storage |
| 02 §5, 02 §6 A | Critério SSIM, `sharp` com `effort: 6` e 1600 px | Substituídos pela regra do ERP (documento 03): o critério é tamanho (`TamMaxKB`), com o padrão `SIS_IMG*` | decisão do documento 03 |
| 03 §5 passo 9 | Idempotência em memória por 12 h | Fora desta entrega: esta API roda na Vercel (funções sem memória compartilhada entre instâncias) | `research.md` W-14 |
