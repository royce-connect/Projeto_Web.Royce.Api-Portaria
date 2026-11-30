# 007: Medição das fotos da portaria antes e depois da conversão WebP

- Status: pendente
- Origem: spec 002 (`specs/002-formato-webp`), SC-002, SC-003, quickstart §0 e §4
- Banco: `manbrape_pro` (homologação primeiro)
- Por que precisa: comprovar que, com `PORTARIA_IMG_TRATAR=1`, as fotos novas ficam em WebP (ou na original
  quando não há ganho), com até 350 KB e menores que antes, e que o desligamento não afeta as já gravadas.

## Script (somente leitura)

Rodar **antes** de ligar e **depois** do teste do quickstart. Fotos da portaria com conteúdo na tabela
principal:

```sql
select A.TpArq, count( * ) as Quantidade, avg( datalength( A.Conteudo ) ) / 1024 as Media_KB, max( datalength( A.Conteudo ) ) / 1024 as Maior_KB from Tc_Ger_Portaria_Doc D with( nolock ) inner join Tc_Ger_Arquivo A with( nolock ) on A.Id_Arquivo = D.Id_Arquivo
where  A.Conteudo is not null
group  by A.TpArq
```

Se existir o banco de documentos (ver db/006), a mesma medição com o conteúdo de lá. Troque
`Manbrape_Pro_Doc` pelo nome que o db/006 mostrar:

```sql
select A.TpArq, count( * ) as Quantidade, avg( datalength( C.Conteudo ) ) / 1024 as Media_KB, max( datalength( C.Conteudo ) ) / 1024 as Maior_KB from Tc_Ger_Portaria_Doc D with( nolock ) inner join Tc_Ger_Arquivo A with( nolock ) on A.Id_Arquivo = D.Id_Arquivo inner join Manbrape_Pro_Doc..Tc_Ger_Arquivo C with( nolock ) on C.Id_Arquivo = A.Id_Arquivo
group  by A.TpArq
```

As fotos gravadas no teste (ajuste a data do teste):

```sql
select top 50 D.Documento, A.Id_Arquivo, A.TpArq, A.Descricao, datalength( A.Conteudo ) as Bytes, substring( A.Conteudo, 1, 4 ) as Bytes_1_a_4, substring( A.Conteudo, 9, 4 ) as Bytes_9_a_12, D.Lg_Dt_Inc from Tc_Ger_Portaria_Doc D with( nolock ) inner join Tc_Ger_Arquivo A with( nolock ) on A.Id_Arquivo = D.Id_Arquivo
where  D.Lg_Dt_Inc >= '2026-12-01'
order  by A.Id_Arquivo desc
```

## Resultado esperado / o que procurar

- Depois de ligar: linhas novas com `TpArq = WEBP`, `Bytes_1_a_4 = 0x52494646` e `Bytes_9_a_12 = 0x57454250`,
  `Bytes ≤ 358400`, e `Descricao` igual ao documento (sem extensão).
- `TpArq = JPG` em linha nova só quando a original era menor (bytes idênticos aos enviados).
- `Maior_KB` das fotos novas ≤ 350.

## Resultado (preenchido pelo usuário)

_pendente_
