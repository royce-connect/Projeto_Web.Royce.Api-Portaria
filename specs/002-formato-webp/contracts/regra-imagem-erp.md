# Contrato: regra de imagem do ERP (`ImgAdequarAoPadrao`) na API da portaria

Regra **normativa** do tratamento da foto antes de gravar. É a mesma do ERP (`FuncaoImgSkia.pas`,
`ImgAdequarAoPadrao`), na forma em que o Ace4Storage a portou (`Ace4.Arquivos.Web`, `main` em `9de9cfb`:
`Servicos/FormatoImagem.cs`, `PadraoImagem.cs`, `NormalizadorImagem.cs`, `TratamentoImagem.cs`). A comparação
entre o código do ERP e o Storage está em `Ace4.Arquivos.Web/docs/fluxo_inclusao_ERP_x_Web.md` §1.6 e em
`Upload pelo celular página web × ERP.md`.

**A ordem dos passos faz parte da regra.** Trocar a ordem muda o resultado: por exemplo, comparar com a
original antes de tentar o WebP faria uma foto já no padrão nunca virar WebP, que é a divergência que o
Storage teve e corrigiu.

## 1. Padrão de imagem (`PadraoImagem`)

Valores do cadastro `SIS_IMG*` do ERP. Na fase 1 vêm de variáveis de ambiente da API.

| Parâmetro | Variável | Padrão | Interpretação (igual a `PadraoImagem.Interpretar`) |
|---|---|---|---|
| `ConverteWebp` | `PORTARIA_IMG_ConverteWebp` | `S` | vazio/ausente → padrão; `S` (sem diferença de caixa) → sim; qualquer outro valor → não |
| `QualidadeMax` | `PORTARIA_IMG_QualidadeMax` | 80 | não inteiro ou < 1 → padrão; depois limitado a 70–95 |
| `QualidadeMin` | `PORTARIA_IMG_QualidadeMin` | 70 | não inteiro ou < 1 → padrão; depois limitado a 70–95; por fim `min(QualidadeMin, QualidadeMax)` |
| `TamMaxKB` | `PORTARIA_IMG_TamMaxKB` | 350 | não inteiro ou < 1 → padrão. Limite em bytes = `TamMaxKB × 1024` |
| `DimMinReducao` | `PORTARIA_IMG_DimMinReducao` | 600 | não inteiro ou < 0 → padrão. 0 = sem piso |
| `DimMax` | `PORTARIA_IMG_DimMax` | 2000 | não inteiro ou < 1 → padrão |

Valor inválido **nunca** gera erro: usa o padrão. Inteiro segue `int.TryParse` (aceita sinal e espaços nas
pontas, recusa decimal e notação científica).

## 2. Constantes

| Constante | Valor | Origem |
|---|---|---|
| Fator de redução por rodada | 0,85 | `TratamentoImagem.FatorReducao` |
| Passo de qualidade | 5 | `PassoQualidade` |
| Rodadas sem piso (`DimMinReducao = 0`) | 0 a 4 | `RodadasSemPiso` |
| Rodadas máximas (segurança) | 0 a 30 | `RodadasMaximas` |
| Qualidade do PNG | 100 (uma tentativa só) | `QualidadeSemPerda` |
| Limite de pixels | 100.000.000 (`largura × altura > limite` → recusa) | `NormalizadorImagem.LimitePixels` |
| Limite de bytes por arquivo | 30 MB no Storage; na portaria, o menor entre isso e o corpo aceito pela API | `UploadController.LimiteBytes` |

## 3. Detecção do formato (`FormatoImagem.Detectar`)

Pelos bytes. **Nome, `TpArq` e `Descricao` enviados pelo app não valem.** Avaliada nesta ordem, e a primeira
que casar decide:

| # | Condição | Formato |
|---|---|---|
| 0 | conteúdo nulo ou com **menos de 12 bytes** | Desconhecido |
| 1 | `FF D8 FF` | JPEG |
| 2 | `89 50 4E 47 0D 0A 1A 0A` | PNG |
| 3 | `RIFF` nos bytes 0–3 e `WEBP` nos bytes 8–11 | WebP |
| 4 | `GIF87a` ou `GIF89a` | GIF |
| 5 | `49 49 2A 00` ou `4D 4D 00 2A` | TIFF |
| 6 | `ftyp` nos bytes 4–7: marca principal (8–11) em `avif, avis` → AVIF; em `heic, heix, hevc, hevx, heim, heis` → HEIF; senão, marcas compatíveis a partir do byte 16 até `min(tamanho da caixa, 64, tamanho do conteúdo)`: alguma AVIF → AVIF; alguma HEIF ou `mif1`/`msf1` (ou principal `mif1`/`msf1`) → HEIF; nenhuma → Desconhecido (vídeo MP4/MOV) | AVIF / HEIF / Desconhecido |
| 7 | `42 4D` (`BM`), **≥ 18 bytes** e inteiro little-endian nos bytes 14–17 em `12, 16, 40, 52, 56, 64, 108, 124` | BMP |
| 8 | nenhum | Desconhecido |

Extensão do formato real (`FormatoImagem.Extensao`): JPEG → `jpg`, PNG → `png`, WebP → `webp`. "Reconhecido
pelo Ace4" = JPEG, PNG ou WebP.

## 4. Fluxo do tratamento, na ordem

Entrada: os bytes recebidos e o padrão. Na portaria não há giro nem recorte (`Ajustes.SemAjuste`).

1. **Metadados antes de tudo** (`LeitorExif.Ler`): só a **orientação** (1 a 8) é usada na portaria. Data e
   GPS são lidos pelo motor e **descartados**: não são gravados (a procedure não tem esses campos) nem
   logados.
2. **Decodifica uma única vez, já em pé**: aplica a orientação EXIF. No JPEG e no WebP o decodificador
   aplica; no PNG, quem aplica é o código, com a orientação do passo 1. `largura × altura > 100.000.000` →
   recusa com "Esta imagem é grande demais. Escolha uma foto menor.". JPEG, PNG ou WebP que não decodifica →
   "Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra.".
   `EmPeNoArquivo` = nenhum giro foi aplicado (orientação ausente ou 1).
3. **Maior lado** = `max(largura, altura)` da imagem já em pé.
4. **A original serve?** Verdadeiro só se **todas**: formato reconhecido pelo Ace4 (JPEG, PNG, WebP) **e**
   `EmPeNoArquivo` **e** sem ajuste **e** `maior lado ≤ DimMax` **e** `bytes recebidos ≤ TamMaxKB × 1024`.
   **Mesmo servindo, as tentativas rodam.**
5. **Formato de destino:** `ConverteWebp` → WebP. Senão, o de origem quando é JPEG/PNG/WebP; GIF e BMP →
   PNG; HEIF, AVIF e TIFF → JPEG, ou PNG se houver algum pixel não opaco.
6. **Formato alternativo:** o de origem, quando é JPEG, PNG ou WebP; nenhum se for igual ao destino. (Com a
   foto do app, JPEG e `ConverteWebp = S`: destino WebP, alternativo JPEG.)
7. **Dimensão inicial:** `escala = min(1, DimMax / maior lado)`;
   `larguraInicial = max(1, Arred(largura × escala))`, `alturaInicial = max(1, Arred(altura × escala))`.
   Nunca amplia.
8. **Rodadas** `n = 0, 1, 2, … 30`, sempre redesenhando **a partir da original em pé** (nunca da rodada
   anterior):
   1. `fator = 0,85ⁿ`; `largura = Arred(larguraInicial × fator)`, `altura = Arred(alturaInicial × fator)`.
   2. A partir de `n = 1`, **para** se: `DimMinReducao > 0` e `max(largura, altura) < DimMinReducao`; ou
      `DimMinReducao = 0` e `n > 4`; ou `largura < 1` ou `altura < 1`. A rodada 0 sempre roda.
   3. Redimensiona (amostragem linear com mipmap). Se o destino é JPEG, compõe sobre **fundo branco**.
   4. Codifica no destino com `QualidadeMin`. Se passar do limite, registra o tamanho como "menor tentativa"
      e **pula para a próxima rodada** (otimização do Storage; a decisão é a mesma do ERP).
   5. Qualidades na ordem `QualidadeMax, QualidadeMax − 5, …` enquanto `> QualidadeMin`, e por último
      `QualidadeMin` (PNG: só 100). Para cada uma:
      1. codifica no destino e atualiza a "menor tentativa";
      2. passou do limite → próxima qualidade;
      3. **coube: a primeira que couber vence.** Se há formato alternativo, codifica também nele, **com a
         mesma qualidade**, e fica com ele só se for **estritamente menor**;
      4. se a original serve e `bytes recebidos ≤ bytes do escolhido` → **grava a original**, sem
         recompressão (resultado "original");
      5. senão → **grava o escolhido** (resultado "tratado", com largura, altura, qualidade e rodada).
9. **Nenhuma tentativa coube:** se a original serve → grava a original. Senão → **bloqueia** com:
   `Não é possível incluir: A imagem ficou com {X} KB e o limite é {TamMaxKB} KB. Entre em contato com o suporte para revisar o padrão de imagens.`
   com `X = teto(menor tentativa / 1024)`.

`Arred` é o `Math.Round` do .NET: **meio para o par** (`1500,5 → 1500`; `518,5 → 518`; `603,5 → 604`). Em
JavaScript, `Math.round` arredonda meio para cima e **não serve**.

## 5. Resultado

| Campo | Tratado | Original | Bloqueado |
|---|---|---|---|
| `conteudo` | bytes codificados, sem metadados (sem EXIF/GPS) | bytes recebidos, como vieram | — |
| `tipo` | `jpg`, `png` ou `webp` (formato escolhido) | extensão do formato real (`jpeg` → `jpg`) | — |
| `largura`, `altura` | da rodada | da original em pé | — |
| `mensagem` | — | — | texto do passo 9 |

## 6. Divergências conhecidas ERP × Storage e a escolha da portaria

| # | Situação | ERP (`FuncaoImgSkia.pas`) | Storage | Portaria | Afeta a portaria? |
|---|---|---|---|---|---|
| D1 | Qualidades com `QualidadeMax − QualidadeMin` fora do passo (83/70) | 83, 78, 73 (nunca tenta 70) | 83, 78, 73, 70 | **Storage** | Não com o padrão 80/70 (os dois dão 80, 75, 70). Só se a configuração mudar |
| D2 | BMP com `ConverteWebp = N` | continua BMP | vira PNG | n/a | Não: a portaria só aceita JPEG, PNG e WebP |
| D3 | GIF com `ConverteWebp = S` | compara WebP × PNG | só WebP | n/a | Não: GIF não é aceito |
| D4 | Rodada em que nem a `QualidadeMin` cabe | tenta todas as qualidades | pula a rodada | **Storage** | Não muda a decisão, só o tempo |

D1 é a única dessas que pode mudar um resultado na portaria, e só com configuração fora do padrão. Decisão a
confirmar com o usuário (spec, Assumptions).

**D5, motor × Storage (revisão QA de 2026-11-30, não executada no Storage):** um JPEG com o fim cortado ou sem
o marcador EOI é recusado pelo `sharp` (`failOn: "warning"`, padrão) com a mensagem de ilegível. O
`SKBitmap.Decode(SKCodec)` do Storage provavelmente aceita `IncompleteInput` e trataria uma foto com a parte
final cinza. A portaria **mantém a recusa**: gravar a foto de um documento com parte faltando é pior que
pedir outra. _Confirmar com o usuário._ Se a decisão for igualar ao Storage, troque para `failOn: "none"` e
inverta o teste P10.

## 7. Tabela de decisão (oráculo dos testes da regra)

Testes com **codificador falso** injetado (`tamanho = largura × altura × k[formato] × qualidade/100`, com
`k = { jpeg: 0,1; webp: 0,07; png: 0,5 }` e PNG sem fator de qualidade), para provar as **decisões** sem
depender do codificador real. Padrão = `S, 70/80, 350 KB, 600, 2000`, salvo indicação. Os resultados abaixo
foram conferidos num protótipo descartável em 2026-11-30.

| Id | Entrada | Padrão | Esperado |
|---|---|---|---|
| R01 | JPEG 1200×1600, 300 KB, em pé | padrão | tratado **webp**, 1200×1600, q80, rodada 0 (WebP 107.520 B < JPEG 153.600 B < original) |
| R02 | JPEG 1200×1600, **100 KB**, em pé | padrão | **original** `jpg` (100 KB ≤ 107.520 B) |
| R03 | como R01, codificador em que o WebP sai maior (k = 0,12) | padrão | tratado **jpg** q80 (alternativo estritamente menor) |
| R04 | JPEG 4000×3000, 3 MB | padrão | tratado webp **2000×1500**, q80, rodada 0 (original não serve: maior lado > 2000) |
| R05 | JPEG 4000×3000, 3 MB | `TamMaxKB = 1` | **bloqueado**; rodadas 0 a 7 (2000, 1700, 1445, 1228, 1044, 887, 754, 641; 545 < 600 para); mensagem com `X = 15` |
| R06 | JPEG 1000×1000, 200 KB; todas as codificações com 500 KB | `DimMinReducao = 900` | **original** (nenhuma coube, original serve) |
| R07 | como R05 | `TamMaxKB = 1`, `DimMinReducao = 0` | bloqueado; **só rodadas 0 a 4**; `X = 40` |
| R08 | JPEG 1200×1600, 50 KB, **orientação 6** | padrão | tratado webp (original não serve: não está em pé), em pé |
| R09 | PNG com transparência | padrão | destino webp, alternativo PNG q100; fica o menor |
| R10 | JPEG 1200×1600, 100 KB | `ConverteWebp = N` | **original** `jpg` (JPEG q80 = 153.600 B > original) |
| R11 | qualquer | `QualidadeMax = 83`, `QualidadeMin = 70` | qualidades tentadas `83, 78, 73, 70` (D1) |
| R12 | qualquer | `QualidadeMin = 90`, `QualidadeMax = 80` | `QualidadeMin` vira 80 (`min`) |
| R13 | JPEG **4000×3001** | padrão | dimensão inicial **2000×1500** (meio para o par) |
| R14 | `larguraInicial = 610`, rodada 1 | `DimMinReducao = 0` | largura **518** (518,5 → par) |
| R15 | `QualidadeMax = "abc"`, `TamMaxKB = "0"`, `DimMinReducao = "-1"`, `ConverteWebp = "x"` | — | 80, 350, 600, `ConverteWebp = não` |
| R16 | `QualidadeMax = 100`, `QualidadeMin = 50` | — | 95 e 70 (limites) |

Paridade com o motor real: as mesmas fixtures de imagem rodadas no Storage e no port precisam dar as mesmas
**decisões** (formato, dimensão, rodada, qualidade, original ou não, bloqueio). Os bytes podem diferir,
porque o codificador é outro (research W-06).
