# Portaria Royce: conversão para WebP na API com as regras do Ace4Storage

Proposta técnica, escrita em 2026-11-27. Corresponde à **opção 1 (versão A: conversão na API)** do documento
"Portaria Royce - upload de fotos e WebP.md", agora com a decisão de **reaproveitar a regra de negócio e o motor de
imagem do Ace4Storage** (`Ace4.Arquivos.Web`, `github.com/ace4-tech/Projeto_Web.Ace4.Storage`, `main` em `41e7a2b`).

Tudo aqui foi levantado por leitura de código e das definições de banco enviadas pelo usuário. Nada foi executado.
_(Inferência)_ marca o que depende de confirmação.

**Premissa:** **nenhuma mudança no banco.** A gravação continua por `Sc_Ger_M_PortariaArquivo`, com os mesmos sete
parâmetros. O que a procedure e as tabelas não suportam fica de fora da gravação, e o documento diz o que é.

---

## 1. Resumo da decisão

| Item | Decisão |
|---|---|
| Onde converte | Na API da portaria, entre receber o base64 e chamar a procedure |
| Motor | O do Ace4Storage: `FormatoImagem`, `LeitorExif`, `NormalizadorImagem`, `DecodificadorMagick`, `TratamentoImagem`, `PadraoImagem` (SkiaSharp + Magick.NET) |
| Regra | A mesma do `ImgAdequarAoPadrao` do ERP, já implementada no Storage: tentativas de qualidade e redução, WebP só se ficar menor, original mantida quando serve, bloqueio com a mensagem do ERP |
| Padrão de imagem | O mesmo do cadastro `SIS_IMG*` do ERP usado no Storage: WebP `S`, qualidade 70–80, 350 KB, piso 600 px, teto 2000 px. Na fase 1 vem da configuração da API |
| Gravação | `Sc_Ger_M_PortariaArquivo 'I'` com `TpArq` e `Descricao` do formato real (`jpg`, `png` ou `webp`) |
| Banco | Sem mudança de tabela nem de procedure |
| App | Ajustes pequenos e opcionais: fonte melhor, mostrar a mensagem do erro, chave de idempotência |
| Liga e desliga | Configuração `PORTARIA_IMG_TRATAR` (desligado = comportamento de hoje, byte a byte) |

---

## 2. Como o Ace4Storage trata uma imagem (a regra que será reaproveitada)

Fonte: `docs/spec.md` e `Servicos/*.cs` do Storage.

### 2.1 Padrão de imagem (`Servicos/PadraoImagem.cs`)

| Parâmetro | Padrão (`SIS_IMG*` do ERP) | Limites aplicados |
|---|---|---|
| `ConverteWebp` | `S` (true) | `S`/`N` |
| `QualidadeMin` | 70 | limitado a 70–95 e nunca acima do máximo |
| `QualidadeMax` | 80 | limitado a 70–95 |
| `TamMaxKB` | 350 | ≥ 1 |
| `DimMinReducao` | 600 px (maior lado; 0 = sem piso, até 4 reduções) | ≥ 0 |
| `DimMax` | 2000 px (maior lado) | ≥ 1 |

Comentário do próprio código: "abaixo de 70 o texto das fotos borra; acima de 95 o arquivo cresce sem ganho
visível". Valor ausente ou inválido usa o padrão e não gera erro.

### 2.2 Passo a passo do tratamento

1. **Formato pelos bytes** (`FormatoImagem.Detectar`): JPEG `FF D8 FF`, PNG `89 50 4E 47…`, WebP `RIFF…WEBP`, GIF,
   TIFF, HEIF/HEIC e AVIF (caixa `ftyp`), BMP. Nome e `Content-Type` não valem, porque podem estar errados.
2. **Limites:** até 30 MB por arquivo (`UploadController.LimiteBytes`) e até 100 megapixels
   (`NormalizadorImagem.LimitePixels`).
3. **Metadados antes de tudo** (`LeitorExif.Ler`), porque o tratamento apaga: data (`DateTimeOriginal`, senão
   `DateTime`), GPS (0,0 = sem localização) e orientação (1 a 8). No JPEG o EXIF é lido nos primeiros 256 KB;
   no PNG e no WebP, no arquivo inteiro. Nunca lança erro: devolve o que conseguir ler.
4. **Decodifica uma única vez, já em pé** (`NormalizadorImagem.Decodificar`): SkiaSharp para JPEG, PNG, WebP, GIF e
   BMP; Magick.NET para HEIC, HEIF, AVIF e TIFF (com a política `App_Data/magick-policy.xml`). A orientação é
   aplicada uma vez só. JPEG, PNG ou WebP que o Skia não lê são tratados como corrompidos.
5. **Ajustes** (giro e recorte): só existem na prévia do Storage.
6. **A original serve?** Sim quando: o formato é um que o Ace4 abre (JPG, PNG, WebP), já está em pé no arquivo, não
   tem ajuste, o maior lado é ≤ `DimMax` e o tamanho é ≤ `TamMaxKB`. Mesmo servindo, as tentativas rodam.
7. **Formato de destino:** WebP se `ConverteWebp`; senão o de origem. GIF e BMP viram PNG; HEIC, AVIF e TIFF viram
   JPG, ou PNG se houver transparência. JPG é composto sobre fundo branco.
8. **Dimensão inicial:** maior lado limitado a `DimMax`, sem nunca ampliar. Amostragem linear com mipmap.
9. **Rodadas** (dimensão × 0,85ⁿ, sempre redesenhada a partir da original):
   - se nem a `QualidadeMin` cabe em `TamMaxKB`, a rodada é pulada;
   - senão, tenta a qualidade de `QualidadeMax` até `QualidadeMin`, de 5 em 5, e **a primeira que couber vence**;
   - quando cabe e o formato de origem é diferente do destino, codifica também no de origem e **fica o menor**;
   - se a original serve e é **≤** ao resultado, **ficam os bytes originais**;
   - para quando o maior lado fica abaixo de `DimMinReducao` (ou depois de 4 rodadas sem piso; limite de segurança de 30).
10. **Nenhuma coube:** se a original serve, fica a original. Senão a imagem é **bloqueada** com a mensagem do ERP:
    "Não é possível incluir: A imagem ficou com X KB e o limite é Y KB. Entre em contato com o suporte para revisar
    o padrão de imagens." (X arredondado para cima).
11. **Resultado** (`ResultadoTratamento`): `Conteudo`, `Tipo` (`jpg`/`png`/`webp`, o formato real; `.jpeg` mantido
    vira `jpg`), `Largura`, `Altura`, `Original`, `Metadados`, `Bloqueada`, `Mensagem`.
12. **Descrição** (`MontaDescricao`): nome sem extensão + `.` + `Tipo`, cortando o nome para caber em 100
    caracteres mantendo a extensão.
13. **Log** (`Trace`): dimensões de entrada e saída, formato, qualidade, rodada, bytes e tempo. Nunca o GPS.

Mensagens do motor, reaproveitadas na portaria:

| Situação | Mensagem |
|---|---|
| Imagem ilegível ou corrompida | Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra. |
| Acima de 100 MP | Esta imagem é grande demais. Escolha uma foto menor. |
| HEIC ilegível | O sistema Ace4 não aceita o formato HEIC. Tire a foto de novo ou escolha outra imagem. |
| Bloqueada pelo padrão | Não é possível incluir: A imagem ficou com X KB e o limite é Y KB. Entre em contato com o suporte para revisar o padrão de imagens. |

---

## 3. O que a procedure e as tabelas da portaria suportam

| Item | Regra no banco | Consequência para o tratamento |
|---|---|---|
| `@V_TpArq varchar(5)` | normalizado para maiúsculas; `len` ≥ 2 (`Sc_Ger_M_Arquivo`) | `jpg`, `png`, `webp` passam e são gravados `JPG`, `PNG`, `WEBP` |
| `@V_Descricao varchar(100)` | sem `/` (removido), sem `:` e `\` (recusado), não vazia; a extensão final é removida (collation `CI_AS`) | Montar `<Documento>.<tipo>`; gravado como `<Documento>` |
| `@V_Conteudo image` | não nulo | Bytes do resultado |
| `@V_Documento char(14)` | trunca sem erro acima de 14 | **Validar na API** (seção 5, passo 1) |
| `@V_Id_TpArquivo int` | repassado | Fixo `6` |
| `@V_Id_Arquivo int` | sobrescrito pelo `NovoLanc 110` | Envia `0` |
| Gravação física | `Tc_Ger_Arquivo`, `Manbrape_Pro_Doc` ou disco (`ARQ_DOC_GRAVAEXTERNO`) | Indiferente ao formato; em disco, o arquivo recebe `.WEBP` |
| Vínculo | `Tc_Ger_Portaria_Doc (Documento, Id_Arquivo)`, PK composta, `Lg_Dt_Inc = Agora()` | Uma linha por envio |

### Metadados: Storage × portaria

O Storage grava seis campos a mais por `Sc_Tmp_M_Arquivo_QrCode` → `Sc_Ger_M_Arquivo_Processa`. A
`Sc_Ger_M_PortariaArquivo` → `Sc_Ger_M_Arquivo` **não tem esses parâmetros**:

| Metadado no Storage | Parâmetro no Storage | Na portaria (sem mudar o banco) |
|---|---|---|
| Tamanho | `@V_Tamanho` | Não gravado. Pode ser calculado com `datalength( Conteudo )` |
| Largura e altura | `@V_Largura`, `@V_Altura` | Não gravados. Ficam só no log |
| Data da imagem | `@V_Dt_Imagem` (EXIF; sem EXIF, a hora do recebimento quando veio da câmera) | Não gravada. A melhor referência é `Tc_Ger_Portaria_Doc.Lg_Dt_Inc` (`Agora()` na gravação), que equivale à hora do recebimento da regra `DataImagem` para foto de câmera |
| Latitude e longitude | `@V_Lat`, `@V_Lng` | **Não gravados nem logados.** Para foto de documento pessoal, é o comportamento desejável (LGPD) |
| Orientação | aplicada aos pixels | Igual: aplicada aos pixels |

Gravar esses metadados exigiria mudar a procedure (ver a seção 10, fase 3, opcional).

---

## 4. Mapa de reaproveitamento

| Regra do Storage | Portaria | Motivo |
|---|---|---|
| Formato pelos bytes | **Mantém** | O app declara `jpg`, mas o conteúdo é que vale |
| Limites de 30 MB e 100 MP | **Mantém** (30 MB vira o menor entre 30 MB e o limite do corpo da API) | Mesmo motor |
| Leitura de EXIF antes do tratamento | **Mantém** | Orientação aplicada; data e GPS lidos e descartados (seção 3) |
| Decodificação única em pé (Skia/Magick) | **Mantém** | Mesmo código |
| Padrão `SIS_IMG*` (70/80/350/600/2000, WebP `S`) | **Mantém**, via configuração da API | Sem banco na fase 1 |
| Rodadas, qualidade de 5 em 5, "fica o menor", "original se servir" | **Mantém** | É o núcleo do pedido |
| Bloqueio com a mensagem do ERP | **Mantém** | A API devolve erro com a mensagem e não grava |
| Extensão do formato real; `.jpeg` → `jpg` | **Mantém** | `TpArq` e `Descricao` saem do resultado |
| `MontaDescricao` (100 caracteres mantendo a extensão) | **Adapta**: nome = `Documento` | A portaria não tem nome de arquivo |
| Log sem GPS | **Mantém** | Mesmo formato de `Trace` |
| Formatos aceitos do link (`TpArqAceito`) | **Adapta**: lista fixa `jpg,jpeg,png,webp` (opcionalmente `heic`) | Não há link; o app sempre manda JPEG |
| Arquivo que não é imagem gravado sem tratamento | **Não se aplica**: recusado | Portaria só grava foto |
| Prévia, giro, recorte, token, 30 min, Descartar | **Não se aplica** | O app não tem prévia; o tratamento roda sem ajuste (`Ajustes.SemAjuste`) |
| Salvar uma única vez (conclusão guardada 12 h) | **Adapta**: chave de idempotência opcional (seção 5, passo 9) | Evita foto duplicada (PK permite) sem mudar o banco |
| `IdQrCode`, `NomeDB` em Base64, `Sc_Vrs_S_EnderecoSecao`, `ConexaoCliente` | **Não se aplica** | A API já tem a conexão (fixa na antiga; por `x-sigla-emp` na v2) |
| `Tc_Tmp_Arquivo_QrCode` (uso único) | **Não se aplica** | O vínculo é pelo `Documento` |
| `DataImagem` (data de reserva por origem) | **Não grava** | A procedure não tem o campo; `Lg_Dt_Inc` cobre |
| Cores de produção e homologação | **Não se aplica** | Não há tela |

---

## 5. Fluxo novo de gravação na API (passo a passo)

Rota: `POST /Portaria/InserirDocumento/` (v2) ou `POST /InserirDocumento/` (API antiga). **Mesmo contrato de
entrada e de sucesso**; só o erro de imagem é novo.

```
JSON { Documento, Arquivo_64, TpOperacao, Id_Arquivo, Id_TpArquivo, Descricao, TpArq }
  1  valida a entrada (documento, operação, base64 estrito, tamanho)
  2  detecta o formato pelos bytes                      FormatoImagem.Detectar
  3  confere a lista aceita e os 100 MP                 lista fixa / NormalizadorImagem
  4  lê o EXIF                                          LeitorExif.Ler
  5  decodifica uma vez, em pé                          TratamentoImagem.Decodificar
  6  adequa ao padrão (sem ajustes)                     TratamentoImagem.Adequar(..., Ajustes.SemAjuste, padrão)
  7  bloqueada? -> erro com a mensagem do ERP, não grava
  8  monta TpArq e Descricao do formato real
  9  idempotência (opcional): mesma chave -> mesma resposta, sem gravar
 10  exec Sc_Ger_M_PortariaArquivo 'I', Documento, 0, 6, Descricao, TpArq, Conteudo
 11  loga como o Storage (sem GPS) e responde 200
```

| # | Passo | Regra | Erro |
|---|---|---|---|
| 1 | Validar a entrada | `TpOperacao = 'I'` (o app só usa `I`); `Documento` preenchido, sem espaços nas pontas, **≤ 14 caracteres** e sem `:` ou `\`; `Arquivo_64` sem o prefixo `data:<mime>;base64,` e sem quebras de linha, decodificado em modo **estrito** (alfabeto padrão, padding opcional; inválido = erro, corrigindo o R-06); bytes ≤ limite | "Informe o documento." / "Documento com mais de 14 caracteres." / "Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra." |
| 2 | Detectar o formato | `FormatoImagem.Detectar(bytes)`. `TpArq` e `Descricao` do app são **ignorados** | Desconhecido → "Não foi possível ler esta imagem…" |
| 3 | Lista e limite | Aceita `jpg`, `jpeg`, `png`, `webp`. `heic` é decisão (seção 11). Acima de 100 MP → recusa | "Esta imagem é grande demais. Escolha uma foto menor." |
| 4 | Metadados | `LeitorExif.Ler`: só a orientação é usada; data e GPS são descartados | nunca falha |
| 5 | Decodificar | `TratamentoImagem.Decodificar(bytes, formato)` | `MensagemUsuarioException` → mensagem do motor |
| 6 | Adequar | `TratamentoImagem.Adequar(decodificada, bytes, formato, Ajustes.SemAjuste, padrao)` com o padrão da seção 6 | n/a |
| 7 | Bloqueio | `resultado.Bloqueada` → não grava | mensagem do ERP (seção 2.2, passo 10) |
| 8 | Campos da procedure | `TpArq = resultado.Tipo`; `Descricao = MontaDescricao(Documento, resultado.Tipo)` = `<Documento>.<tipo>`; `Conteudo = resultado.Conteudo` | n/a |
| 9 | Idempotência (opcional) | Header `Idempotency-Key` (UUID gerado pelo app a cada captura). Em memória, 12 h, como a "conclusão" do Storage: a mesma chave devolve a mesma resposta sem chamar a procedure | n/a |
| 10 | Gravar | `exec Sc_Ger_M_PortariaArquivo 'I', @Documento, 0, 6, @Descricao, @TpArq, @Conteudo` | `raiserror` da procedure → mensagem sem os asteriscos, como o Storage faz |
| 11 | Log e resposta | `Trace` com dimensões, formato, qualidade, rodada, bytes e tempo; sem GPS nem documento completo. Resposta de sucesso igual à de hoje (200) | n/a |

Status de erro: mantém a convenção de cada API para o app não quebrar:
- **v2:** a convenção atual _(desconhecida)_, com `mensagem` no corpo, como o app novo lê em outras telas.
- **API antiga:** `404 { "Mensagem": "..." }`, que é o que o app antigo lê.

Para o futuro, `422` como no Storage.

### Leitura da foto

`GET /Portaria/FotoDocumento` (v2) e `GET /Documento` (API antiga): `content-type` definido pelos bytes
(`FormatoImagem.Detectar` → `image/jpeg`, `image/png`, `image/webp`), em vez do `image/jpg` fixo, e
`X-Content-Type-Options: nosniff`, como no `ImagemPrevia` do Storage. As fotos antigas em JPEG continuam
servidas corretamente.

---

## 6. Padrão de imagem da portaria

| Fase | Origem do padrão | Banco |
|---|---|---|
| 1 (proposta) | Configuração da API com os mesmos nomes e padrões do Storage | **sem mudança** |
| 2 (opcional) | O cadastro `SIS_IMG*` do ERP para o tipo de arquivo 6, como a `Sc_Tmp_I_Arquivo_QrCode` faz para montar o link | uma procedure de **leitura** nova (nenhuma tabela ou procedure existente muda) |

Configuração da fase 1, lida por um `PadraoImagem.Interpretar(...)` com os mesmos limites (70–95 etc.):

| Chave | Valor inicial |
|---|---|
| `PORTARIA_IMG_TRATAR` | `0` até a homologação; depois `1` |
| `PORTARIA_IMG_ConverteWebp` | `S` |
| `PORTARIA_IMG_QualidadeMin` | `70` |
| `PORTARIA_IMG_QualidadeMax` | `80` |
| `PORTARIA_IMG_TamMaxKB` | `350` |
| `PORTARIA_IMG_DimMinReducao` | `600` |
| `PORTARIA_IMG_DimMax` | `2000` |

Ponto de atenção: a regra é guiada por **tamanho** (`TamMaxKB`), não por uma métrica de qualidade. Com 350 KB e
2000 px, uma foto de documento normalmente cabe já na primeira tentativa (qualidade 80), mas isso **não foi
medido** com fotos da Royce. A validação da seção 9 confere a legibilidade antes de ligar.

### O que esperar com o app atual (inferência, sem medição)

O app novo envia JPEG com maior lado de 1200 px e qualidade 90. Pela regra:
- se esse JPEG tem ≤ 350 KB, a original "serve", mas as tentativas rodam;
- WebP com qualidade 80 em 1200 px tende a ficar menor, e então é gravado o WebP;
- se o WebP não ficar menor, fica a original JPEG, sem recompressão.

Em nenhum caso o resultado é maior que o JPEG de hoje.

---

## 7. Arquitetura do reaproveitamento

### 7.1 Recomendada: biblioteca compartilhada `Ace4.Imagem`

- Extrair do Storage para uma biblioteca .NET Standard 2.0: `FormatoImagem`, `LeitorExif`, `MetadadosImagem`,
  `NormalizadorImagem`, `DecodificadorMagick`, `TratamentoImagem`, `ResultadoTratamento`, `ImagemDecodificada`,
  `PadraoImagem`, `Ajustes` e `MensagemUsuarioException`. As classes do Storage hoje usam `Trace`, `internal` e
  .NET Framework 4.8; conferir na extração.
- **Storage:** passa a referenciar a biblioteca, sem mudança de comportamento. Prova: o roteiro ponta a ponta do
  `quickstart.md` do Storage e testes "golden" com as mesmas fixtures antes e depois.
- **API v2 (se for .NET):** referencia a mesma biblioteca. A regra fica num lugar só: quando o ERP ou o Storage
  mudarem a regra, a portaria acompanha.
- Dependências: SkiaSharp (o `packages.config` do Storage indica `4.154.0`; conferir a versão) com a DLL nativa
  64 bits e Magick.NET-Q8-x64 15.1.0 com `magick-policy.xml`. Ao atualizar o Magick, conferir a libheif
  embutida (GHSA-x8r2-mggj-j6wr afeta 1.18.0 a 1.23.2; o Storage usa a 1.23.7). Se a portaria não aceitar HEIC,
  AVIF e TIFF, o Magick nunca é chamado, mas continua sendo dependência da biblioteca.

### 7.2 Se a v2 não for .NET (ou para a API antiga, Node/Express na Vercel)

**Port** da mesma regra para `sharp` (libvips + libwebp), passo a passo igual à seção 2.2, com as mesmas constantes
(0,85, passo 5, 4 rodadas sem piso, limite de 30, 100 MP, 70–95), as mesmas mensagens e o mesmo log.
- Os bytes não saem idênticos (outro codificador), mas as **decisões** devem ser iguais: formato escolhido,
  dimensão, rodada, qualidade, original mantida ou não, bloqueio.
- Prova de paridade: testes "golden" rodando o Storage e o port nas mesmas fixtures e comparando essas decisões,
  com tolerância nos bytes.

### 7.3 Descartada: chamar o Storage por HTTP

Expor no Storage uma rota que só trata a imagem e devolve os bytes. Fica descartada porque o Storage é uma página
pública sem autenticação, pensada para o QR Code. Abriria um serviço de processamento pesado (CPU e memória)
para a internet.

---

## 8. Mudanças no app (pequenas e opcionais)

| # | Mudança | Onde (app novo) | Por quê |
|---|---|---|---|
| 1 | Enviar uma fonte melhor: maior lado até 2000 (= `DimMax`) e JPEG com qualidade 95 | `src/pages/camera/index.tsx:18` | O motor faz a única compressão relevante; com a fonte em 1200/90 já há uma perda antes |
| 2 | Mostrar a mensagem da API no erro | `src/pages/camera/index.tsx:58` (hoje `error?.toString()`, que mostra "AxiosError: Request failed…") | Para o porteiro ler a mensagem de bloqueio ou de imagem ilegível |
| 3 | Desabilitar o botão durante o envio | `src/componentes/CameraLeitor/index.tsx` (`tiraFoto`) | Duplo toque gera duas fotos |
| 4 | Enviar `Idempotency-Key` (UUID por captura) | `padrao.Headers()` / chamada do upload | Reenvio sem duplicar (passo 9) |

Nenhuma é obrigatória para a conversão funcionar: com o app como está, a API já converte.

---

## 9. Validação

### Oráculo

- **Regra:** o resultado do motor na API da portaria é igual ao do Storage para a mesma imagem e o mesmo padrão.
  Com a biblioteca compartilhada, os bytes são idênticos; no port, as decisões são iguais.
- **Gravação:** `Tc_Ger_Arquivo` com `TpArq = 'WEBP'` (ou `JPG` quando a original ficou); `Descricao =
  <Documento>`; conteúdo começando com `RIFF....WEBP`; tamanho ≤ 350 KB e ≤ o JPEG enviado; vínculo em
  `Tc_Ger_Portaria_Doc`.
- **Leitura:** `content-type: image/webp`; foto visível na Entrada do app (Android e iOS) e na tela de portaria do
  ERP, **depois de recarregar**.
- **Desligado** (`PORTARIA_IMG_TRATAR=0`): os parâmetros enviados à procedure ficam byte a byte iguais aos de hoje.

### Casos (técnicas usadas: partição, valor-limite, tabela de decisão, transição de estado, entradas hostis)

| Grupo | Casos |
|---|---|
| Decisão do motor | WebP menor → WebP; WebP maior que a origem → fica a origem; original serve e é menor → bytes originais; nada cabe e a original não serve → bloqueio com a mensagem do ERP |
| Limites | Foto 1×1; maior lado de 2000 e de 2001 px; 350 KB e 351 KB; 100 MP e 100 MP + 1; corpo perto do limite da API |
| Orientação | EXIF de 1 a 8 (foto deitada sai em pé); sem EXIF |
| Entrada hostil | Base64 inválido, truncado, com `data:` e com quebras de linha; PNG com nome `.jpg`; texto que não é imagem; HEIC (decisão da seção 11); `Documento` com 15 caracteres, vazio, com `:` ou com acento |
| Estado | Duplo toque; reenvio com a mesma `Idempotency-Key`; timeout de 20 s do app; envio sem rede |
| Compatibilidade | Foto antiga em JPEG continua sendo exibida; WebP no app novo e no antigo, Android e iOS; ERP |
| Qualidade visual | Cerca de 30 fotos reais (claras, escuras, com reflexo, com letra miúda): ler o documento na tela do porteiro e no ERP. Se alguma ficar ilegível, revisar o `TamMaxKB` ou o `DimMax` do padrão, não o motor |

### Ambiente

- Testes unitários e de contrato com executor de procedure **falso**: pela regra do projeto da API, nenhum teste
  contra banco real.
- Paridade com o Storage: fixtures em `tests/fixtures/imagens/` e saída golden. Regenerar só com
  `UPDATE_SNAPSHOTS=1`.
- Homologação: o usuário liga `PORTARIA_IMG_TRATAR=1` e confere no banco com a consulta abaixo (só leitura,
  executada por ele).

```sql
select  TpArq, count( * ) as Quantidade, avg( datalength( Conteudo ) ) / 1024 as Media_KB from Tc_Ger_Arquivo
where   Id_TpArquivo = 6
group   by TpArq

select  a.TpArq, count( * ) as Quantidade, avg( datalength( d.Conteudo ) ) / 1024 as Media_KB from Tc_Ger_Arquivo a
join    Manbrape_Pro_Doc..Tc_Ger_Arquivo d on d.Id_Arquivo = a.Id_Arquivo
where   a.Id_TpArquivo = 6
group   by a.TpArq
```

A segunda consulta só serve se o banco `Manbrape_Pro_Doc` existir. Com `ARQ_DOC_GRAVAEXTERNO = 'S'`, o tamanho
fica no disco.

---

## 10. Implantação em fases

| Fase | Entrega | Banco |
|---|---|---|
| 0 | Extrair `Ace4.Imagem` (ou o port) com testes golden; Storage na biblioteca, sem mudança de comportamento | nenhum |
| 1 | API: passos 1 a 11 atrás de `PORTARIA_IMG_TRATAR`; `content-type` pelos bytes na leitura; app com as mudanças 2 e 3 | **nenhum** |
| 1b | Homologação com fotos reais; ligar em produção; medir com a consulta da seção 9 | nenhum (só leitura) |
| 2 (opcional) | Padrão lido do `SIS_IMG*` do ERP | uma procedure de leitura nova |
| 3 (opcional) | Gravar `Tamanho`, `Largura`, `Altura`, `Dt_Imagem` como o Storage: parâmetros novos com padrão `null` na `Sc_Ger_M_PortariaArquivo`, repassados a `Sc_Ger_M_Arquivo_Processa` em vez de `Sc_Ger_M_Arquivo` _(depende da definição da `_Processa`)_. GPS continua fora | alteração de procedure |
| 4 (opcional) | Converter o acervo antigo com a mesma biblioteca e `Sc_Ger_M_Arquivo 'U'`. Cuidados: o `U` atualiza o `TpArq` mesmo quando não acha o conteúdo, e não trata a gravação em disco (ver o documento anterior) | `exec` com autorização |

Rollback da fase 1: `PORTARIA_IMG_TRATAR=0`. As fotos já gravadas em WebP continuam válidas, porque a leitura
detecta o formato.

---

## 11. Decisões pendentes

1. **Stack da API v2** (.NET → biblioteca compartilhada; outra → port). Sem o código da v2 não dá para fechar.
2. **Aceitar HEIC/AVIF/TIFF na portaria?** O app sempre manda JPEG. Recomendação: aceitar só `jpg,jpeg,png,webp`
   e evitar o Magick no caminho.
3. **Padrão:** usar o `SIS_IMG*` (350 KB, 2000 px) ou um padrão próprio para documento. Decidir depois da
   validação visual.
4. **Idempotência:** adotar `Idempotency-Key` (muda o app) ou só a trava de duplo toque.
5. **Status de erro de imagem:** manter a convenção atual de cada API ou padronizar em `422`, como o Storage.
6. **Leitura no ERP:** confirmar que a tela de portaria do ERP mostra WebP. _(Inferência)_ provável, porque o
   `TArquivo`/`FuncaoImgSkia` já gera WebP pelo mesmo padrão.
7. Definição de `Sc_Ger_S_Portaria_Doc_Entrada` (ordem das fotos e se devolve `TpArq`).

---

## 12. Referências no código

| Assunto | Arquivo |
|---|---|
| Motor de tratamento | `Ace4.Arquivos.Web\Servicos\TratamentoImagem.cs` |
| Padrão e limites | `Ace4.Arquivos.Web\Servicos\PadraoImagem.cs` |
| Formato pelos bytes | `Ace4.Arquivos.Web\Servicos\FormatoImagem.cs` |
| EXIF | `Ace4.Arquivos.Web\Servicos\LeitorExif.cs` |
| Decodificação e codificação | `Ace4.Arquivos.Web\Servicos\NormalizadorImagem.cs`, `DecodificadorMagick.cs` |
| Data da imagem | `Ace4.Arquivos.Web\Servicos\DataImagem.cs` |
| Fluxo de gravação, descrição e mensagens | `Ace4.Arquivos.Web\Controllers\UploadController.cs` |
| Especificação | `Ace4.Arquivos.Web\docs\spec.md`; `specs/001`, `002`, `003` |
| Upload da portaria (app novo) | `Projeto_App.Ace4\src\pages\camera\index.tsx` |
| Upload da portaria (API antiga) | `Projeto_Web.Royce.Api-Portaria\src\Controllers\Documento.js` (`IncluiDoc`, `Imagem`) |
| Procedures e tabela | `Sc_Ger_M_PortariaArquivo`, `SC_Ger_M_NovoLanc`, `Sc_Ger_M_Arquivo`, `Tc_Ger_Portaria_Doc` (documento anterior) |
