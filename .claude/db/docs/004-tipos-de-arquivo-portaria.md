# 004: Tipos de arquivo gravados na portaria (`TpArq`)

- Status: **respondido em parte** (2026-11-30); falta a distribuição real em `manbrape_pro`
- Origem: D-06, T055, T063 (spec 001); spec 002 (`specs/002-formato-webp`), T012
- Banco: `manbrape_pro`
- Por que precisa: o legado responde toda imagem como `image/jpg`. A correção da spec 002 deriva o tipo da
  assinatura do conteúdo e, sem ela, de `TpArq`. Precisamos saber quais valores e formatos existem nas fotos
  da portaria, para cobrir todos na tabela de casos.

## Respondido em 2026-11-30 (definições coladas pelo usuário, origem `Airo_DsAruja_Hml`)

| Pergunta | Resposta | Fonte |
|---|---|---|
| A procedure de leitura devolve `TpArq` com `Conteudo`? | **Sim.** `Sc_Ger_S_Portaria_Doc_Entrada` → `Sc_Ger_S_Arquivo` devolve `Descricao, Id_TpArquivo, TpArq, TpAcao, Conteudo` | [07-procedures.md](../../project/07-procedures.md#sc_ger_s_portaria_doc_entrada) |
| Em que grafia? | Sem ponto, sem espaços nas pontas, **com a caixa gravada**. A portaria grava em maiúsculas (`JPG`, `WEBP`) | `Sc_Ger_M_PortariaArquivo` V6246, `Sc_Ger_S_Arquivo` V7488 |
| A tabela do conteúdo é `Tc_Ger_Arquivo`? | Sim (FK `Tc_Ger_Portaria_Doc` → `Tc_Ger_Arquivo`). O conteúdo pode estar também em `<banco>_Doc*` ou em arquivo externo | [tabelas-arquivo-portaria.md](../definicoes/tabelas-arquivo-portaria.md) |
| `WEBP` cabe? | Sim: `TpArq varchar(5)` | idem |
| O ERP aceita WebP? | Sim: `webp` está na lista de visualizáveis de `Sc_Ger_S_Arquivo` desde a V7486 (07/09/2026) | idem |
| Outros tipos na tabela? | Sim, no ERP em geral (`PDF`, `XML` na amostra de NF-e, `Id_TpArquivo = 4`). Para a portaria (`Id_TpArquivo = 6`) ainda não se sabe | amostra |

## Script que falta (somente leitura)

Distribuição de `TpArq` e dos 4 primeiros bytes das fotos da portaria. `Inicio` nulo indica conteúdo fora da
tabela principal (banco `_Doc` ou arquivo externo). Nesse caso, ver db/006.

```sql
select A.TpArq, substring( A.Conteudo, 1, 4 ) as Inicio, count( * ) as Quantidade from Tc_Ger_Portaria_Doc D with( nolock ) inner join Tc_Ger_Arquivo A with( nolock ) on A.Id_Arquivo = D.Id_Arquivo
group  by A.TpArq, substring( A.Conteudo, 1, 4 )
order  by Quantidade desc
```

Fotos que já são WebP pelo rótulo ou pela assinatura (`0x52494646` = `RIFF`):

```sql
select top 20 A.Id_Arquivo, A.TpArq, datalength( A.Conteudo ) as Bytes, substring( A.Conteudo, 9, 4 ) as Bytes_9_a_12, A.Lg_Dt_Inc from Tc_Ger_Portaria_Doc D with( nolock ) inner join Tc_Ger_Arquivo A with( nolock ) on A.Id_Arquivo = D.Id_Arquivo
where  substring( A.Conteudo, 1, 4 ) = 0x52494646 or A.TpArq = 'WEBP'
order  by A.Id_Arquivo desc
```

## Resultado esperado / o que procurar

- `JPG` com `Inicio = 0xFFD8FFE0`/`0xFFD8FFE1` (JPEG): a maioria, se o app sempre gerou JPEG.
- Qualquer `TpArq` ou `Inicio` fora da tabela de `specs/002-formato-webp/contracts/get-documento.md` vira
  caso novo (T012).
- `TpArq = 'JPG'` com `Inicio = 0x52494646`: WebP gravado com extensão errada. A detecção pelos bytes
  (W-01) cobre esse caso, e o registro confirma que ele acontece.
- `Bytes_9_a_12 = 0x57454250` (`WEBP`) nas linhas do segundo script.

## Resultado (preenchido pelo usuário)

_pendente_
