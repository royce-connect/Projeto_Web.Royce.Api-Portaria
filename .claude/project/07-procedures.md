# Procedures: definições conhecidas

Definições de procedures do ERP que a API chama, recebidas do usuário e analisadas por leitura. Nenhuma foi
executada pelo agente (trava de banco do `CLAUDE.md` do projeto). Para as que ainda faltam, ver o pedido
[db/001](../db/docs/001-assinaturas-das-procedures.md).

| Procedure | Banco | Definição | Fonte |
|---|---|---|---|
| `Sc_Ger_M_PortariaArquivo` | `manbrape_pro` | abaixo | colada pelo usuário em 2026-11-27 (última versão no cabeçalho: V6246, 28/05/2024); recebida de novo em 2026-11-30, idêntica |
| `Sc_Ger_S_Portaria_Doc_Entrada` | `manbrape_pro` | [análise abaixo](#sc_ger_s_portaria_doc_entrada), [texto](../db/definicoes/Sc_Ger_S_Portaria_Doc_Entrada.sql) | colada em 2026-11-30 (V4972, 17/07/2020) |
| `Sc_Ger_S_Arquivo` | `manbrape_pro` | [análise abaixo](#sc_ger_s_arquivo), [texto](../db/definicoes/Sc_Ger_S_Arquivo.sql) | colada em 2026-11-30 (V7488, 09/09/2026) |
| `SC_Ger_M_NovoLanc` | `manbrape_pro` | [análise abaixo](#sc_ger_m_novolanc), [texto](../db/definicoes/SC_Ger_M_NovoLanc.sql) | colada em 2026-11-30 (V5080, 24/12/2020) |
| `Sc_Ger_M_Arquivo` | `manbrape_pro` | [resumo abaixo](#sc_ger_m_arquivo); texto ainda não recebido (db/006) | análise do usuário em `specs/002-formato-webp/referencias/02-upload-de-fotos-e-webp.md` §4.3 (V7488, 09/09/2026) |

As definições de 2026-11-30 vieram de `Airo_DsAruja_Hml`, segundo as FKs do `sp_help` colado junto. É
**inferência** que `manbrape_pro` tem a mesma versão, e isso está a conferir no pedido
[db/006](../db/docs/006-versao-procedures-arquivo-manbrape.md). Estrutura das tabelas:
[tabelas-arquivo-portaria.md](../db/definicoes/tabelas-arquivo-portaria.md).

Dependências citadas que **ainda não temos** em texto: `Sc_Ger_M_Arquivo` (só a análise) e as de leitura
`Sc_Ger_S_Portaria_Doc`, `Sc_Ger_S_Portaria_Doc_Saida`, `Sc_Ger_I_Portaria`; função `dbo.Padrao_String`.

---

## `Sc_Ger_M_PortariaArquivo`

Chamada por `POST /InserirDocumento` (`src/Controllers/Documento.js`, `IncluiDoc`). Grava a foto do
documento de um visitante e o vínculo documento → arquivo.

### Parâmetros

| Parâmetro | Tipo | Enviado pela API (app de portaria) | Observação |
|---|---|---|---|
| `@V_TpOperacao` | `char(1)` | `'I'` | Só `I` (incluir) e `D` (excluir) fazem algo. Não existe `A` |
| `@V_Documento` | `char(14)` | número digitado no app | Valor com mais de 14 caracteres é **truncado sem erro** |
| `@V_Id_Arquivo` | `int` | `0` | Em `I` é **ignorado**: sobrescrito pelo Id gerado. Em `D` não é usado |
| `@V_Id_TpArquivo` | `int` | `6` | Repassado a `Sc_Ger_M_Arquivo` |
| `@V_Descricao` | `varchar(100)` | `'<Documento>.jpg'` | Normalizado (abaixo) |
| `@V_TpArq` | `varchar(5)` | `'jpg'` | Normalizado para `JPG` |
| `@V_Conteudo` | `image` | `Buffer` do base64 (`null` se vazio) | Não validado aqui |

### Fluxo

1. **Normalização** (sempre):
   - `Descricao`: `isnull` → `''`, remove `/`, `ltrim/rtrim`.
   - `TpArq`: `isnull` → `''`, remove `.`, `ltrim/rtrim`, `upper`.
   - Se `Descricao` termina em `.` + `TpArq`, a extensão é removida (regra da V6246, igual à de
     `Sc_Ger_M_Arquivo`). Ex.: `'12345678900.jpg'` + `'jpg'` → `Descricao = '12345678900'`, `TpArq = 'JPG'`.
     A comparação `.jpg` × `.JPG` só casa porque a collation é case-insensitive _(inferência: collation
     padrão CI; confirmar)_.
2. **`I`**:
   1. `exec SC_Ger_M_NovoLanc 110, @V_Id_Arquivo out`: gera o próximo Id do lançamento 110 _(inferência:
      numerador do ERP)_. Retorno **não verificado**.
   2. `exec @NumErro = Sc_Ger_M_Arquivo 'I', @V_Id_Arquivo, @V_Id_TpArquivo, @V_Descricao, @V_TpArq,
      @V_Conteudo`: grava o arquivo _(inferência: em `Tc_Ger_Arquivo`)_. `@NumErro <> 0` → erro
      `*** Erro ao incluir arquivo. ***`.
   3. `insert Tc_Ger_Portaria_Doc (Documento, Id_Arquivo)`: vínculo. Falha → `*** Erro ao incluir arquivo
      na tabela de doctos. ***`.
3. **`D`**: `delete Tc_Ger_Portaria_Doc where Documento = @V_Documento`. Remove **todos** os vínculos do
   documento e **não apaga o arquivo** (o delete por `Id_Arquivo` e a chamada a `Sc_Ger_M_Arquivo 'D'`
   estão comentados desde a V5016). Nem a API nem o app chamam `D` hoje.
4. **Outro valor de `TpOperacao`** (ou `null`): nada acontece e retorna `0`.
5. **Erro** (`Error:`): `raiserror( @MsgErro, 11, 1 )` e `return 1`. Mensagem padrão: `*** Houve problemas
   ao gravar informações do arquivo no sistema. ***`.

### Saída e como a API trata

| Situação | Procedure | API (`IncluiDoc`) | App (`pages/camera`) |
|---|---|---|---|
| Sucesso | sem `select`; `return 0` | `200`, corpo vazio (`recordset` indefinido) | Só olha `status == 200`, vai para Portaria |
| Erro | `raiserror` severidade 11 | `404 { "Mensagem": "<texto do raiserror>" }` | Mostra `error.response.data.Mensagem` |
| `TpOperacao` inválido | `return 0` silencioso | `200` | Trata como sucesso |

### Tabelas

| Tabela | Uso | Colunas vistas |
|---|---|---|
| `Tc_Ger_Portaria_Doc` | vínculo documento → arquivo | PK `(Documento, Id_Arquivo)`, FK para `Tc_Ger_Arquivo` ([estrutura](../db/definicoes/tabelas-arquivo-portaria.md)) |
| `Tc_Ger_Arquivo` | metadados e conteúdo, via `Sc_Ger_M_Arquivo` (confirmado pela FK; o corpo de `Sc_Ger_M_Arquivo` ainda não foi visto) | `TpArq varchar(5) not null`, `Conteudo image null`, `Id_TpArquivo` FK ([estrutura](../db/definicoes/tabelas-arquivo-portaria.md)) |

### Pontos de atenção (detalhe em [05-riscos-e-debitos.md](05-riscos-e-debitos.md), R-11 a R-16)

- **Sem transação** entre `NovoLanc`, `Sc_Ger_M_Arquivo` e o `insert` do vínculo (R-11). A API também
  não abre transação.
- **Sem proteção contra duplicidade**: cada `I` cria um arquivo e um vínculo novos para o mesmo documento
  (R-12). A câmera do app não bloqueia duplo toque. A leitura (`Sc_Ger_S_Portaria_Doc_Entrada`) só devolve
  o arquivo de **maior** `Id_Arquivo`, ou seja, a foto mais recente; as anteriores ficam gravadas sem uso.
- **Formato não validado** (R-15): `TpArq` é só a extensão declarada pelo cliente. Nada confere se o conteúdo
  é daquele tipo, então um WebP enviado com `TpArq = 'jpg'` fica gravado como `JPG`. `'webp'` é gravado
  como `WEBP` e `'.webp'` também (o ponto é removido).
- **`@V_TpArq varchar(5)` trunca sem erro** (R-16): um tipo MIME no lugar da extensão (`'image/webp'`) vira
  `'IMAGE'`.
- **`D` deixa o arquivo órfão** (R-13).
- **`char(14)` trunca** documentos longos sem erro, podendo vincular fotos de documentos diferentes ao
  mesmo valor (R-14).
- Menores: com `TpArq` vazio, a regra de extensão compara o último caractere com `.` e pode cortar um ponto
  final da descrição; `image` é tipo obsoleto (substituto: `varbinary(max)`).

### Definição (como recebida)

```sql
create or alter procedure [dbo].[Sc_Ger_M_PortariaArquivo]
@V_TpOperacao    char(1),        --D(excluir) I(incluir)
@V_Documento    char(14),
@V_Id_Arquivo    int,
@V_Id_TpArquivo int,            --6
@V_Descricao    varchar(100),    --<nome-arquivo-imagem>.JPG
@V_TpArq        varchar(5),        --JPG
@V_Conteudo        image
AS

-- ACE4 TECNOLOGIA
-- V4968 ** LEANDRO ++ 14/07/2020 09:53:34 °° VMLEANDRO
-- primeira publicação
-- V5016 ** LEANDRO ++ 11/09/2020 11:15:01 °° VMLEANDRO
-- alteração na operação de exclusão para excluir por documento
-- V6246 ** Ace4Vander ++ 28/05/2024 10:59:27 °° VM11-VANDER
-- Alterado tratamento no campo Descricao, equivalente ao usado na Sc_Ger_M_Arquivo
-- Pois o delete estava falhando visto que no insert muda o campo descricao.
-- +Novos Comentários+
--
-- +Fim dos Comentários+

declare @NumErro  int,
        @MsgErro  varchar(max)

select    @V_Descricao = ltrim(rtrim(replace(isnull(@V_Descricao,''), '/', ''))),
        @V_TpArq     = upper(rtrim(ltrim(replace(isnull(@V_TpArq,''),'.',''))))

--REMOVE A EXTENSÃO ...CASO NA DESCRIÇÃO TENHA O NOME DO ARQUIVO COMPLETO
if right(@V_Descricao, len(@V_TpArq) + 1 ) = '.' + @V_TpArq
begin
        select @V_Descricao = substring(@V_Descricao,1, len(@V_Descricao)- len(right(@V_Descricao, (len(@V_TpArq) + 1) )))
end

if @V_TpOperacao = 'D'
begin
    /*if @V_Id_Arquivo is null
    begin
        select    @MsgErro = '*** Numero do arquivo não informado. ***'
        goto    Error
    end

    delete    Tc_Ger_Portaria_Doc
    where    Id_Arquivo = @V_Id_Arquivo
    if @@error <> 0 goto Error*/

    delete    Tc_Ger_Portaria_Doc
    where    Documento = @V_Documento
    if @@error <> 0 goto Error

    /*exec @NumErro = Sc_Ger_M_Arquivo @V_TpOperacao, @V_Id_Arquivo, @V_Id_TpArquivo, @V_Descricao, @V_TpArq, @V_Conteudo
    if @NumErro <> 0
    begin
        set @MsgErro = '*** Erro ao excluir arquivo na tabela de doctos. ***'
        goto Error
    end*/
end
else
if @V_TpOperacao = 'I'
begin
    exec SC_Ger_M_NovoLanc 110, @V_Id_Arquivo out

    exec @NumErro = Sc_Ger_M_Arquivo @V_TpOperacao, @V_Id_Arquivo, @V_Id_TpArquivo, @V_Descricao, @V_TpArq, @V_Conteudo
    if @NumErro <> 0
    begin
        select    @MsgErro = '*** Erro ao incluir arquivo. ***'
        goto    Error
    end

    insert    Tc_Ger_Portaria_Doc (Documento, Id_Arquivo)
    select    @V_Documento, @V_Id_Arquivo
    if @@error <> 0
    begin
        select    @MsgErro = '*** Erro ao incluir arquivo na tabela de doctos. ***'
        goto    Error
    end
end

return 0

Error:

if isnull(@MsgErro,'') = ''
        select @MsgErro = '*** Houve problemas ao gravar informações do arquivo no sistema. ***'

Raiserror (  @MsgErro, 11, 1 )

return 1
```

---

## `Sc_Ger_S_Portaria_Doc_Entrada`

Chamada por `GET /Documento` (`Imagem`) e `GET /PedirDocumento` (`PedirDoc`) em
`src/Controllers/Documento.js`. [Texto completo](../db/definicoes/Sc_Ger_S_Portaria_Doc_Entrada.sql).

| Parâmetro | Tipo | Observação |
|---|---|---|
| `@V_Documento` | `char(14)` | Mesmo truncamento de R-14: o documento é cortado em 14 caracteres antes da busca |

Fluxo:

1. `max(Id_Arquivo)` de `Tc_Ger_Portaria_Doc` para o documento. **Só o arquivo mais recente** é lido
   (V4972 trocou `top 1` por `max`). Os `Id_Arquivo` vêm do numerador 110 e crescem _(inferência)_.
2. Repassa esse Id (convertido para texto) a `Sc_Ger_S_Arquivo` e devolve o result set dela, sem alteração.
3. Documento sem foto: `max` dá `null`, e `Sc_Ger_S_Arquivo` recebe `null` e devolve **zero linhas** (ver
   abaixo). É o caso que pendura o legado (R-10).

**Result set** (o de `Sc_Ger_S_Arquivo`): `Descricao varchar(100)`, `Id_TpArquivo int`, `TpArq varchar(5)`,
`TpAcao varchar(5)`, `Conteudo image`. Isso responde a parte central do pedido
[db/004](../db/docs/004-tipos-de-arquivo-portaria.md): **`TpArq` vem junto com `Conteudo`**. O código
comentado da própria procedure mostra `TpArq` no retorno desde 2020. A V7266 de `Sc_Ger_S_Arquivo`
acrescentou `Id_TpArquivo` _(inferência pelo comentário "Adicionado no retorno o tipo do arquivo")_.

## `Sc_Ger_S_Arquivo`

Leitura genérica de arquivos do ERP, usada por muitas telas (não só a portaria). [Texto
completo](../db/definicoes/Sc_Ger_S_Arquivo.sql).

| Parâmetro | Tipo | Observação |
|---|---|---|
| `@V_lstIdArquivo` | `varchar(255)` | Lista de Ids separados por `\|` |

Fluxo:

1. Quebra a lista em `#TmpId`. Com `null` ou `''`, a lista vira `'|'` e insere `''` → `0` (conversão
   implícita). Sem arquivo de Id 0, o resultado fica **vazio** _(inferência: não existe `Id_Arquivo = 0`)_.
2. Junta o conteúdo de até três origens, nesta ordem de inserção em `#TmpImg`:
   1. **Arquivo externo** (`OPENROWSET(bulk <Caminho_Fisico>, single_blob)`), só se
      `dbo.Padrao_String('ARQ_DOC_GRAVAEXTERNO', 0, 'N') = 'S'` e `Caminho_Fisico` preenchido. O SQL é
      montado por concatenação com `Descricao`, `TpArq` e o caminho; erro cai num `catch` que **descarta o
      arquivo sem aviso**.
   2. **Bancos de documentos** `<banco>_Doc`, `<banco>_Doc1` … `<banco>_Doc19` que existirem (V7488), em
      ordem alfabética de nome. Metadados vêm do `Tc_Ger_Arquivo` do banco principal.
   3. **`Tc_Ger_Arquivo` do banco principal**.
3. Remove as linhas com `Conteudo` nulo. Se o mesmo arquivo existir em mais de uma origem, ele sai **mais de
   uma vez** _(inferência; a API usa a primeira)_.
4. Normaliza: `Descricao` com `trim`, vazia vira `'Arquivo'`, sem a extensão `.<TpArq>` e sem o caminho até
   a última `\`. `TpArq` com `trim` e **sem ponto, mantendo a caixa** (a portaria grava em maiúsculas:
   `WEBP`, `JPG`).
5. `TpAcao` (usado pelas telas do ERP, ignorado pela API): `V` visualizar para
   `jpg, jpeg, bmp, gif, png, ico, webp, pdf, xls, xlsx, doc, docx, rtf, txt, csv, xml, sql, ini, mp3, wav`.
   **`webp` entrou na V7486 (07/09/2026)**, então o ERP já trata WebP como imagem visualizável. Depois `I`
   imprimir para `pdf, doc, docx, rtf, txt` e `SE` (salvar/e-mail) para todos. A comparação com a lista em
   minúsculas só casa com `WEBP` porque a collation é case-insensitive _(inferência: colunas em
   `SQL_Latin1_General_CP1_CI_AS`; `#TmpImg` usa a collation do `tempdb`)_.

Pontos de atenção (ERP, fora do escopo da API; detalhe em [05-riscos-e-debitos.md](05-riscos-e-debitos.md)
R-17):

- O SQL dinâmico do arquivo externo concatena `Descricao` e `Caminho_Fisico` sem escapar `'`. Uma descrição
  com apóstrofo (`D'Ávila`) quebra a leitura, e o `catch` esconde a falha. É injeção de SQL de segunda
  ordem, e qualquer tela do ERP que grava `Descricao` pode ser a origem.
- `@Arq_TpArquivo varchar(2)` recebe um `int`: com `Id_TpArquivo >= 100` a conversão falha. Esse erro também
  cai no `catch` e o arquivo é descartado.

## `SC_Ger_M_NovoLanc`

Numerador do ERP. Chamado por `Sc_Ger_M_PortariaArquivo` com `@nTipo = 110` para gerar o `Id_Arquivo`.
[Texto completo](../db/definicoes/SC_Ger_M_NovoLanc.sql).

| Parâmetro | Tipo | Observação |
|---|---|---|
| `@nTipo` | `tinyint` | Tipo do lançamento (110 = arquivo) |
| `@nRetorno` | `int output` | Próximo número; `null` em erro |

Fluxo: abre **transação própria**, cria a linha do tipo em `Tc_Ger_Lanc` se faltar, trava a linha com um
`update` neutro (`Numero_Livre = Numero_Livre`, serializa chamadas concorrentes), lê `Numero_Livre`, confere
`Limite` e incrementa por `Incremento` (padrão 1). Erro: `rollback`, `@nRetorno = null`,
`raiserror(..., 11, 1)`, `return 1`.

Consequências para a portaria:

- O número é confirmado antes da gravação do arquivo. Se `Sc_Ger_M_Arquivo` falhar, o número é perdido
  (lacuna na sequência, sem impacto funcional).
- `Sc_Ger_M_PortariaArquivo` não confere o retorno. Com o limite estourado, segue com `@V_Id_Arquivo = null`
  e a gravação deve falhar em `Sc_Ger_M_Arquivo` (`Id_Arquivo not null`) _(inferência; corpo não visto)_. O
  `raiserror` do numerador chega ao driver antes, e a API responde 404 com a primeira mensagem
  _(inferência sobre o `mssql`)_.

## `Sc_Ger_M_Arquivo`

Grava o arquivo para `Sc_Ger_M_PortariaArquivo` (e para outras telas do ERP). **Texto não recebido**: o
resumo abaixo vem da análise do usuário em
[`referencias/02-upload-de-fotos-e-webp.md`](../../specs/002-formato-webp/referencias/02-upload-de-fotos-e-webp.md)
§4.3 (versão V7488, 09/09/2026) e precisa ser conferido com o texto (db/006).

Validações em `I` e `U` (erro → `Sc_Ger_M_PortariaArquivo` devolve `*** Erro ao incluir arquivo. ***`):

- `TpOperacao` em `D`, `I` ou `U`; `Id_Arquivo` diferente de 0 (com o `NovoLanc` falho, `null` →
  `*** Numero do Arquivo é inválido. ***`);
- `TpArq` normalizado (maiúsculas, sem ponto) com **pelo menos 2 caracteres**;
- `Descricao` não vazia, sem `:` e sem `\`;
- `Conteudo` não nulo.

Onde o conteúdo vai em `I`:

| Condição | Metadados | Conteúdo |
|---|---|---|
| `ARQ_DOC_GRAVAEXTERNO = 'S'` e `ARQ_DOC_PATH` preenchido | `Tc_Ger_Arquivo` + `Caminho_Fisico` | arquivo em disco `<path>F<Id 8 dígitos>_<ms>.<TpArq>` por OLE (`ADODB.Stream`); erro de escrita **engolido** pelo `catch` (R-19) |
| Existe `<banco>_Doc` | `Tc_Ger_Arquivo` do banco principal | `<banco>_Doc..Tc_Ger_Arquivo.Conteudo` |
| Nenhum dos dois | `Tc_Ger_Arquivo` | `Tc_Ger_Arquivo.Conteudo` |

Também: `I` recusa `Id_Arquivo` repetido; `D` apaga no principal e em `_Doc` a `_Doc19`; `U` atualiza `TpArq`
**antes e sem condição** e só depois procura o conteúdo. Por isso, converter o acervo antigo com `U` pode
deixar `TpArq = WEBP` com conteúdo JPEG (fora do escopo da spec 002, fase 4).

Consequência para a spec 002: `webp`, `jpg` e `png` passam nas validações. A API precisa mandar uma
`Descricao` sem `:` e sem `\`, o que exige validar o `Documento` (contrato `post-inserirdocumento.md`,
passo 2).
