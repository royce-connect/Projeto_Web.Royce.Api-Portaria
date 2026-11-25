# 002: Amostras anonimizadas de retorno

- Status: pendente
- Origem: T048, T059, T070, T078 (testes de contrato)
- Bancos: os quatro
- Por que precisa: fixtures realistas para os golden e para o gateway falso (formatos de data, decimais,
  nulos, quantidade típica de linhas). **Sem dados pessoais**: substituir nomes, documentos, placas e
  crachás por valores fictícios antes de enviar.

## Como coletar (sem gravar nada)

Preferir rodar as procedures **de consulta** (`_S_`) com um parâmetro conhecido de teste. Procedures de
manutenção/inclusão (`Sc_Ger_I_Portaria`, `Sc_Ger_M_PortariaArquivo`, `SE_ROY_App_M_EmbarqueAponta`,
`Sc_Mob_M_TesteCodigoBarra`) **não devem ser executadas** para este pedido: basta o formato de retorno do
pedido 001 e, se houver, um exemplo de resposta copiado do app/log.

```sql
exec Sc_Ger_S_Portaria_Doc '<documento de teste>'

exec Sc_Ger_S_Portaria_Doc_Saida '<cracha de teste>'

exec SE_ROY_App_S_Sep1 <codigo de teste>

exec SE_ROY_App_S_Sep2 <pedido de teste>
```

`Sc_Ger_S_Portaria_Doc_Entrada` devolve a imagem: enviar só as colunas não binárias e o tamanho de
`Conteudo` (`datalength( Conteudo )`), não o conteúdo.

## Resultado esperado / o que procurar

- 1 a 3 linhas por procedure, anonimizadas, em JSON ou grade copiada.
- Exemplo de mensagem de erro de negócio de cada procedure de manutenção (do log/app), se existir.

## Resultado (preenchido pelo usuário)

_pendente_
