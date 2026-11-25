# 004: Tipos de arquivo gravados na portaria (`TpArq`)

- Status: pendente
- Origem: D-06, T055, T063
- Banco: `manbrape_pro`
- Por que precisa: o legado responde toda imagem como `image/jpg`. A nova API quer derivar o tipo de
  `TpArq`. Precisamos saber quais valores existem, em que grafia, e se a procedure de leitura devolve
  `TpArq` junto com `Conteudo`.

## Script (somente leitura)

A tabela gravada por `Sc_Ger_M_PortariaArquivo` sai da definição (pedido 001). Supondo `Tc_Ger_Arquivo`
(confirmar):

```sql
select TpArq, count( * ) as Quantidade from Tc_Ger_Arquivo
group  by TpArq
order  by Quantidade desc
```

## Resultado esperado / o que procurar

- Lista de valores (`JPG`, `.jpg`, `jpeg`, `PNG`, `PDF`...), inclusive nulos.
- Se existem PDFs ou outros não-imagem servidos por `GET /Documento`.

## Resultado (preenchido pelo usuário)

_pendente_
