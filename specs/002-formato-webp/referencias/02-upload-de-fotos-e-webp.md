# Portaria Royce: upload das fotos e conversão para WebP

Documento de análise e proposta, levantado em 2026-11-27. Tudo foi feito por leitura de código e das definições
de banco enviadas pelo usuário. **Nada foi executado** contra banco, API ou aparelho. Trechos marcados com
_(inferência)_ são deduções que precisam de confirmação.

Objetivo: entender como o app de portaria da Royce envia e grava a foto do documento, do aparelho até o banco, e
propor formas de gravar essa foto em **WebP, com o menor tamanho possível e sem perda de qualidade perceptível**.
Uma das versões propostas **não altera nada no banco**.

---

## 1. Visão geral do fluxo

```
[Tela Entrada] --documento não existe--> [Tela Câmera]
                                             | captura, redimensiona, JPEG -> base64
                                             v
                        POST .../InserirDocumento  (JSON, foto em base64)
                                             |
                                    [API da portaria]
                                             | Buffer.from(base64) -> V_Conteudo (image)
                                             v
                         exec Sc_Ger_M_PortariaArquivo 'I', ...
                              |-- SC_Ger_M_NovoLanc 110      -> novo Id_Arquivo
                              |-- Sc_Ger_M_Arquivo 'I', ...  -> Tc_Ger_Arquivo (+ banco _Doc ou disco)
                              '-- insert Tc_Ger_Portaria_Doc (Documento, Id_Arquivo)

Leitura: [Tela Entrada] -> GET foto do documento -> API -> Sc_Ger_S_Portaria_Doc_Entrada -> Conteudo
```

Há duas versões do app e duas APIs:

| | App antigo | App novo (provavelmente o atual) |
|---|---|---|
| Projeto | `Ace4\Projeto_App.Royce.Portaria` (RN 0.73) | `Ace4\Projeto_App.Ace4` (RN 0.78, portaria é um dos módulos) |
| API | `https://projeto-web-royce-api-portaria.vercel.app` (`Projeto_Web.Royce.Api-Portaria`, Express + `mssql`) | `https://api.app.v2.ace4.com.br` (**código não disponível localmente**) |
| Banco | `manbrape_pro` | _(inferência)_ o mesmo, escolhido por `x-sigla-emp` |

O Airo.Apontamento e o Ace4Storage **não participam** deste fluxo no código atual. Eles são páginas de upload
abertas por QR Code do ERP (ver o documento "Portaria Royce - app antigo x app Ace4.md"). O Ace4Storage entra
aqui só como referência: ele já tem um motor de conversão para WebP alinhado ao ERP.

---

## 2. Front-end

### 2.1 App novo (`Projeto_App.Ace4`)

| Etapa | Onde | Como |
|---|---|---|
| Consulta o documento | `src/pages/Entrada/index.tsx:51` | `GET Portaria/PedirDocumento?documento=<doc>` com `padrao.Headers()` |
| Mostra a foto | `src/pages/Entrada/index.tsx:73` e `:162` | `FastImage` com `uri = <base>/Portaria/FotoDocumento?documento=<doc>` e os headers de autenticação |
| Abre a câmera | `src/pages/Entrada/index.tsx:212` | `navigate("Camera", { Documento })` |
| Captura | `src/componentes/CameraLeitor/index.tsx:48` | `react-native-camera-kit`: `camera.capture({ quality: 0.2, base64: true })`. Só a `uri` é usada; o base64 gerado aqui é descartado |
| Redimensiona e codifica | `src/pages/camera/index.tsx:18` | `ImageResizer.createResizedImage(uri, 1200, 1200, "JPEG", 90, 0)` (`react-native-image-resizer` 1.4.5) |
| Base64 | `src/pages/camera/index.tsx:27` | `readFile(resizedImage.uri, "base64")` (`react-native-fs`) |
| Envia | `src/pages/camera/index.tsx:33` | `POST /Portaria/InserirDocumento/` (corpo abaixo) |
| Sucesso | `src/pages/camera/index.tsx:47-57` | Exige `status === 200` e navega para `HomePortaria` |
| Erro | `src/pages/camera/index.tsx:58` | Mostra `error?.toString()` |

Corpo enviado (igual nos dois apps):

```json
{
  "Documento": "<documento digitado>",
  "Arquivo_64": "<JPEG em base64, sem prefixo data:>",
  "TpOperacao": "I",
  "Id_Arquivo": 0,
  "Id_TpArquivo": "6",
  "Descricao": "<documento>.jpg",
  "TpArq": "jpg"
}
```

Headers do app novo (`src/padrao.js`, `Headers()`): `Authorization: Bearer <JWT HS256 assinado no app>`,
`x-user-id`, `x-sigla-emp`, `x-empresa`, `x-page`, `x-limit`. O cliente axios (`src/api.ts`) usa
`timeout: 20000` e `withCredentials: true`.

### 2.2 App antigo (`Projeto_App.Royce.Portaria`)

| Etapa | Onde | Como |
|---|---|---|
| Consulta | `src/pages/Entrada/index.js:67` | `GET /PedirDocumento?Documento=<doc>` com header `Authorization: <token-dos-apps>` |
| Mostra a foto | `src/pages/Entrada/index.js:79` | `<Image>` com `.../Documento?Documento=<doc>&Authorization=<token-dos-apps>` (o segredo vai na URL) |
| Captura e codifica | `src/pages/camera/index.js:14` | `RNCamera.takePictureAsync({ quality: 0.5, base64: true, orientation: 1, fixOrientation: true })`: JPEG em qualidade 0.5, na resolução da câmera |
| Envia | `src/pages/camera/index.js:21` | `POST /InserirDocumento/`, mesmo corpo, header `authorization: <token-dos-apps>` |
| Erro | `src/pages/camera/index.js:52` | Lê `error.response.data.Mensagem`, que quebra sem rede (`response` indefinido) |

### 2.3 Observações do front

- Os dois apps **sempre enviam JPEG** e fixam `TpArq: "jpg"` e `Descricao: "<doc>.jpg"`.
- O app novo já gera uma boa fonte para conversão: maior lado de 1200 px, JPEG em qualidade 90. O antigo envia
  JPEG em qualidade 0.5, sem limite de resolução.
- Nenhum dos dois bloqueia o duplo toque na câmera. Cada envio cria mais uma foto para o mesmo documento (seção 4.4).
- `react-native-image-resizer` 1.4.5 aceita `compressFormat` `JPEG`, `PNG` e `WEBP`, mas segundo o README da lib
  **WEBP é só no Android**. Conferir na versão instalada.

---

## 3. Back-end

### 3.1 API antiga (`Projeto_Web.Royce.Api-Portaria`, `master`)

`POST /InserirDocumento` → `src/Controllers/Documento.js`, `IncluiDoc`:

1. `padrao.ValidaRequisicao`: exige o header `authorization == "<token-dos-apps>"`; senão responde `203`.
2. `sql.connect(connStr)`. A connection string está fixa no código.
3. `Buffer.from(Arquivo_64, "base64")`. O `try/catch` em volta nunca dispara: base64 inválido vira um arquivo corrompido.
4. `pool.request()` com `V_TpOperacao`, `V_Documento`, `V_Id_Arquivo` (Int), `V_Id_TpArquivo` (Int),
   `V_Descricao`, `V_TpArq` e `V_Conteudo` (`sql.Image`), e então `.execute("Sc_Ger_M_PortariaArquivo")`.
5. Sucesso: `200` com `result.recordset` (vazio, porque a procedure não faz `select`). Erro: `404 { Mensagem }` com o
   texto do `raiserror`.

Limite do corpo: `express.json({ limit: "20mb" })` (cerca de 15 MB de imagem).

`GET /Documento` → `Imagem`: executa `Sc_Ger_S_Portaria_Doc_Entrada` e responde com o cabeçalho
**`content-type: image/jpg` fixo**, escrevendo `recordset[0].Conteudo`. O `content-type` não depende do `TpArq`.

### 3.2 API v2 (`api.app.v2.ace4.com.br`)

Código não disponível. Pelo corpo idêntico, _(inferência)_ chama a mesma `Sc_Ger_M_PortariaArquivo`. Rotas usadas
pelo app: `POST /Portaria/InserirDocumento/`, `GET /Portaria/FotoDocumento`, `GET /Portaria/PedirDocumento`,
`GET /Portaria/DadosDoc`.

---

## 4. Banco de dados (`manbrape_pro`)

### 4.1 `Sc_Ger_M_PortariaArquivo` (versão V6246, 28/05/2024)

| Parâmetro | Tipo | Valor do app | Efeito |
|---|---|---|---|
| `@V_TpOperacao` | `char(1)` | `I` | `I` inclui; `D` apaga os vínculos do documento; qualquer outro valor não faz nada e retorna 0 |
| `@V_Documento` | `char(14)` | documento | Mais de 14 caracteres: **truncado sem erro** |
| `@V_Id_Arquivo` | `int` | `0` | Sobrescrito pelo `SC_Ger_M_NovoLanc` |
| `@V_Id_TpArquivo` | `int` | `6` | Repassado |
| `@V_Descricao` | `varchar(100)` | `<doc>.jpg` | Tira `/` e espaços; remove `.` + `TpArq` do fim |
| `@V_TpArq` | `varchar(5)` | `jpg` | Maiúsculas, sem ponto: `JPG` |
| `@V_Conteudo` | `image` | bytes | Repassado |

Em `I`, a procedure faz:
1. `SC_Ger_M_NovoLanc 110, @V_Id_Arquivo out`. O retorno não é verificado.
2. `Sc_Ger_M_Arquivo 'I', ...`. Se o retorno for diferente de 0, dá `*** Erro ao incluir arquivo. ***`.
3. `insert Tc_Ger_Portaria_Doc`.

**Não há transação** envolvendo os três passos. A collation do banco é `SQL_Latin1_General_CP1_CI_AS`
(case-insensitive), então `<doc>.jpg` com `TpArq` `JPG` casa, e a extensão é removida: `Descricao = <doc>`.

### 4.2 `SC_Ger_M_NovoLanc` (V5080)

- `@nTipo tinyint`, `@nRetorno int output`. Tem **transação própria**: cria o tipo em `Tc_Ger_Lanc` se ele não
  existir, trava a linha com `update ... set Numero_Livre = Numero_Livre`, lê o número, confere o `Limite` e soma
  o `Incremento`.
- Em erro: `rollback`, `@nRetorno = null`, `raiserror` severidade 11, `return 1`.
- Consequência: como o commit é separado, uma falha mais à frente na `Sc_Ger_M_PortariaArquivo` **queima o
  número** (gera buracos na numeração; é inofensivo). Se o `NovoLanc` falhar, `@V_Id_Arquivo` fica `null`
  e o `Sc_Ger_M_Arquivo` recusa com `*** Numero do Arquivo é inválido. ***`.

### 4.3 `Sc_Ger_M_Arquivo` (V7488, 09/09/2026)

Validação, para `I` e `U`:
- `TpOperacao` em `D`, `I` ou `U`; `Id_Arquivo` diferente de 0;
- `TpArq` normalizado (maiúsculas, sem ponto) com **pelo menos 2 caracteres**;
- `Descricao` sem `:`, sem `\` e não vazia;
- `Conteudo` não nulo.

Onde o conteúdo é gravado em `I` (três modos):

| Condição | Metadados (`Id_Arquivo`, `Id_TpArquivo`, `Descricao`, `TpArq`) | Conteúdo |
|---|---|---|
| `Padrao_String('ARQ_DOC_GRAVAEXTERNO') = 'S'` e `ARQ_DOC_PATH` preenchido | `Tc_Ger_Arquivo` + `caminho_fisico` | **Arquivo em disco** `<path>F<Id 8 dígitos>_<ms>.<TpArq>`, escrito por OLE (`ADODB.Stream`). Erro de escrita é engolido pelo `catch` |
| Existe o banco `<db>_Doc` (`Manbrape_Pro_Doc`) | `Tc_Ger_Arquivo` do banco principal | `Manbrape_Pro_Doc..Tc_Ger_Arquivo.Conteudo` (por SQL dinâmico) |
| Nenhum dos dois | `Tc_Ger_Arquivo` | `Tc_Ger_Arquivo.Conteudo` |

Também:
- `I` recusa `Id_Arquivo` repetido.
- `D` apaga no principal e em todos os `_Doc` a `_Doc19`.
- `U` (V6711 e V7422) **atualiza o `TpArq` e o conteúdo** de um arquivo existente. Isso é a base da versão D (seção 6).

### 4.4 `Tc_Ger_Portaria_Doc`

| Coluna | Tipo | Nulo | Observação |
|---|---|---|---|
| `Documento` | `char(14)` | não | collation `SQL_Latin1_General_CP1_CI_AS` |
| `Id_Arquivo` | `int` | não | FK `FK_Tc_Ger_Portaria_Doc_Tc_Ger_Arquivo` → `Tc_Ger_Arquivo (Id_Arquivo)`, sem cascata |
| `Lg_Dt_Inc`, `Lg_Dt_Alt` | `Lg_Dt_*` | sim | padrão `dbo.Agora()` |
| `Lg_Us_Inc`, `Lg_Us_Alt` | `Lg_Us_*` | sim | padrão `dbo.Usuario()` |

- PK clusterizada `(Documento, Id_Arquivo)`, sem identity. **Um documento pode ter várias fotos**: nada impede
  duplicidade, e cada envio cria mais uma.
- A FK explica por que o `D` só apaga o vínculo: para apagar o arquivo, o vínculo teria de sair antes, e essa
  parte está comentada.

### 4.5 Leitura

`Sc_Ger_S_Portaria_Doc_Entrada` (não enviada) devolve `Conteudo`. A API antiga usa `recordset[0]`. Com várias
fotos, qual aparece depende da ordem dessa procedure.

### 4.6 O banco já aceita WebP

| Regra | `webp` passa? |
|---|---|
| `@V_TpArq varchar(5)` nas duas procedures | sim: `WEBP` tem 4 caracteres |
| `len(@V_TpArq) >= 2` | sim |
| Remoção da extensão da descrição | sim: `<doc>.webp` com `WEBP` vira `<doc>` (collation CI) |
| Coluna `Conteudo image` | sim: é binário, não depende do formato |
| Gravação em disco | sim: o arquivo recebe `.WEBP` |
| Gravação no `_Doc` | sim |

**Conclusão: gravar WebP não exige nenhuma mudança de estrutura nem de procedure.** Basta enviar os bytes em WebP
com `TpArq: "webp"` e `Descricao: "<doc>.webp"`. O que precisa de atenção é quem **lê** a foto (seção 7).

---

## 5. O que "WebP mínimo sem perder qualidade" significa na prática

- **WebP sem perda (lossless)** guarda os pixels exatos, mas para fotografia costuma ficar **maior** que o JPEG
  atual. Não serve para o objetivo de reduzir tamanho.
- **WebP com perda (lossy)**: o Google publica que o WebP lossy fica de **25% a 34% menor que o JPEG com o mesmo
  índice SSIM** (developers.google.com/speed/webp). Esse número é da documentação do Google, não foi medido nas
  fotos da Royce.
- Portanto, "sem perder qualidade" precisa de um critério objetivo, comparando com a foto que é gravada hoje:
  - **Proposta de critério:** o WebP gravado precisa (1) ser menor que o JPEG equivalente e (2) ter SSIM ≥ 0,98
    (ou butteraugli ≤ 1,5) em relação à imagem de origem, na mesma resolução. Se não cumprir, grava-se o JPEG.
  - O limite exato deve sair de uma **calibração**: cerca de 30 fotos reais de documentos (claras, escuras, com
    letra miúda, com reflexo), codificadas em qualidades de 70 a 90, conferindo a legibilidade do texto e a
    métrica. A qualidade escolhida vira parâmetro.
- Regras técnicas que valem para qualquer versão:
  1. **Codificar uma vez só, a partir da melhor fonte disponível.** JPEG → WebP soma duas perdas. O ideal é
     codificar WebP direto do bitmap da câmera, ou de um JPEG em qualidade alta (95 ou mais).
  2. **A resolução pesa mais que a qualidade.** Para foto de documento, um maior lado entre 1200 e 1600 px
     mantém o texto legível; acima disso, o tamanho cresce sem ganho visível.
  3. **Aplicar a orientação EXIF e descartar os metadados**, incluindo o GPS. Isso reduz bytes e evita gravar a
     localização (LGPD).
  4. **Ficar com o menor:** se o WebP não ficar menor que o JPEG, gravar o JPEG. É a mesma regra do ERP e do Ace4Storage.
  5. Esforço de compressão alto (`method`/`effort` 6). Custa CPU, reduz bytes e não muda a qualidade.

---

## 6. Versões propostas

### Versão A: conversão na API, sem mudança no banco (recomendada)

**Banco: nenhuma mudança.** O app continua igual, ou ganha só um ajuste de qualidade.

Fluxo: o app envia o JPEG como hoje. A API decodifica, aplica as regras da seção 5, gera o WebP e, se ele for
menor e aprovado, chama a mesma `Sc_Ger_M_PortariaArquivo` com `V_TpArq = 'webp'`, `V_Descricao = '<doc>.webp'`
e os bytes WebP. Se não for, grava o JPEG como hoje.

Exemplo para a API antiga (Express), com `sharp` (libvips + libwebp):

```js
// src/Servicos/ImagemPortaria.js
const sharp = require("sharp");

const DIM_MAX = 1600;
const QUALIDADE_WEBP = Number(process.env.PORTARIA_WEBP_QUALIDADE || 80); // sai da calibração (seção 5)

async function prepararFoto(jpeg) {
  if (process.env.PORTARIA_WEBP !== "1") return { bytes: jpeg, ext: "jpg" };

  const webp = await sharp(jpeg)
    .rotate()                                   // aplica a orientação EXIF
    .resize({ width: DIM_MAX, height: DIM_MAX, fit: "inside", withoutEnlargement: true })
    .webp({ quality: QUALIDADE_WEBP, effort: 6, smartSubsample: true })
    .toBuffer();                                // sem metadados (padrão do sharp)

  return webp.length < jpeg.length ? { bytes: webp, ext: "webp" } : { bytes: jpeg, ext: "jpg" };
}

module.exports = { prepararFoto };
```

```js
// IncluiDoc: troca só o que vai para a procedure
const foto = await prepararFoto(Buffer.from(Arquivo_64, "base64"));
// ...
  .input("V_Descricao", sql.VarChar, `${Documento}.${foto.ext}`)
  .input("V_TpArq",     sql.VarChar, foto.ext)
  .input("V_Conteudo",  sql.Image,   foto.bytes)
```

Ajustes complementares:
- **Leitura** (`GET /Documento` e `/Portaria/FotoDocumento`): definir o `content-type` pelos primeiros bytes
  (`RIFF....WEBP` → `image/webp`, `FF D8 FF` → `image/jpeg`). Isso continua sem mudança no banco.
- **App novo (opcional):** subir a qualidade do `ImageResizer` de 90 para 95 e o maior lado de 1200 para 1600,
  para a API receber uma fonte melhor.
- **App antigo (opcional):** `quality: 0.5` → `0.9`. Sem isso, a conversão reduz o tamanho, mas a qualidade
  continua limitada à do JPEG 0.5 de origem.
- **Liga e desliga:** a variável `PORTARIA_WEBP` permite voltar ao JPEG sem novo deploy de código.
- Na v2, a mesma lógica vai em `POST /Portaria/InserirDocumento`. Se a v2 for .NET, dá para reaproveitar o
  SkiaSharp e o `Servicos/TratamentoImagem.cs` do Ace4Storage (versão C).

| Prós | Contras |
|---|---|
| Zero mudança no banco e quase nenhuma no app | CPU na API (sharp com `effort: 6` leva dezenas a centenas de ms por foto) |
| Funciona igual no Android e no iOS | O app ainda trafega o JPEG (maior) pela rede |
| Codificador controlado (libwebp atual, `effort` 6) e testável no servidor | A fonte é um JPEG, com duas perdas; mitigado subindo a qualidade no app |
| Rollback por variável de ambiente | `sharp` exige Node ≥ 18.17; conferir a versão na Vercel |

### Versão B: conversão no app

**Banco: nenhuma mudança. API: só o `content-type` na leitura.**

O app gera o WebP direto do bitmap da câmera, com uma única perda, e envia `TpArq: "webp"`:

```ts
// src/pages/camera/index.tsx (app novo)
const usaWebp = Platform.OS === "android";          // WEBP no image-resizer 1.4.5 é só Android
const formato = usaWebp ? "WEBP" : "JPEG";
const ext = usaWebp ? "webp" : "jpg";
const img = await ImageResizer.createResizedImage(uri, 1600, 1600, formato, 80, 0);
const base64 = await readFile(img.uri, "base64");
// corpo: Descricao: `${Documento}.${ext}`, TpArq: ext
```

| Prós | Contras |
|---|---|
| Menos bytes na rede e uma única perda de qualidade | **iOS não gera WebP** com esta lib: precisa de outra (conferir `expo-image-manipulator` ou similar) ou continua em JPEG |
| Nenhum custo de CPU na API | O codificador do Android (`Bitmap.compress`) varia com a versão do sistema e não tem `effort` configurável. Resultado menos otimizado e menos previsível |
| | A regra "fica com o menor" e a checagem de qualidade teriam de rodar no aparelho |
| | Cada mudança de parâmetro exige publicar o app na loja |

Variante híbrida: Android envia WebP, iOS envia JPEG, e a API aplica a versão A em quem chegar em JPEG.

### Versão C: mesma regra do ERP / Ace4Storage

**Banco: nenhuma mudança com os parâmetros fixos; no máximo uma procedure nova de leitura.**

Aplica na API a regra que o Ace4Storage já implementa e que segue o `ImgAdequarAoPadrao` do ERP
(`Ace4.Arquivos.Web\Servicos\TratamentoImagem.cs`):
1. aplica a orientação EXIF;
2. limita o maior lado a `DimMax`;
3. testa a qualidade de `QualidadeMax` até `QualidadeMin`, de 5 em 5, e fica com a primeira que couber em `TamMaxKB`;
4. reduz 15% por rodada até o piso `DimMinReducao`;
5. com `ConverteWebp=S`, tenta WebP e fica com o menor;
6. se a original já cumpre o padrão e é menor, grava a original.

- Parâmetros fixos na API (padrão do Storage: qualidade 70–80, 350 KB, maior lado 2000, piso 600): **zero banco**.
- Parâmetros do padrão de imagem do ERP para o tipo de arquivo 6: exige uma procedure de leitura nova. Não muda
  nenhuma tabela nem as procedures existentes.
- Se a v2 for .NET Framework ou .NET, dá para copiar `TratamentoImagem`, `PadraoImagem` e `FormatoImagem` do
  Storage, junto com o SkiaSharp. Em Node, é preciso portar a lógica para o `sharp`.

| Prós | Contras |
|---|---|
| Mesmo resultado que o ERP e o Storage geram para outros arquivos | O critério é **tamanho** (`TamMaxKB`), não qualidade: com o limite apertado, a qualidade cai até o mínimo de 70. Para documento com texto, calibrar o `TamMaxKB` |
| Motor já testado e documentado (`docs/spec.md` do Storage) | Mais código que a versão A |

### Versão D: converter as fotos já gravadas

**Banco: nenhuma mudança de estrutura.** Usa a operação `U` que já existe em `Sc_Ger_M_Arquivo`.

Um job (script fora da API) lê as fotos de portaria em JPEG, converte com as regras da versão A e, se o WebP for
menor e aprovado, chama `Sc_Ger_M_Arquivo 'U', @Id_Arquivo, 6, <Descricao>, 'webp', <bytes>`.

Cuidados encontrados na leitura de `Sc_Ger_M_Arquivo`:
- **`U` atualiza o `TpArq` antes e sem condição.** O conteúdo só é atualizado se for encontrado no lugar
  esperado. Quando existe o banco `_Doc` mas a foto antiga está no banco principal (gravada antes de o `_Doc`
  existir), o laço não acha a linha e **o `TpArq` vira `WEBP` com o conteúdo ainda em JPEG**. Antes de cada `U`,
  conferir onde está o conteúdo.
- **`U` não trata gravação em disco** (`ARQ_DOC_GRAVAEXTERNO = 'S'`): atualizaria a coluna e deixaria o
  `caminho_fisico` apontando para o `.JPG`. Nesse modo, a versão D não serve sem ajuste.
- Recodificar JPEG → WebP soma perda: aplicar o critério de qualidade da seção 5, não só o de tamanho.
- É escrita em produção (`exec` de procedure de manutenção): pela regra do projeto, precisa de autorização
  explícita e roda pelo usuário, com backup e em lote pequeno.

### Versão E: enviar pela página do Ace4Storage

**Banco: precisa de mudança.** Não é recomendada para a portaria.

Para isso, o ERP ou a API gerariam uma linha em `Tc_Tmp_Arquivo_QrCode` para o documento, e
`Sc_Ger_M_Arquivo_Processa` precisaria de uma rotina que crie o vínculo em `Tc_Ger_Portaria_Doc`. O app abriria
`storage.ace4.com.br/arquivo?...` em vez de enviar base64. O ganho seria a prévia, o giro, o recorte e o uso
único. O custo é mudança no banco e no ERP, e uma troca de experiência no meio do atendimento na portaria.

### Comparação

| | A: API | B: app | C: regra ERP | D: acervo | E: Storage |
|---|---|---|---|---|---|
| Mudança no banco | **nenhuma** | **nenhuma** | nenhuma (ou 1 proc de leitura) | nenhuma de estrutura (usa `U`) | tabela de QR + rotina |
| Mudança na API | conversão + `content-type` | só `content-type` | conversão + `content-type` | nenhuma (job à parte) | geração do link |
| Mudança no app | opcional (qualidade) | sim | opcional | nenhuma | sim (abrir página) |
| iOS | sim | não (lib atual) | sim | n/a | sim |
| Controle de qualidade | servidor, testável | aparelho | servidor (por tamanho) | servidor | servidor |
| Rollback | variável de ambiente | nova versão na loja | variável de ambiente | restaurar backup | alto |
| Esforço | baixo | médio | médio | médio | alto |

### Recomendação

1. **Versão A** com o critério de qualidade calibrado e `PORTARIA_WEBP` desligado por padrão. Ligar primeiro em
   homologação. Na mesma entrega: `content-type` pelos bytes na leitura e qualidade maior no app.
2. Se a empresa quiser o mesmo padrão do ERP para todos os arquivos, evoluir para a **C**.
3. A **D** só depois que A ou C estiverem estáveis e a leitura em WebP validada em todos os consumidores
   (seção 7), conferindo antes o modo de gravação (disco, `_Doc` ou principal).

---

## 7. Quem lê a foto: confirmar antes de ligar o WebP

| Consumidor | Lê WebP? | Ação |
|---|---|---|
| API antiga `GET /Documento` | serve os bytes, mas com `image/jpg` | detectar o formato pelos bytes |
| API v2 `GET /Portaria/FotoDocumento` | desconhecido | conferir o `content-type` no código da v2 |
| App novo (`@d11/react-native-fast-image`) | _(inferência)_ sim: a lib decodifica WebP | testar no Android e no iOS |
| App antigo (`<Image>` do RN 0.73) | Android sim; iOS _(inferência)_ sim no iOS 14+ | testar |
| ERP desktop (tela de portaria / `TArquivo`) | _(inferência)_ sim: a comparação do Ace4Storage com o `FuncaoImgSkia.pas` mostra que o ERP já gera e lê WebP | abrir uma foto WebP na tela de portaria do ERP |
| Relatórios ou exportações que leem `Tc_Ger_Arquivo` com `Id_TpArquivo = 6` | desconhecido | levantar com o time do ERP |

---

## 8. Plano de validação (QA)

Oráculo: depois do envio, a linha em `Tc_Ger_Arquivo` tem `TpArq = 'WEBP'` e `Descricao = <doc>`; o conteúdo
começa com `RIFF....WEBP`; o tamanho é menor que o do JPEG da mesma foto; a métrica de qualidade fica acima do
limite calibrado; e a foto aparece na Entrada do app e no ERP **depois de recarregar**.

| Técnica | Casos |
|---|---|
| Partição | Foto clara, escura, com reflexo, com letra miúda (RG, CNH); retrato e paisagem |
| Valor-limite | Imagem pequena (o WebP pode ficar maior → grava o JPEG); imagem enorme (perto do limite de 20 MB do corpo); documento com 14 e com 15 caracteres (truncamento) |
| Tabela de decisão | `PORTARIA_WEBP` ligado ou desligado × WebP menor ou maior × qualidade aprovada ou não |
| Transição de estado | Duplo toque no botão; envio sem rede; timeout de 20 s; reenviar o mesmo documento |
| Entradas hostis | Base64 inválido ou truncado; base64 com prefixo `data:`; corpo vazio; EXIF com rotação; arquivo que não é imagem |
| Compatibilidade | Android e iOS (app novo e antigo); ERP desktop; navegador |
| Regressão | Com `PORTARIA_WEBP=0`, a gravação fica byte a byte igual à de hoje |

Na API antiga, os testes rodam com executor de procedure falso (regra do projeto: nenhum teste contra banco real,
`DB_DRIVER=fake`). A verificação no banco real é pedida ao usuário em `.claude/db/docs/`.

Consulta de medição, de leitura, para o usuário rodar antes e depois. Use a segunda só se o banco `_Doc` existir:

```sql
select  TpArq, count( * ) as Quantidade, avg( datalength( Conteudo ) ) / 1024 as Media_KB from Tc_Ger_Arquivo
where   Id_TpArquivo = 6
group   by TpArq

select  a.TpArq, count( * ) as Quantidade, avg( datalength( d.Conteudo ) ) / 1024 as Media_KB from Tc_Ger_Arquivo a
join    Manbrape_Pro_Doc..Tc_Ger_Arquivo d on d.Id_Arquivo = a.Id_Arquivo
where   a.Id_TpArquivo = 6
group   by a.TpArq
```

---

## 9. Riscos existentes no fluxo (independem do WebP)

| Risco | Onde | Efeito |
|---|---|---|
| Sem transação entre `NovoLanc`, `Sc_Ger_M_Arquivo` e o vínculo | `Sc_Ger_M_PortariaArquivo` | Arquivo órfão se o vínculo falhar |
| Foto duplicada por documento | PK `(Documento, Id_Arquivo)` + app sem trava de duplo toque | Várias fotos por documento; qual aparece depende da leitura |
| `char(14)` trunca | `@V_Documento`, `Tc_Ger_Portaria_Doc.Documento` | Documentos diferentes podem compartilhar foto |
| `D` não apaga o arquivo | `Sc_Ger_M_PortariaArquivo` | Arquivo órfão em `Tc_Ger_Arquivo` |
| Erro na gravação em disco engolido | `Sc_Ger_M_Arquivo`, `begin catch` do OLE | Linha gravada sem o arquivo físico |
| Base64 inválido aceito | `IncluiDoc` | Arquivo corrompido gravado sem erro |
| `content-type` fixo | `GET /Documento` | Fica errado assim que entrar WebP |
| Autenticação fraca | `<token-dos-apps>` fixo; JWT com segredo dentro do app | Acesso às fotos de documentos (LGPD) |

---

## 10. Pendências

- Código da API v2: confirmar a procedure chamada, o `content-type` de `FotoDocumento` e a stack, para decidir
  entre `sharp` e SkiaSharp.
- Definição de `Sc_Ger_S_Portaria_Doc_Entrada`: ordem das fotos e se devolve o `TpArq`.
- Valores de `ARQ_DOC_GRAVAEXTERNO` e `ARQ_DOC_PATH` e existência do `Manbrape_Pro_Doc` em produção (decidem os
  cuidados da versão D).
- Plataforma dos aparelhos da portaria (Android, iOS ou ambos) e versão de Node na Vercel.
- Calibração da qualidade com cerca de 30 fotos reais.
- Confirmar que o ERP mostra WebP na tela de portaria.
