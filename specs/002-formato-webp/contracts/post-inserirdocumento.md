# Contrato: `POST /InserirDocumento` (envio da foto do documento)

A rota, a autenticação (`authorization: <token-dos-apps>`), o corpo de entrada e a resposta de sucesso **não mudam**.
Muda o que é repassado à procedure quando o tratamento está ligado, e passa a existir um erro de imagem.

## Entrada (sem mudança)

Corpo JSON enviado pelo app antigo (`Projeto_App.Royce.Portaria`, `src/pages/camera/index.js`):

```json
{ "Documento": "<doc>", "Arquivo_64": "<JPEG em base64>", "TpOperacao": "I", "Id_Arquivo": 0,
  "Id_TpArquivo": "6", "Descricao": "<doc>.jpg", "TpArq": "jpg" }
```

## Liga e desliga

| `PORTARIA_IMG_TRATAR` | Comportamento |
|---|---|
| ausente, vazio ou diferente de `1` (**padrão**) | **Igual ao de hoje, byte a byte**: os sete parâmetros vão à procedure como chegam (`Buffer.from(Arquivo_64, "base64")`), sem validação nova |
| `1` | Fluxo abaixo |

Só a inclusão grava arquivo. A inclusão é reconhecida como no banco (`char(1)` case-insensitive): primeiro
caractere `I` ou `i` (`"I"`, `"i"`, `"Incluir"`). Qualquer outra operação (`"D"`, `" I"`, vazia) segue sem
tratamento mesmo com o tratamento ligado (research W-19).

Falha inesperada no tratamento (não de entrada): `404 {"Mensagem":"Não foi possível enviar agora. Tente de
novo em alguns minutos."}`, sem gravar, com log `resultado: "falha"` (research W-18).

## Fluxo com `PORTARIA_IMG_TRATAR=1`, na ordem

| # | Passo | Regra | Erro (`404 {"Mensagem": "..."}`, sem chamar a procedure) |
|---|---|---|---|
| 1 | Autorização | Como hoje (`padrao.ValidaRequisicao`) | Como hoje (`203`) |
| 2 | `Documento` | Só texto ou número finito (booleano, lista e objeto = ausente); espaços nas pontas removidos; não vazio; **≤ 14 caracteres** (`char(14)`, R-14); sem `:`, sem `\` (recusados por `Sc_Ger_M_Arquivo` na `Descricao`) e sem caractere de controle | `Informe o documento.` / `Documento com mais de 14 caracteres.` / `Documento com caractere inválido.` |
| 3 | `Arquivo_64` | Remove o prefixo `data:<mime>;base64,` e as quebras de linha (`\r\n` ou `\n`); decodificação **estrita** (alfabeto padrão, padding opcional; caractere inválido = erro, corrigindo R-06); vazio = erro. **Mudança consciente:** o `Buffer.from` de hoje também aceitava base64url (`-`/`_`) e espaços; os dois apps mandam base64 padrão (`readFile(..., "base64")`, `takePictureAsync`) | `Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra.` |
| 4 | Tamanho | bytes decodificados ≤ 30 MB (e o corpo já passou pelo limite da plataforma, ver research W-13) | `O arquivo passa de 30 MB. Escolha um arquivo menor.` |
| 5 | Formato real | `FormatoImagem.Detectar` ([regra §3](regra-imagem-erp.md#3-detecção-do-formato-formatoimagemdetectar)). `TpArq` e `Descricao` do corpo são **ignorados** | Desconhecido → `Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra.` |
| 6 | Formatos aceitos | `jpg, jpeg, png, webp` (extensão do formato real). HEIF → mensagem própria; GIF, BMP, TIFF, AVIF → não aceitos | HEIF → `O sistema Ace4 não aceita o formato HEIC. Tire a foto de novo ou escolha outra imagem.`; outros → `Este tipo de arquivo não é aceito aqui: .<ext>. Escolha um arquivo em: JPG, JPEG, PNG, WEBP.` |
| 7 | Tratamento | [`regra-imagem-erp.md` §4](regra-imagem-erp.md#4-fluxo-do-tratamento-na-ordem), com o padrão da configuração | `Esta imagem é grande demais. Escolha uma foto menor.` / `Não foi possível ler esta imagem…` / mensagem de **bloqueio** do ERP |
| 8 | Campos da procedure | `V_TpArq = tipo` (`jpg`/`png`/`webp`); `V_Descricao = MontaDescricao(Documento, tipo)` = `<Documento>.<tipo>` cortando o nome para caber em 100 caracteres e mantendo a extensão; `V_Conteudo = conteudo` do resultado; `V_Documento` = o documento validado; `V_TpOperacao`, `V_Id_Arquivo`, `V_Id_TpArquivo` **como chegaram** | — |
| 9 | Gravar | `Sc_Ger_M_PortariaArquivo` com os mesmos tipos de parâmetro de hoje | `raiserror` → `404 {"Mensagem": "<texto>"}` como hoje (R-08 fora do escopo) |
| 10 | Log | Uma linha: dimensões de entrada e saída, formato de entrada e de saída, resultado (tratado, original, bloqueado), qualidade, rodada, bytes de entrada e de saída e tempo em ms. **Sem** documento, GPS ou conteúdo | — |
| 11 | Resposta | Igual à de hoje: `200` com `result.recordset` (corpo vazio) | — |

Status de erro `404 { Mensagem }`: é o que o app antigo lê (`error.response.data.Mensagem`). O `422` do
Storage fica para a reescrita (spec 001, com `LEGACY_COMPAT`).

## O que a procedure recebe (exemplos)

| Envio | Resultado da regra | `V_TpArq` | `V_Descricao` | Gravado pela procedure |
|---|---|---|---|---|
| JPEG 1200×1600 de 300 KB, doc `12345678900` | tratado webp | `webp` | `12345678900.webp` | `TpArq = WEBP`, `Descricao = 12345678900` |
| JPEG de 90 KB que já é menor que o WebP | original | `jpg` | `12345678900.jpg` | `JPG`, `12345678900` (bytes idênticos aos enviados) |
| PNG enviado com `TpArq: "jpg"` | tratado webp ou original `png` | `webp` ou `png` | `<doc>.webp` ou `<doc>.png` | conforme o formato real |
| Tratamento desligado | — | `jpg` (do corpo) | `<doc>.jpg` (do corpo) | como hoje |

## Casos de teste da rota (integração, procedure falsa)

| Id | Cenário | Esperado |
|---|---|---|
| P01 | `TRATAR` ausente, corpo do app | parâmetros **idênticos** aos de hoje (golden `inserirdocumento.sucesso` sem mudança) |
| P02 | `TRATAR=0` | idem P01 |
| P03 | `TRATAR=1`, JPEG real 1200×1600 | procedure com `V_TpArq = "webp"`, `V_Descricao = "<doc>.webp"`, `V_Conteudo` começando com `RIFF….WEBP`, ≤ 350 KB, menor que o enviado; `200` |
| P04 | `TRATAR=1`, JPEG pequeno que não melhora | `V_TpArq = "jpg"`, `V_Conteudo` **byte a byte** igual ao enviado |
| P05 | `TRATAR=1`, `Documento` com 15 caracteres / vazio / só espaços / com `:` | `404` com a mensagem do passo 2; **0 chamadas** à procedure |
| P06 | `TRATAR=1`, base64 com caractere inválido / truncado / vazio | `404` ilegível; 0 chamadas |
| P07 | `TRATAR=1`, base64 com `data:image/jpeg;base64,` e com `\r\n` | aceito; mesma saída do base64 limpo |
| P08 | `TRATAR=1`, texto que não é imagem (PDF, `%PDF-`) | `404` ilegível; 0 chamadas |
| P09 | `TRATAR=1`, HEIC / GIF | `404` com a mensagem HEIC / de tipo não aceito |
| P10 | `TRATAR=1`, JPEG com cabeçalho válido e corpo corrompido | `404` ilegível |
| P11 | `TRATAR=1`, padrão com `TamMaxKB=1` e foto grande | `404` com a mensagem de bloqueio (`X` = teto da menor tentativa); 0 chamadas |
| P12 | `TRATAR=1`, JPEG com EXIF orientação 6 | gravado em pé (largura < altura na saída) e sem EXIF |
| P13 | `TRATAR=1`, JPEG com GPS no EXIF | saída sem EXIF; log sem coordenadas |
| P14 | `TRATAR=1`, `TpOperacao = "D"` | repassado sem tratamento |
| P15 | `TRATAR=1`, procedure devolve `raiserror` | `404 {"Mensagem": "<texto>"}` como hoje |
| P16 | `TRATAR=1`, imagem com mais de 100 MP (ex.: PNG 10001×10000 de uma cor) | `404` grande demais |
| P17 | `TRATAR=1`, `Documento` com acento e apóstrofo (`D'Ávila`, ≤ 14) | aceito; `V_Descricao = "D'Ávila.webp"` |
