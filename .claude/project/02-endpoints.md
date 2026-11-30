# Endpoints

Base: `http://<host>:3333` (porta fixa em `src/index.js`). Rotas em `src/routes.js`. Nomes de rota são
**case-sensitive na prática do cliente** (Express não diferencia por padrão, mas mantenha a grafia).

## Convenções comuns

- **Autenticação:** header `Authorization: RoyceApp` (valor fixo, comparado em `src/padrao.js`). Exceções:
  `/Documento` (query `Authorization=RoyceApp`) e `/UptimeRobot` (aberto).
- **Recusa de autenticação:** HTTP **203** com `{ "success": false, "message": "Requisição não permitida!" }`.
  Atenção: 203 é status de sucesso (2xx); o cliente precisa olhar `success`.
- **Sucesso:** HTTP 200 com o **array `recordset`** da procedure (o primeiro result set), sem envelope.
- **Erro:** HTTP **404** para qualquer falha (erro SQL, parâmetro ausente, bug), com
  `{ "Mensagem": <texto do erro SQL | string | objeto de erro serializado> }`. Erro de JS (ex.: `TypeError`)
  serializa como `{ "Mensagem": {} }`.
- Parâmetros não informados chegam como `undefined` e vão para a procedure como `null`.
- Tipos: `VarChar` salvo indicação; `Int` é convertido pelo `mssql` (texto não numérico gera erro → 404).

---

## Portaria (`src/Controllers/Portaria.js`)

### `POST /Portaria`: registra evento de portaria

Body JSON:

| Campo | Tipo SQL | Parâmetro |
|---|---|---|
| `Id_Portaria` | Int | `V_Id_Portaria` |
| `Id_Horario` | VarChar | `V_Id_Horario` (normalizado, ver abaixo) |
| `Veiculo` | VarChar | `V_Veiculo` |
| `Placa` | VarChar | `V_Placa` |
| `Condutor` | VarChar | `V_Condutor` |
| `Flg_Tipo` | VarChar | `V_Flg_Tipo` |
| `Empresa` | VarChar | `V_Empresa` |
| `Documento` | VarChar | `V_Documento` |
| `Flg_Origem` | VarChar | `V_Flg_Origem` |
| `Cracha` | VarChar | `V_Cracha` |

Procedure: `Sc_Ger_I_Portaria` (banco `manbrape_pro`).

**Regra de normalização de `Id_Horario`** (única regra de negócio no código Node): pega o trecho antes do
primeiro `:`; se tiver menos de 13 caracteres, troca o primeiro `T` por `T0`. Corrige hora sem zero à
esquerda vinda do app:

| Entrada | Enviado à procedure |
|---|---|
| `2024-01-24T9:05:00` | `2024-01-24T09:05:00` |
| `2024-01-24T09:05:00` | inalterado |
| `Id_Horario` ausente | `TypeError` → 404 `{ "Mensagem": {} }` |
| sem `:` (`2024-01-24`) | `substring(0,-1)` = `""` (<13) → `T` não existe, fica inalterado |

---

## Documentos da portaria (`src/Controllers/Documento.js`)

### `GET /PedirDocumento?Documento=<doc>`
Procedure `Sc_Ger_S_Portaria_Doc_Entrada` (`V_Documento`). Retorna o recordset (inclui o binário
`Conteudo`, serializado em JSON como objeto Buffer). Colunas, pela definição recebida em 2026-11-30:
`Descricao`, `Id_TpArquivo`, `TpArq`, `TpAcao`, `Conteudo`, só da foto mais recente do documento
([07-procedures.md](07-procedures.md#sc_ger_s_portaria_doc_entrada)).

### `GET /DadosDoc?Documento=<doc>`
Procedure `Sc_Ger_S_Portaria_Doc` (`V_Documento`). Dados cadastrais do documento.

### `GET /Documento?Documento=<doc>&Authorization=RoyceApp`
Procedure `Sc_Ger_S_Portaria_Doc_Entrada`. Responde o **binário** da coluna `Conteudo` da primeira linha
com `content-type: image/jpg` (o tipo é sempre esse, independente de `TpArq`; WebP e PNG saem rotulados
como JPEG).
- Sem linhas → `writeHead(200)` já enviado + `TypeError` → **requisição sem resposta** (R-10, golden
  `documento.zero-linhas`).
- Correção especificada em [`specs/002-formato-webp`](../../specs/002-formato-webp/contracts/get-documento.md):
  rótulo pelo formato real (mesma detecção do Ace4Storage/ERP), depois `TpArq`, depois `image/jpeg`, com
  `X-Content-Type-Options: nosniff`; sem foto → 404 `{"Mensagem":"Documento não encontrado"}`.
- Autorização errada → tenta responder 203, mas tem bug de resposta dupla (ver riscos, R-05).

### `POST /InserirDocumento`: inclui/altera arquivo do documento

| Campo | Tipo SQL | Parâmetro |
|---|---|---|
| `TpOperacao` | VarChar | `V_TpOperacao` char(1): só `I` (incluir) e `D` (excluir); outro valor não faz nada e responde 200 |
| `Documento` | VarChar | `V_Documento` char(14): acima de 14 caracteres é truncado sem erro |
| `Id_Arquivo` | Int | `V_Id_Arquivo`: ignorado em `I` (a procedure gera o Id) e não usado em `D` |
| `Id_TpArquivo` | Int | `V_Id_TpArquivo` |
| `Descricao` | VarChar | `V_Descricao` |
| `TpArq` | VarChar | `V_TpArq` (extensão/tipo do arquivo) |
| `Arquivo_64` | Image | `V_Conteudo` (base64 decodificado; vazio/ausente → `null`) |

Os dois apps mandam sempre JPEG, com `TpArq: "jpg"`, `Descricao: "<doc>.jpg"`, `Id_TpArquivo: "6"` e
`Id_Arquivo: 0` (`specs/002-formato-webp/referencias/01` e `02`). O app **antigo** usa esta API; o app novo
usa a API v2 (`api.app.v2.ace4.com.br`, código fora deste repositório).

Mudança especificada em [`specs/002-formato-webp`](../../specs/002-formato-webp/contracts/post-inserirdocumento.md):
com `PORTARIA_IMG_TRATAR=1`, a foto passa pela regra de imagem do ERP (`ImgAdequarAoPadrao`) antes de gravar
e vira WebP quando compensa; `TpArq` e `Descricao` passam a ser os do formato gravado; documento, base64 e
formato são validados, e as recusas respondem `404 {"Mensagem"}` com as mensagens do ERP. Desligado (padrão),
nada muda.

Procedure `Sc_Ger_M_PortariaArquivo` (comportamento em [07-procedures.md](07-procedures.md#sc_ger_m_portariaarquivo)).
Limite do corpo: 20 MB (≈15 MB de arquivo). Sucesso responde 200 com corpo vazio (a procedure não faz
`select`); erro da procedure (`raiserror`) responde 404 `{ "Mensagem": "<texto>" }`.

### `GET /Saida?Cracha=<cracha>`
Procedure `Sc_Ger_S_Portaria_Doc_Saida` (`V_Cracha`). Dados para registrar a saída pelo crachá.

---

## NF Controle

### `POST /nf/nota` (`NfControle.js`, banco `royce`)
Body `{ "Num_Nota": "<chave ou número lido>" }` → `SE_ROY_App_M_EmbarqueAponta` (`V_Chave`).
Loga `entrou Royce`, `entrou body Royce` etc. no console a cada chamada.

### `POST /ds/nf/nota` (`NfControleDS.js`, banco `Airo_DsAruja_Pro`)
Body `{ "Num_Nota": "<código de barras>" }` → `Sc_Mob_M_TesteCodigoBarra` (`V_CodigoBarra`).

---

## Separação (`src/Controllers/Separacao/Pedidos.js`, banco `royce_ctg`)

### `GET /separacao/pedidos?Codigo=<int>`
`SE_ROY_App_S_Sep1` (`V_Id_Codigo` Int). Lista de pedidos para separação.

### `GET /separacao/pedidos/item?Pedido=<int>`
`SE_ROY_App_S_Sep2` (`V_Id_Pedido` Int). Itens do pedido.

---

## Monitoramento

### `GET /UptimeRobot`
Sem autenticação e sem banco. `200 { "msg": "ok" }`. **Não verifica conexão com os bancos**: o serviço
pode estar "ok" com todos os bancos fora.

## Exemplo de chamada

```bash
curl -s -X POST http://localhost:3333/nf/nota \
  -H "Authorization: RoyceApp" -H "Content-Type: application/json" \
  -d '{"Num_Nota":"35240100000000000000550010000000011000000010"}'
```

Cuidado: todas as rotas apontam para **bancos de produção**. `POST` grava de verdade.
