# 006: Versão das procedures de arquivo e armazenamento em `manbrape_pro`

- Status: pendente
- Origem: spec 002 (`specs/002-formato-webp`), research B-6 e B-8, T012
- Banco: `manbrape_pro`
- Por que precisa: as definições recebidas em 2026-11-30 vieram de `Airo_DsAruja_Hml`, e a API de portaria
  usa `manbrape_pro`. A correção do WebP não depende da versão, porque a detecção pelos bytes funciona sem
  `TpArq`. Ainda assim, precisamos saber se produção tem as mesmas procedures, onde o conteúdo das fotos
  fica (tabela, banco `_Doc` ou arquivo externo) e o corpo de `Sc_Ger_M_Arquivo`, que grava o arquivo.
- Atualização 2026-11-30: o documento do usuário `specs/002-formato-webp/referencias/02-upload-de-fotos-e-webp.md`
  §4.3 já analisa `Sc_Ger_M_Arquivo` (V7488): validações, três modos de gravação e a operação `U`. O resumo
  está em [07-procedures.md](../../project/07-procedures.md#sc_ger_m_arquivo). O **texto** da procedure
  continua pedido abaixo, para guardar em `.claude/db/definicoes/` e conferir a versão de produção.

## Script (somente leitura)

Versão das procedures. `Tem_*` maior que 0 indica que o marcador de versão aparece no texto:

```sql
select db_name() as Banco, name as Nome, modify_date, charindex( 'V7486', object_definition( object_id ) ) as Tem_V7486_Webp, charindex( 'V7488', object_definition( object_id ) ) as Tem_V7488_Doc20, charindex( 'V6246', object_definition( object_id ) ) as Tem_V6246 from sys.procedures
where  name in ( 'Sc_Ger_S_Arquivo', 'Sc_Ger_S_Portaria_Doc_Entrada', 'Sc_Ger_M_PortariaArquivo', 'Sc_Ger_M_Arquivo', 'SC_Ger_M_NovoLanc' )
```

Bancos de documentos existentes:

```sql
select name from sys.databases
where  name like db_name() + '[_]Doc%'
```

Gravação externa ligada? A função escalar exige o prefixo `dbo.`:

```sql
select dbo.Padrao_String( 'ARQ_DOC_GRAVAEXTERNO', 0, 'N' ) as Grava_Externo
```

Onde está o conteúdo das fotos da portaria:

```sql
select count( * ) as Total, sum( case when A.Conteudo is null then 1 else 0 end ) as Sem_Conteudo_Na_Tabela, sum( case when isnull( A.Caminho_Fisico, '' ) <> '' then 1 else 0 end ) as Com_Caminho_Externo from Tc_Ger_Portaria_Doc D with( nolock ) inner join Tc_Ger_Arquivo A with( nolock ) on A.Id_Arquivo = D.Id_Arquivo
```

Collation, que define se a comparação de `TpArq` com a lista de visualizáveis ignora a caixa:

```sql
select serverproperty( 'Collation' ) as Collation_Servidor, databasepropertyex( 'tempdb', 'Collation' ) as Collation_Tempdb, databasepropertyex( db_name(), 'Collation' ) as Collation_Banco
```

Texto de `Sc_Ger_M_Arquivo`, que só lê a definição, no mesmo formato usado nas definições já coladas:

```sql
exec sp_helptext 'Sc_Ger_M_Arquivo'
```

## Resultado esperado / o que procurar

- `Tem_V7486_Webp > 0` em `Sc_Ger_S_Arquivo`. Se for `0`, a produção está atrás da homologação: o ERP pode
  não exibir WebP, embora a API corrigida entregue a foto do mesmo jeito.
- Bancos `manbrape_pro_Doc*` e `Grava_Externo = 'S'` indicam que `Sem_Conteudo_Na_Tabela` é normal. As
  fotos chegam pela `Sc_Ger_S_Arquivo` de qualquer forma.
- `Sc_Ger_M_Arquivo`: se valida `TpArq`, onde grava o conteúdo e se tem transação (R-11).
- Collation `..._CI_...` no servidor e no `tempdb`.

## Resultado (preenchido pelo usuário)

_pendente_
