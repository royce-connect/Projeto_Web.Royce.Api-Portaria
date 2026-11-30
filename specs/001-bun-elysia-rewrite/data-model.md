# Data Model: Reescrita da Royce Portaria API

Fonte: código legado (`src/Controllers/*.js`) e `.claude/project/02-endpoints.md`. Tamanhos máximos e
tipos de coluna de retorno dependem de `.claude/db/docs/001` (marcados **⛔ db/001**); até lá, o limite
aplicado é o de segurança indicado e o valor segue como texto para a procedure, que é quem valida o negócio.

Convenções de tipo:
- `Texto` → parâmetro `VarChar`; ausente/`null` → `null`. Limite de segurança: 4.000 caracteres.
- `Inteiro` → parâmetro `Int`; aceita número inteiro JSON ou texto `^-?\d+$`; faixa int32
  (−2147483648…2147483647); ausente/`null`/`""` → `null` (D-04).
- `Binário` → parâmetro `Image`.
- Campos extras no corpo são ignorados. Nenhum campo é obrigatório salvo indicação (FR-006).

## Entidades de entrada

### EventoPortaria (body de `POST /Portaria` → `Sc_Ger_I_Portaria`, banco `manbrape`)

| Campo | Tipo | Obrigatório | Regra | Parâmetro |
|---|---|---|---|---|
| `Id_Portaria` | Inteiro | não | int32 | `V_Id_Portaria` |
| `Id_Horario` | Texto | **sim** (o legado quebrava sem ele, D-03) | normalizado por `normalizaHorario` (abaixo); sem conversão de fuso | `V_Id_Horario` |
| `Veiculo` | Texto | não | | `V_Veiculo` |
| `Placa` | Texto | não | sem normalização (a procedure decide) | `V_Placa` |
| `Condutor` | Texto | não | | `V_Condutor` |
| `Flg_Tipo` | Texto | não | valores válidos ⛔ db/001 | `V_Flg_Tipo` |
| `Empresa` | Texto | não | | `V_Empresa` |
| `Documento` | Texto | não | | `V_Documento` |
| `Flg_Origem` | Texto | não | valores válidos ⛔ db/001 | `V_Flg_Origem` |
| `Cracha` | Texto | não | | `V_Cracha` |

**`normalizaHorario(h: string): string`** (FR-012, cópia exata do legado):
`prefixo = h.substring(0, h.indexOf(":"))`; se `prefixo.length < 13` então `h.replace("T", "T0")`
(só a primeira ocorrência), senão `h`. Consequências mantidas de propósito: sem `:` → `prefixo = ""` →
troca o primeiro `T` se existir; `Id_Horario` vazio (`""`) → recusado como ausente.

### ConsultaDocumento (query de `GET /PedirDocumento`, `GET /DadosDoc`, `GET /Documento`)

| Campo | Tipo | Obrigatório | Regra | Parâmetro |
|---|---|---|---|---|
| `Documento` | Texto | não (legado mandava `null`) | repetido na query → D-11 | `V_Documento` |
| `Authorization` | Texto | só em `GET /Documento` | comparado com `API_CLIENT_TOKENS` antes do banco (D-08) | n/a |

### ArquivoDocumento (body de `POST /InserirDocumento` → `Sc_Ger_M_PortariaArquivo`)

| Campo | Tipo | Obrigatório | Regra | Parâmetro |
|---|---|---|---|---|
| `TpOperacao` | Texto | não | valores ⛔ db/001 | `V_TpOperacao` |
| `Documento` | Texto | não | | `V_Documento` |
| `Id_Arquivo` | Inteiro | não | | `V_Id_Arquivo` |
| `Id_TpArquivo` | Inteiro | não | | `V_Id_TpArquivo` |
| `Descricao` | Texto | não | | `V_Descricao` |
| `TpArq` | Texto | não | também define o content-type na leitura (D-06). Com `PORTARIA_IMG_TRATAR=1`, ignorado: vale o formato gravado pela regra de imagem do ERP (spec 002, `contracts/post-inserirdocumento.md`), que também define `Descricao` | `V_TpArq` |
| `Arquivo_64` | Texto base64 | não | `""`/ausente → `null`; prefixo `data:<mime>;base64,` removido; quebras de linha removidas; decodificação estrita (alfabeto padrão, padding opcional); inválido → D-05; tamanho do corpo ≤ `BODY_LIMIT_BYTES` | `V_Conteudo` (Binário) |

### ConsultaSaida (query de `GET /Saida` → `Sc_Ger_S_Portaria_Doc_Saida`)

| Campo | Tipo | Obrigatório | Parâmetro |
|---|---|---|---|
| `Cracha` | Texto | não | `V_Cracha` |

### NotaEmbarque (body de `POST /nf/nota` e `POST /ds/nf/nota`)

| Campo | Tipo | Obrigatório | Royce: `SE_ROY_App_M_EmbarqueAponta` | DS: `Sc_Mob_M_TesteCodigoBarra` |
|---|---|---|---|---|
| `Num_Nota` | Texto | não | `V_Chave` | `V_CodigoBarra` |

Empresa é definida pela rota, nunca pelo corpo: `royce` → banco `royce`; `ds` → banco `ds`.

### ConsultaPedidos / ConsultaItens (query de `GET /separacao/pedidos[/item]`)

| Campo | Tipo | Obrigatório | Parâmetro | Procedure |
|---|---|---|---|---|
| `Codigo` | Inteiro | não | `V_Id_Codigo` | `SE_ROY_App_S_Sep1` |
| `Pedido` | Inteiro | não | `V_Id_Pedido` | `SE_ROY_App_S_Sep2` |

## Entidades de saída

### Recordset
- `Row = Record<string, SqlValue>`; `SqlValue = string | number | boolean | null | Date | Uint8Array | bigint`.
- A resposta é o **primeiro** result set (`Row[]`), serializado por `toLegacyJson` (research T-07).
- Colunas conhecidas pelo código legado: `Conteudo` (Binário) em `Sc_Ger_S_Portaria_Doc_Entrada`.
  Demais colunas e tipos ⛔ db/001 e db/002.

### ImagemDocumento (`GET /Documento`)
- Bytes de `rows[0].Conteudo`; content-type por `tipoDoConteudo(rows[0].Conteudo, rows[0].TpArq)`, a
  mesma regra do legado corrigido (spec 002, decisão W-01):
  1. formato pelos bytes com a detecção do Ace4Storage/ERP (mínimo de 12 bytes; JPEG, PNG, WebP, GIF, TIFF,
     HEIF, AVIF, BMP com cabeçalho válido);
  2. senão `TpArq` normalizado (trim, sem `.`, minúsculas): `jpg|jpeg → image/jpeg`, `png → image/png`,
     `gif → image/gif`, `bmp → image/bmp`, `webp → image/webp`, `pdf → application/pdf`;
  3. senão `image/jpeg`;

  mais `X-Content-Type-Options: nosniff`. Regra e tabela de casos C01–C26:
  `specs/002-formato-webp/contracts/get-documento.md`. `TpArq` vem no result
  set, sem ponto e com a caixa gravada (`WEBP`, `JPG`), confirmado em 2026-11-30 (db/004).
- `rows` vazio ou `Conteudo` nulo ou com 0 bytes → `NotFound` (D-07).

## Entidades internas

### ProcedureDescriptor
| Campo | Tipo | Regra |
|---|---|---|
| `database` | `"manbrape" \| "royce" \| "royceCtg" \| "ds"` | alias lógico; o host/banco real vem da config |
| `name` | literal string | nome exato da procedure |
| `params` | `Record<string, SqlParamType>` | `SqlParamType = "varchar" \| "int" \| "image"` |
| `Row` | tipo TS da linha (genérico) | refinado após db/001 |

Catálogo (9 descritores): `Sc_Ger_I_Portaria`, `Sc_Ger_S_Portaria_Doc_Entrada`, `Sc_Ger_S_Portaria_Doc`,
`Sc_Ger_S_Portaria_Doc_Saida`, `Sc_Ger_M_PortariaArquivo` (manbrape); `SE_ROY_App_M_EmbarqueAponta`
(royce); `Sc_Mob_M_TesteCodigoBarra` (ds); `SE_ROY_App_S_Sep1`, `SE_ROY_App_S_Sep2` (royceCtg).

### AppError (união discriminada)
| `kind` | Campos | Origem |
|---|---|---|
| `Unauthorized` | `message` (por rota; golden F-01) | credencial ausente/inválida |
| `Validation` | `field`, `message` | schema/regra de entrada |
| `NotFound` | `message` | imagem sem linha/conteúdo |
| `ProcedureFailed` | `message` (texto do `raiserror`) | erro de negócio vindo da procedure |
| `DatabaseUnavailable` | `database` (alias) | conexão, login, timeout, cancelamento |
| `PayloadTooLarge` | `limitBytes` | corpo > limite |
| `MalformedBody` | — | JSON inválido |
| `RouteNotFound` | `path` | rota inexistente |
| `Unexpected` | `cause` (só no log) | bug |

### AppConfig
Ver research T-08. Invariantes: `APP_ENV=production ⇒ DB_DRIVER=mssql`; `DB_DRIVER=mssql ⇒
APP_DB_ALLOW_REAL=1`; `DB_DRIVER=fake ⇒ DB_FAKE_FIXTURES` aponta para arquivo existente;
`API_CLIENT_TOKENS` não vazio; `PORT` 1…65535.

## Estados e transições

- **Pool por banco:** `idle → connecting → ready`; `connecting → failed` (erro registrado, próxima
  requisição tenta de novo: single-flight, sem tempestade de reconexão); `ready → failed` quando o driver
  emite erro de conexão; `* → closed` no desligamento (SIGTERM/SIGINT).
- **Requisição:** `received → authorized → validated → executing → responded` com exatamente uma
  resposta por requisição; qualquer estado pode ir para `responded(error)`; `executing` respeita
  `DB_REQUEST_TIMEOUT_MS` e o cancelamento pelo cliente.
