# Tabelas do arquivo da portaria (`sp_help`, recebido em 2026-11-30)

Resumo fiel do `sp_help` colado pelo usuário. Banco de origem do texto: `Airo_DsAruja_Hml` (ver
[README](README.md)).

## `Tc_Ger_Arquivo`

Criada em 2021-03-30. Sem identity: o `Id_Arquivo` vem de `SC_Ger_M_NovoLanc 110`.

| Coluna | Tipo | Nulo | Observação |
|---|---|---|---|
| `Id_Arquivo` | `int` | não | PK clustered `PK_Tc_Ger_Arquivo` |
| `Descricao` | `varchar(100)` | sim | nome sem extensão (as procs removem `.<TpArq>`) |
| `TpArq` | `varchar(5)` | **não** | extensão sem ponto; `WEBP` (4) e `JPEG` (4) cabem |
| `Conteudo` | `image` | sim | nulo quando o conteúdo está num banco `<db>_Doc*` ou em arquivo externo (`Caminho_Fisico`) _(inferência pela `Sc_Ger_S_Arquivo`)_ |
| `lg_Us_Inc` | `Lg_Us_Inc` (tipo do usuário, 10) | sim | default `dbo.Usuario()` |
| `Lg_Dt_Inc` | `Lg_Dt_Inc` (tipo do usuário, 8) | sim | default `dbo.Agora()` |
| `Id_TpArquivo` | `int` | não | FK `FK_Tc_Ger_Arquivo_Tc_Ger_TipoArquivo` → `Tc_Ger_TipoArquivo(Id_TpArquivo)`; a portaria usa `6` |
| `Caminho_Fisico` | `varchar(250)` | sim | arquivo fora do SQL Server (parâmetro `ARQ_DOC_GRAVAEXTERNO`) |
| `Altura`, `Largura`, `Tamanho` | `int` | sim | |
| `Dt_Imagem` | `datetime` | sim | |
| `Lng`, `Lat` | `numeric(9,6)` | sim | |
| `Lg_Us_Alt` | `varchar(10)` | sim | |
| `Lg_Dt_Alt` | `datetime` | sim | |

Referenciada por FK de 35 tabelas do ERP (compras, fiscal, folha, qualidade, portaria etc.), entre elas
`Tc_Ger_Portaria_Doc`. Qualquer mudança de estrutura nela afeta o ERP inteiro: **fora do escopo da API**.

### Amostra recebida (10 linhas, `Id_Arquivo` 105017 a 105026)

Arquivos de NF-e (`Id_TpArquivo = 4`), não da portaria. Os dados em si não são guardados aqui. O que a
amostra mostra:

- `TpArq` gravado em **maiúsculas, sem ponto**: `PDF`, `XML`.
- `Descricao` sem a extensão (ex.: `NFe<chave>`, `NFe<chave>_cancelada`, `NFe<chave>_CCe`).
- `Conteudo` preenchido na própria tabela (sem banco `_Doc` para essas linhas).
- Os primeiros bytes batem com o tipo: `PDF` começa com `25 50 44 46` (`%PDF`) e `XML` com
  `3C 3F 78 6D 6C` (`<?xml`). Isso confirma que identificar o formato pela assinatura do conteúdo é viável.
- `Caminho_Fisico`, `Altura`, `Largura`, `Tamanho`, `Dt_Imagem`, `Lng`, `Lat` nulos.

## `Tc_Ger_Portaria_Doc`

Criada em 2021-03-30. Vínculo documento do visitante → arquivo.

| Coluna | Tipo | Nulo | Observação |
|---|---|---|---|
| `Documento` | `char(14)` | não | parte da PK |
| `Id_Arquivo` | `int` | não | parte da PK; FK `FK_Tc_Ger_Portaria_Doc_Tc_Ger_Arquivo` → `Tc_Ger_Arquivo(Id_Arquivo)` |
| `Lg_Dt_Inc`, `Lg_Dt_Alt` | `Lg_Dt_Inc`/`Lg_Dt_Alt` | sim | default `dbo.Agora()` |
| `Lg_Us_Inc`, `Lg_Us_Alt` | `Lg_Us_Inc`/`Lg_Us_Alt` | sim | default `dbo.Usuario()` |

- PK clustered `PK_Tc_Ger_Portaria_Doc (Documento, Id_Arquivo)`: um documento pode ter **várias** fotos
  (confirma R-12); o mesmo par não se repete.
- Nenhuma FK aponta para ela.
