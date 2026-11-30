# 004: Tipos de arquivo gravados na portaria (`TpArq`)

- Status: pendente
- Origem: D-06, T055, T063
- Banco: `manbrape_pro`
- Por que precisa: o legado responde toda imagem como `image/jpg`. A nova API quer derivar o tipo de
  `TpArq`. Precisamos saber quais valores existem, em que grafia, e se a procedure de leitura devolve
  `TpArq` junto com `Conteudo`.

## Script (somente leitura)

A definição de `Sc_Ger_M_PortariaArquivo` (recebida em 2026-11-27, ver
[07-procedures.md](../../project/07-procedures.md#sc_ger_m_portariaarquivo)) normaliza `TpArq` para maiúsculas
sem ponto e delega a gravação a `Sc_Ger_M_Arquivo`; o vínculo fica em `Tc_Ger_Portaria_Doc`. A tabela do
conteúdo ainda sai da definição de `Sc_Ger_M_Arquivo`. Supondo `Tc_Ger_Arquivo` (confirmar):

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
