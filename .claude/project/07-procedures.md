# Procedures: definições conhecidas

Definições de procedures do ERP que a API chama, recebidas do usuário e analisadas por leitura. Nenhuma foi
executada pelo agente (trava de banco do `CLAUDE.md` do projeto). Para as que ainda faltam, ver o pedido
[db/001](../db/docs/001-assinaturas-das-procedures.md).

| Procedure | Banco | Definição | Fonte |
|---|---|---|---|
| `Sc_Ger_M_PortariaArquivo` | `manbrape_pro` | abaixo | colada pelo usuário em 2026-11-27 (última versão no cabeçalho: V6246, 28/05/2024) |

Dependências citadas que **ainda não temos**: `Sc_Ger_M_Arquivo`, `SC_Ger_M_NovoLanc`; e as de leitura
`Sc_Ger_S_Portaria_Doc_Entrada`, `Sc_Ger_S_Portaria_Doc`, `Sc_Ger_S_Portaria_Doc_Saida`, `Sc_Ger_I_Portaria`.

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
| `Tc_Ger_Portaria_Doc` | vínculo documento → arquivo | `Documento`, `Id_Arquivo` |
| `Tc_Ger_Arquivo` _(inferência)_ | conteúdo, via `Sc_Ger_M_Arquivo` | não visto |

### Pontos de atenção (detalhe em [05-riscos-e-debitos.md](05-riscos-e-debitos.md), R-11 a R-14)

- **Sem transação** entre `NovoLanc`, `Sc_Ger_M_Arquivo` e o `insert` do vínculo (R-11). A API também
  não abre transação.
- **Sem proteção contra duplicidade**: cada `I` cria um arquivo e um vínculo novos para o mesmo documento
  (R-12). A câmera do app não bloqueia duplo toque. A leitura (`GET /Documento`) usa `recordset[0]`, então a
  foto exibida depende da ordem da `Sc_Ger_S_Portaria_Doc_Entrada`.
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
