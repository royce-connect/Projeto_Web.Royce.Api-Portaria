# Feature Specification: Foto do documento da portaria em WebP, com a regra de imagem do ERP

**Feature Branch**: `fix-formato-webp`

**Created**: 2026-11-30 · **Updated**: 2026-11-30 (escopo ampliado: conversão no envio)

**Status**: Draft (aguardando ordem do usuário para implementação)

**Input**: User description:
1. "Fazer a API encaminhar corretamente as fotos de documento da portaria no formato WebP."
2. "Seguir as regras para utilizar a ordem correta da regra de negócio que o ERP também utiliza para converter
   imagens em WebP. Documentar tudo o necessário para esse novo escopo da API."

Documentos de origem do usuário em [`referencias/`](referencias/README.md) (proposta escolhida: documento 03,
conversão na API com a regra do Ace4Storage). Definições de banco recebidas em 2026-11-30 em
`.claude/db/definicoes/`.

## Visão do problema

O app de portaria fotografa o documento do visitante e envia um JPEG em base64. A API grava a foto como chegou,
e o ERP guarda e exibe o arquivo. O ERP tem uma regra de imagem própria (`ImgAdequarAoPadrao`, padrão
`SIS_IMG*`): limita a dimensão e o tamanho e converte para WebP quando compensa. O Ace4Storage já usa essa
regra. Na portaria ela não existe: as fotos ficam no tamanho em que o aparelho mandou, e o app antigo envia
JPEG qualidade 0,5 na resolução da câmera.

Além disso, a API devolve qualquer foto rotulada como `image/jpg`. Uma foto em WebP sairia rotulada como JPEG.

O banco já aceita WebP sem mudança (`TpArq varchar(5)`, procedures sem lista de extensões, leitura devolvendo
`TpArq`, ERP exibindo `webp` desde 07/09/2026). **Esta entrega não muda banco nem procedure.**

## User Scenarios & Testing *(mandatory)*

Atores:
- **Porteiro** (app de portaria antigo, que usa esta API): fotografa o documento e consulta a foto.
- **Operador do ERP**: abre a foto gravada na tela de portaria.
- **TI Ace4**: liga, desliga e ajusta o tratamento por configuração.

### User Story 1: Foto enviada é gravada no padrão de imagem do ERP (Priority: P1) 🎯 MVP

Com o tratamento ligado, a foto enviada passa pela mesma regra do ERP antes de ser gravada. Ela vira WebP
quando isso deixa o arquivo menor dentro do padrão. A foto original fica quando já está no padrão e não há
ganho.

**Why this priority**: é o pedido central. Reduz o tamanho das fotos no banco com o mesmo critério que o ERP
aplica aos outros arquivos.

**Independent Test**: com a procedure falsa, enviar uma foto real de teste e conferir os parâmetros recebidos
pela procedure: tipo, descrição e conteúdo (formato pelos bytes, tamanho dentro do limite, menor que o
enviado). Conferir também as decisões da regra pela tabela R01 a R16 do contrato.

**Acceptance Scenarios**:

1. **Given** o tratamento ligado e o padrão do ERP (WebP `S`, qualidade 70–80, 350 KB, 600–2000 px), **When**
   o app envia o JPEG de uma foto de documento, **Then** a procedure recebe `TpArq = webp`,
   `Descricao = <Documento>.webp` e um WebP de até 350 KB, menor que o JPEG enviado.
2. **Given** o tratamento ligado, **When** o JPEG enviado já está no padrão e é menor ou igual ao melhor
   resultado das tentativas, **Then** a procedure recebe os **mesmos bytes** enviados, com `TpArq = jpg`.
3. **Given** uma foto maior que 2000 px no maior lado, **When** enviada, **Then** é gravada com o maior lado
   de no máximo 2000 px, sem nunca ampliar.
4. **Given** uma foto tirada com o aparelho deitado (EXIF de orientação 6), **When** enviada, **Then** é
   gravada em pé, sem EXIF e sem GPS.
5. **Given** uma foto enviada com `TpArq: "jpg"` mas que é PNG, **When** enviada, **Then** o tratamento usa o
   formato real e grava `png` ou `webp`, nunca `jpg`.

### User Story 2: Foto fora do padrão ou ilegível é recusada com a mensagem do ERP (Priority: P1)

Quando nenhuma tentativa cabe no limite e a original não serve, ou quando a imagem não pode ser lida, nada é
gravado e o app mostra a mensagem que o ERP e o Storage usam.

**Why this priority**: gravar uma foto corrompida ou fora do padrão é pior do que recusar. Hoje, base64
inválido vira arquivo corrompido gravado (R-06).

**Independent Test**: enviar conteúdos inválidos e conferir status, mensagem exata e zero chamadas à procedure.

**Acceptance Scenarios**:

1. **Given** um padrão em que nada cabe, **When** a foto é enviada, **Then** a resposta é
   `404 {"Mensagem":"Não é possível incluir: A imagem ficou com X KB e o limite é Y KB. Entre em contato com o suporte para revisar o padrão de imagens."}`
   e nada é gravado.
2. **Given** base64 inválido, conteúdo que não é imagem ou JPEG corrompido, **When** enviado, **Then**
   `404 {"Mensagem":"Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra."}` e nada é
   gravado.
3. **Given** uma imagem com mais de 100 megapixels, **When** enviada, **Then** `404` com "Esta imagem é grande
   demais. Escolha uma foto menor." e nada é gravado.
4. **Given** um documento vazio, com mais de 14 caracteres ou com `:`/`\`, **When** enviado, **Then** `404` com
   a mensagem do contrato, e nada é gravado (hoje o documento é truncado sem erro, R-14).

### User Story 3: Desligar volta exatamente ao comportamento de hoje (Priority: P1)

**Why this priority**: o rollback precisa ser imediato e seguro, sem deploy de código.

**Independent Test**: com o tratamento desligado ou ausente, o golden atual de `POST /InserirDocumento` continua
idêntico.

**Acceptance Scenarios**:

1. **Given** `PORTARIA_IMG_TRATAR` ausente, vazio ou diferente de `1`, **When** o app envia a foto, **Then** a
   procedure recebe os sete parâmetros exatamente como hoje, byte a byte.
2. **Given** fotos já gravadas em WebP durante o período ligado, **When** o tratamento é desligado, **Then**
   elas continuam sendo exibidas corretamente (US4).

### User Story 4: A foto é devolvida com o tipo certo (Priority: P1)

**Why this priority**: sem isso, as fotos gravadas em WebP pela US1 saem rotuladas como JPEG.

**Acceptance Scenarios**:

1. **Given** a foto mais recente é WebP, **When** pedida, **Then** `200`, `content-type: image/webp`,
   `X-Content-Type-Options: nosniff` e os mesmos bytes.
2. **Given** JPEG ou PNG, **When** pedida, **Then** `image/jpeg` ou `image/png` (hoje `image/jpg` para tudo).
3. **Given** o formato não é reconhecido pelos bytes, **When** pedida, **Then** vale a extensão gravada; sem
   ela, `image/jpeg`.

### User Story 5: Foto inexistente responde em vez de pendurar (Priority: P2)

**Acceptance Scenarios**:

1. **Given** um documento sem foto, ou com conteúdo nulo ou vazio, **When** a foto é pedida, **Then** `404`
   `{"Mensagem":"Documento não encontrado"}` (hoje a requisição fica sem resposta, R-10).

### Edge Cases

- **Regra:** foto já no padrão e menor que o WebP (fica a original); WebP maior que o JPEG na mesma qualidade
  (fica o JPEG recomprimido, se couber e for menor que a original); nada cabe e a original serve (fica a
  original); nada cabe e a original não serve (bloqueia); `DimMinReducao = 0` (só 5 rodadas); dimensões que
  caem em ,5 (arredonda para o par, como o .NET).
- **Limites:** 1×1 px; maior lado de 2000 e 2001 px; 350 KB e 350 KB + 1 byte; 100 MP e 100 MP + 1; corpo
  perto do limite da plataforma (research W-13); documento com 14 e 15 caracteres.
- **Formatos:** JPEG, PNG (com e sem transparência), WebP já enviado (pode ficar a original), HEIC, GIF, TIFF,
  AVIF, MP4 com `ftyp`, PDF, texto, menos de 12 bytes.
- **Base64:** com prefixo `data:`, com `\r\n`, sem padding, com caractere inválido, truncado, vazio.
- **Configuração:** valores ausentes, não numéricos, negativos, fora de 70–95, mínimo acima do máximo.
- **Estado:** duplo toque (duas fotos, como hoje: R-12, fora do escopo); reenvio após timeout do app; ligar e
  desligar o tratamento entre envios.
- **Privacidade:** EXIF com GPS na entrada nunca chega ao banco nem ao log.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Com o tratamento ligado, a foto MUST ser tratada pela regra do ERP **na ordem do contrato**
  `contracts/regra-imagem-erp.md` §4: metadados, decodificação em pé, "original serve", formato de destino e
  alternativo, dimensão inicial, rodadas com qualidade decrescente em que a primeira que cabe vence, menor
  entre destino e alternativo, original se for menor ou igual, e bloqueio.
- **FR-002**: O formato de entrada MUST ser determinado pelos bytes (contrato §3). Extensão e descrição
  enviadas pelo app MUST ser ignoradas no tratamento.
- **FR-003**: A procedure MUST receber `TpArq` e `Descricao` do **formato gravado** (`<Documento>.<tipo>`,
  até 100 caracteres mantendo a extensão) e o conteúdo resultante. `TpOperacao`, `Id_Arquivo` e
  `Id_TpArquivo` seguem como chegaram.
- **FR-004**: O padrão de imagem MUST vir da configuração, com os padrões do `SIS_IMG*` e a mesma
  interpretação do Storage (valor inválido usa o padrão, qualidade limitada a 70–95, mínimo ≤ máximo).
- **FR-005**: Imagem bloqueada, ilegível, grande demais, de formato não aceito, ou documento inválido MUST
  ser recusado com as mensagens exatas do contrato, **sem** chamar a procedure.
- **FR-006**: Somente JPEG, PNG e WebP MUST ser aceitos no envio.
- **FR-007**: O conteúdo tratado MUST sair sem metadados. GPS e data MUST NOT ser gravados nem logados.
- **FR-008**: Com o tratamento desligado (padrão), a gravação MUST ser idêntica à de hoje.
- **FR-009**: A leitura MUST rotular a foto pelo formato real (mesma detecção do envio), depois pela extensão
  gravada, depois `image/jpeg`, com `X-Content-Type-Options: nosniff`, ligada ou não a conversão.
- **FR-010**: Foto inexistente, nula ou vazia MUST receber `404 {"Mensagem":"Documento não encontrado"}`.
- **FR-011**: Cada envio tratado MUST gerar uma linha de log com dimensões, formatos, decisão, qualidade,
  rodada, bytes e tempo, sem dado pessoal.
- **FR-012**: A regra e as tabelas de casos MUST ser as mesmas no legado e na reescrita (spec 001).

### Key Entities

- **Padrão de imagem**: `ConverteWebp`, `QualidadeMin`, `QualidadeMax`, `TamMaxKB`, `DimMinReducao`,
  `DimMax`.
- **Resultado do tratamento**: tratado (conteúdo, tipo, dimensões, qualidade, rodada), original (bytes
  recebidos e tipo real) ou bloqueado (mensagem).
- **Foto do documento**: o que a procedure grava (tipo, descrição, conteúdo) e o que a leitura devolve.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% dos casos das tabelas dos contratos (R01–R16, P01–P17, C01–C26) passam.
- **SC-002**: Em homologação, com cerca de 30 fotos reais de documentos (claras, escuras, com reflexo, com letra
  miúda), toda foto gravada fica com até 350 KB e o texto do documento continua legível no app e no ERP.
- **SC-003**: Nenhuma foto gravada fica maior que a enviada.
- **SC-004**: Com o tratamento desligado, 0 diferença nos parâmetros enviados à procedure em relação ao golden
  atual.
- **SC-005**: Para as mesmas fixtures de imagem, as decisões do port (formato, dimensão, rodada, qualidade,
  original, bloqueio) batem com as do Ace4Storage.
- **SC-006**: O tempo de tratamento de uma foto do app (JPEG 1200×1600) fica abaixo de 2 s no ambiente de
  produção, e o pior caso (4000×3000 com limite apertado) abaixo do tempo máximo da função na plataforma.
- **SC-007**: Os testes novos falham quando a correção é revertida (prova de mutação registrada).

## Assumptions

- **Escopo de código:** esta API (`src/`, Express, publicada na Vercel e usada pelo **app antigo**). O app
  novo usa a API v2 (`api.app.v2.ace4.com.br`), cujo código não está neste repositório. A regra documentada
  aqui serve de referência para ela, mas a implementação lá fica fora desta entrega. A reescrita `app/`
  (spec 001) adota a mesma regra quando implementar a rota.
- **Motor:** port da regra para `sharp` (Node). As decisões são iguais às do Storage, e os bytes podem
  diferir (research W-06).
- **Divergência D1** (sequência de qualidade fora do passo de 5): segue o Storage. Com o padrão 80/70 não há
  diferença. _Confirmar com o usuário._
- **Mensagem de documento inválido** (`:`, `\` ou caractere de controle): "Documento com caractere
  inválido.", texto proposto, porque não existe nos documentos de origem. _Confirmar com o usuário._
- **JPEG com o fim cortado** é recusado como ilegível (divergência D5 do contrato: o Storage provavelmente
  aceitaria). _Confirmar com o usuário._
- O ERP exibe WebP na tela de portaria (V7486 de `Sc_Ger_S_Arquivo`). O app antigo exibe WebP no Android e
  no iOS 14 ou superior _(inferência; validar em homologação)_.
- O padrão `SIS_IMG*` (350 KB, 2000 px) mantém a legibilidade de foto de documento. **Não medido**:
  validado no SC-002 antes de ligar em produção.

## Out of Scope

- Mudança de tabela ou procedure (gravar `Tamanho`, `Largura`, `Altura`, `Dt_Imagem`: fase 3 do documento
  03).
- Padrão lido do `SIS_IMG*` do banco (fase 2) e conversão do acervo antigo (fase 4, versão D).
- Idempotência por `Idempotency-Key` e trava de duplo toque (R-12).
- Mudanças nos apps (fonte melhor, mostrar a mensagem de erro, desabilitar o botão): recomendadas em
  `referencias/03` §8, fora deste repositório.
- API v2 e Ace4Storage (extração de biblioteca compartilhada).
- Correção de R-05, R-08, R-11, R-13, R-16 e R-17.
