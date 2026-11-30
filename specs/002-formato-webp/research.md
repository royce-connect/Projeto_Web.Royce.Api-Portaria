# Research: Foto do documento da portaria em WebP, com a regra de imagem do ERP

**Data**: 2026-11-30 · **Spec**: [spec.md](spec.md) · **Referências**: [referencias/](referencias/README.md)

## Fatos levantados

### Código legado (`src/Controllers/Documento.js`)

| # | Fato | Onde |
|---|---|---|
| L-1 | `GET /Documento` responde `content-type: image/jpg` fixo | `Imagem` |
| L-2 | `writeHead` antes de ler `recordset[0]`: com zero linhas, a requisição fica pendurada (R-10) | `Imagem` |
| L-3 | `POST /InserirDocumento` repassa os sete campos sem validar; `Buffer.from(..., "base64")` aceita lixo (R-06) | `IncluiDoc` |
| L-4 | Limite de corpo `express.json({ limit: "20mb" })` | `src/index.js` |
| L-5 | Sem variáveis de ambiente, sem `engines`, sem dependência de imagem | `package.json` |
| L-6 | O harness de caracterização roda o legado com `mssql` falso e grava golden por cenário | `app/tests/characterization/`, `app/tests/contract/` |

### Banco (definições de 2026-11-30, `.claude/project/07-procedures.md`; `referencias/02` §4)

| # | Fato |
|---|---|
| B-1 | `TpArq varchar(5) not null`: `WEBP` cabe |
| B-2 | `Sc_Ger_M_PortariaArquivo` grava `TpArq` em maiúsculas e sem ponto, e tira `.<TpArq>` da `Descricao`. Não tem lista de extensões |
| B-3 | `Sc_Ger_M_Arquivo` (V7488, analisada em `referencias/02` §4.3): `TpArq` com ≥ 2 caracteres; `Descricao` não vazia e sem `:` ou `\`; `Conteudo` não nulo. Grava na tabela, num banco `_Doc` ou em disco (`ARQ_DOC_GRAVAEXTERNO`, arquivo `.<TpArq>`), sem depender do formato |
| B-4 | A leitura devolve só a foto mais recente (`max(Id_Arquivo)`) com `TpArq`. O ERP exibe `webp` desde a V7486 |
| B-5 | Definições vindas de `Airo_DsAruja_Hml`; a versão em `manbrape_pro` está no pedido db/006 |

### Regra do ERP e Ace4Storage (lidos em `Ace4.Arquivos.Web`, `main` em `9de9cfb`)

| # | Fato | Fonte |
|---|---|---|
| S-1 | A regra é o `ImgAdequarAoPadrao` (`FuncaoImgSkia.pas`, Skia4Delphi). O Storage a portou para SkiaSharp e documentou a comparação com o código real do ERP | `TratamentoImagem.cs`; `docs/fluxo_inclusao_ERP_x_Web.md` §1.6 |
| S-2 | As tentativas rodam **mesmo quando a original serve**; a original só fica se for ≤ ao primeiro resultado que coube. (O Storage antigo gravava a original direto; foi corrigido para igualar o ERP) | `TratamentoImagem.cs:255-256`; `docs/Upload pelo celular página web × ERP.md` §2.1 |
| S-3 | Detecção pelos bytes com mínimo de 12 bytes, BMP com cabeçalho validado e `ftyp` de vídeo recusado | `FormatoImagem.cs` |
| S-4 | Dimensões com `Math.Round` do .NET (meio para o par) | `TratamentoImagem.cs:277-290` |
| S-5 | Interpretação do padrão: inválido → padrão; qualidade 70–95; mínimo ≤ máximo | `PadraoImagem.cs` |
| S-6 | Mensagens: ilegível, grande demais, HEIC, bloqueio (texto do `Lib_ArquivoVisual` do ERP) | `NormalizadorImagem.cs`, `TratamentoImagem.MensagemBloqueio` |
| S-7 | Ordem de validação no upload: limite de 30 MB → formato pelos bytes → "nome de imagem com conteúdo que não é imagem" → lista aceita → decodificar → adequar → bloqueio → `MontaDescricao` → gravar | `UploadController.LeArquivoValidado`, `Salvar` |
| S-8 | Divergências ERP × Storage: D1 (sequência de qualidade fora do passo), D2 (BMP), D3 (GIF), D4 (pular rodada) | `docs/Upload pelo celular…` §2.3–2.5; contrato §6 |

## Decisões

### W-01: Leitura rotula pelo formato real, com a mesma detecção do envio

- `tipoDoConteudo(bytes, tpArq)`: `detectarFormato` (port de `FormatoImagem.Detectar`), depois `TpArq`, depois
  `image/jpeg`. Mais `X-Content-Type-Options: nosniff`, como o `ImagemPrevia` do Storage.
- **Por quê:** `TpArq` é declarado pelo cliente (o app manda `jpg` fixo); a mesma detecção nos dois lados
  garante que o que foi gravado como WebP saia como WebP. A versão anterior desta decisão usava assinaturas
  curtas (3 bytes para JPEG) e foi **trocada** pela do Storage para haver uma regra só.
- **Rejeitado:** biblioteca `file-type` (dependência ESM-only para o legado CommonJS; regra diferente da do
  ERP).

### W-02: `image/jpeg` como padrão (antes `image/jpg`)

`image/jpg` não é tipo registrado. É a mesma decisão de D-06 da spec 001.

### W-03: Corrigir R-10 junto

Ler a linha antes de responder é pré-requisito para escolher o rótulo. `404 {"Mensagem":"Documento não
encontrado"}`, como D-07 da spec 001.

### W-04: Conversão no envio, na API, atrás de `PORTARIA_IMG_TRATAR` (desligado por padrão)

- Versão A + C de `referencias/02`, decisão de `referencias/03`: zero mudança de banco, quase nenhuma no app,
  rollback por variável.
- Desligado, o caminho de código é o de hoje (golden `inserirdocumento.*` sem mudança).

### W-05: A regra e a ordem são as do ERP, na forma do port do Storage

- Normativa em `contracts/regra-imagem-erp.md`. As divergências D2 e D3 não se aplicam (a portaria só aceita
  JPEG, PNG e WebP). D4 não muda decisões. Em **D1**, segue o Storage (tenta sempre o mínimo): com o padrão
  80/70 os dois são iguais, e o próprio documento de comparação recomenda corrigir o ERP. _Confirmar._

### W-06: Motor `sharp` com o planejador puro separado do codificador

- **Estrutura:**
  - `src/imagem/formato.js`: `detectarFormato`, `extensao` (puro).
  - `src/imagem/padrao.js`: `interpretarPadrao(env)` (puro).
  - `src/imagem/regra.js`: `adequarAoPadrao(imagem, padrao, codificar)`, puro, com o **codificador
    injetado** (`codificar({ largura, altura, formato, qualidade }) -> Promise<Buffer>`). Implementa as
    rodadas, a escolha e o bloqueio. É o que a tabela R01–R16 testa com o codificador falso.
  - `src/imagem/motorSharp.js`: fronteira de I/O com `sharp`: `decodificarEmPe(bytes)` → pixels brutos em pé
    + dimensões + orientação; `codificar(...)` a partir dos pixels brutos.
  - `src/imagem/tratarFoto.js`: orquestra os passos 2 a 8 do contrato de `POST /InserirDocumento`.
- **Por quê:** a regra testada sem codificador real prova as decisões. Com o `sharp` real, as fixtures provam
  a fiação. Mesmo padrão do Storage (motor × controller) e da constituição (fakes só na fronteira).
- **Mapeamento SkiaSharp → sharp** (bytes diferentes, decisões iguais):

  | Storage | Port |
  |---|---|
  | `SKCodec` + orientação | `sharp(bytes, { limitInputPixels: 100_000_000 }).rotate()` (aplica EXIF); `metadata().orientation` para `emPe`; `.raw().toBuffer({ resolveWithObject: true })` uma vez |
  | Redesenho com `SKFilterMode.Linear` + mipmap | `sharp(raw, { raw }).resize(l, a, { fit: "fill", kernel: "linear" })` a partir dos pixels brutos da original, em toda rodada |
  | Fundo branco para JPEG | `.flatten({ background: "#ffffff" })` |
  | `Encode(Webp, q)` | `.webp({ quality: q })` com esforço padrão (4); **não** `effort: 6`, para o tempo ficar próximo do Storage |
  | `Encode(Jpeg, q)` | `.jpeg({ quality: q })` (libjpeg-turbo, 4:2:0, como o Skia) |
  | `Encode(Png, 100)` | `.png()` |
  | Sem metadados | padrão do `sharp` (não chamar `withMetadata`) |

- **Conferido em 2026-11-30 (`evidence.md`, sonda):** o `sharp` 0.35.5 aplica a orientação EXIF também no
  PNG, então não é preciso ler a orientação à parte. O binário pré-compilado usa **mozjpeg** como biblioteca
  de JPEG (com as opções padrão do `sharp`, sem o modo `mozjpeg`), e não libjpeg-turbo como dizia a tabela.
- **Rejeitados:** chamar o Storage por HTTP (`referencias/03` §7.3: serviço público sem autenticação);
  `jimp` (puro JS, lento e sem WebP com perda de qualidade comparável); WebAssembly `squoosh` (descontinuado).

### W-07: Formatos aceitos no envio: JPEG, PNG, WebP

O app só manda JPEG. HEIC, AVIF e TIFF exigiriam decodificador extra (Magick no Storage) e não aparecem na
portaria. GIF e BMP não são foto de câmera.

### W-08: Padrão por variáveis de ambiente (fase 1)

Mesmos nomes e padrões do `SIS_IMG*`. A fase 2 (ler do banco por procedure nova) fica fora.

### W-09: Campos repassados

`TpArq` e `Descricao` do formato gravado. `TpOperacao`, `Id_Arquivo` e `Id_TpArquivo` como chegaram, para
mudar o mínimo do contrato; o app manda `I`, `0` e `6`. A procedure trata o resto (B-2).

### W-10: Erros no formato do legado

`404 {"Mensagem": "..."}`, que o app antigo já exibe. Mensagens exatas do Storage e do ERP.

### W-11: Validação do documento

Só texto ou número finito; trim; não vazio; ≤ 14 caracteres (corrige R-14 no envio tratado); sem `:` e `\`
(B-3, porque viram a `Descricao`) e sem caractere de controle (revisão QA, achado 7). As mensagens "Informe
o documento." e "Documento com mais de 14 caracteres." vêm de `referencias/03` §5. **"Documento com
caractere inválido." é proposta.**

### W-12: Base64 estrito

Prefixo `data:` e quebras de linha removidos; alfabeto padrão; padding opcional; inválido → mensagem de
ilegível. É a mesma regra de `decodeBase64Estrito` da spec 001 (T056), para uma regra só.

### W-13: Limites da plataforma (Vercel)

- Segundo `referencias/01`, a API está em `projeto-web-royce-api-portaria.vercel.app`. A documentação da
  Vercel limita o corpo da requisição de uma função a **4,5 MB**: o `limit: "20mb"` do Express não vale lá.
  Um JPEG de 1200×1600 qualidade 90 (app novo) tem centenas de KB. O app antigo manda a resolução da câmera
  em qualidade 0,5, o que fica tipicamente abaixo de 4,5 MB em base64, mas **não foi medido**. _Conferir no
  painel da Vercel:_ plano, limite de corpo, memória e duração máxima da função.
- O tratamento custa CPU: no caso comum (foto do app, rodada 0), uma ou duas codificações; no pior caso, até
  cerca de 8 rodadas com até 4 codificações cada. Medir (SC-006).
- **Memória (revisão QA, medido localmente em 2026-11-30):** a original fica decodificada em pixels brutos
  durante todas as rodadas, como o `SKBitmap` do Storage. Isso é inerente à regra.
  - Foto 4000×3000 com ruído: cerca de 1,06 s e pico de cerca de 223 MB de RSS.
  - JPEG de uma cor 9999×9999 (586 KB, abaixo do limite de corpo): RSS de 71 para **423 MB** e cerca de 3 s.

  Com várias requisições simultâneas na mesma instância, há risco de falta de memória (o token é estático,
  qualquer um pode enviar). Antes de ligar: memória da função **≥ 1 GB**. Avaliar também um limite de pixels
  menor que os 100 MP do ERP só para a portaria (foto de câmera do app tem até cerca de 12 MP), o que
  exigiria decisão do usuário por divergir do ERP.
- **`sharp` indisponível (revisão QA, achado 1, corrigido):** o motor é carregado só quando o tratamento
  roda. Sem o binário, a API sobe normalmente; desligada, funciona como antes; ligada, recusa o envio com a
  mensagem de falha técnica (teste `imagem-sem-sharp.check.cjs`).

### W-14: Sem idempotência nesta entrega

Memória por instância não é compartilhada entre funções da Vercel. Uma idempotência real exigiria
armazenamento (Redis/KV) ou mudança de banco. Fica registrada como pendência, junto com R-12.

### W-15: Log

Uma linha por envio tratado (`console.log` em JSON, como o resto do legado usa o console): dimensões de
entrada e saída, formatos, decisão, qualidade, rodada, bytes e ms. Sem documento, GPS nem conteúdo.

### W-16: Dependência `sharp`

- Adicionar à raiz (`package.json` do legado) com **versão exata** fixada na implementação (estável há pelo
  menos 2 semanas) e declarar `engines.node` compatível com ela e com a Vercel. _Conferir a versão de Node da
  função na Vercel._
- O `sharp` traz binários pré-compilados para Linux x64 (Vercel) e Windows x64 (desenvolvimento). O Bun
  também roda o `sharp`, o que vale para a reescrita.

### W-18: Falha inesperada no tratamento recusa o envio

Exceção que não é de entrada (bug, erro nativo do `sharp`) → `404 {"Mensagem":"Não foi possível enviar agora.
Tente de novo em alguns minutos."}` (texto de falha técnica do Ace4Storage) e log `resultado: "falha"`.
Gravar sem tratamento esconderia o defeito e gravaria dado sem validação. O rollback é desligar
`PORTARIA_IMG_TRATAR`.

### W-19: Inclusão reconhecida como no banco

`@V_TpOperacao char(1)` com collation case-insensitive: o banco inclui quando o primeiro caractere é `I` ou
`i` (`"Incluir"` é truncado para `I`). A API trata a foto pelo mesmo critério. Assim, uma variação do app não
grava sem tratamento.

### W-17: Testes

| Camada | O que | Onde |
|---|---|---|
| Unitário puro | `detectarFormato` (C01–C23), `tipoDoConteudo`, `interpretarPadrao` (R11, R12, R15, R16), `adequarAoPadrao` com codificador falso (R01–R14), `decodificaBase64Estrito`, `montaDescricao`, validação do documento | `app/tests/characterization/*.check.cjs` (`node --test`, CommonJS, sem banco) |
| Motor real | `motorSharp` + `tratarFoto` com fixtures pequenas (JPEG em pé e com orientação 6, com GPS, PNG com alfa, WebP, corrompido, 100 MP + 1 em PNG de uma cor) | idem, com fixtures geradas por script em `app/tests/fixtures/imagens/` |
| Rota (envio) | P01–P17 com asserções semânticas no Express real e `mssql` falso (o conteúdo tratado tem centenas de KB; golden por cenário não seria legível) | `app/tests/characterization/imagem-rota.check.cjs` |
| Rota (leitura) | C24–C26 e os cenários `documento.*`, com golden | `app/tests/contract/scenarios.json` |
| Sem `sharp` | API sobe e o envio tratado recusa com falha técnica | `imagem-sem-sharp.check.cjs` (processo filho com preload que só faz o `require("sharp")` falhar) |
| Paridade | Decisões do port × Storage nas mesmas fixtures | manual na fase 0 (o Storage é .NET 4.8/IIS); registro em `evidence.md` |

## Pendências de banco e ambiente (executadas pelo usuário)

| Pedido | O que confirma | Bloqueia? |
|---|---|---|
| `.claude/db/docs/004` | `TpArq` e assinaturas reais das fotos da portaria | Não |
| `.claude/db/docs/006` | Versão das procedures em `manbrape_pro`, `_Doc`, gravação externa, texto de `Sc_Ger_M_Arquivo` | Não para a fase 1 |
| `.claude/db/docs/007` | Medição antes e depois (quantidade, tipo e tamanho médio das fotos `Id_TpArquivo = 6`) | Não; serve para validar o SC-002 e o SC-003 |
| Painel da Vercel | Plano, Node, limite de corpo, memória, duração | **Sim, para ligar em produção** |
