# Quickstart: validar a conversão WebP em homologação

Roteiro para o **usuário** (o agente não sobe a API contra banco nem acessa o painel da Vercel). Use um ambiente
de homologação, um documento de teste (fictício) e fotos de documentos de teste.

## 0. Antes de ligar

1. Painel da Vercel do projeto da API antiga: anote o plano, a versão de Node, o limite de corpo, a memória e a
   duração máxima da função (research W-13, W-16).
   Para ligar, a memória da função precisa ser **≥ 1 GB** e o Node, **≥ 20.9** (exigência do `sharp`).
2. Rode o pedido `.claude/db/docs/007` (bloco "antes") e guarde o resultado.

## 1. Desligado (rollback garantido)

1. Faça o deploy com `PORTARIA_IMG_TRATAR` **ausente**.
2. No app antigo, cadastre uma foto para o documento de teste.
3. Esperado: comportamento igual ao de hoje (gravado `JPG`). A foto aparece na Entrada **depois de reabrir a
   tela**, e o navegador mostra `content-type: image/jpeg` em
   `GET /Documento?Documento=<doc>&Authorization=<token>`.

## 2. Ligado

1. Defina `PORTARIA_IMG_TRATAR=1` (demais variáveis ausentes = padrão do ERP) e faça o deploy.
2. Cadastre uma foto nova para outro documento de teste.
3. Esperado:
   - resposta 200 e navegação normal no app;
   - na leitura: `content-type: image/webp` e `X-Content-Type-Options: nosniff`;
   - a foto aparece na Entrada do app (Android e, se houver, iOS) **depois de reabrir**, e na tela de portaria
     do ERP;
   - o log da função mostra uma linha com a decisão (`tratado`/`original`), as dimensões e os bytes, sem
     documento nem GPS.
4. Repita com fotos de teste: clara, escura, com reflexo, com letra miúda, aparelho deitado. O texto do
   documento precisa continuar legível (SC-002).

## 3. Recusas

1. Temporariamente `PORTARIA_IMG_TamMaxKB=1`: envie uma foto. Esperado: o app mostra "Não é possível incluir:
   A imagem ficou com X KB e o limite é 1 KB…" e nada é gravado. Volte a variável.
2. Documento com 15 caracteres: o app mostra "Documento com mais de 14 caracteres." e nada é gravado.

## 4. Depois

1. Rode o pedido db/007 (bloco "depois") e compare a quantidade e o tamanho médio por `TpArq`.
2. Desligue (`PORTARIA_IMG_TRATAR` ausente) e confira que as fotos WebP gravadas no passo 2 continuam
   aparecendo.
3. Registre tudo em `specs/002-formato-webp/evidence.md`.
