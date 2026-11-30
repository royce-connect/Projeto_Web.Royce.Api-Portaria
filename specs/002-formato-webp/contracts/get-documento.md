# Contrato: `GET /Documento` (foto do documento)

Mudam o cabeçalho `content-type` da resposta de sucesso, o novo cabeçalho `X-Content-Type-Options: nosniff` e
a resposta quando não há foto. Rota, autenticação por query (`Authorization`), parâmetro `Documento` e corpo
binário continuam iguais. **Não depende de `PORTARIA_IMG_TRATAR`**: a leitura correta vale sempre, inclusive
para fotos WebP gravadas por outros caminhos e para depois de um rollback.

## Entrada (sem mudança)

`GET /Documento?Documento=<doc>&Authorization=<token>` → `Sc_Ger_S_Portaria_Doc_Entrada(@V_Documento)`
(`manbrape_pro`), que devolve `Descricao, Id_TpArquivo, TpArq, TpAcao, Conteudo` da foto mais recente.

## Regra do rótulo (`tipoDoConteudo(bytes, tpArq)`)

Função pura, a mesma no legado e na reescrita. A primeira regra que casar decide.

1. **Formato pelos bytes**: a mesma detecção do envio
   ([`regra-imagem-erp.md` §3](regra-imagem-erp.md#3-detecção-do-formato-formatoimagemdetectar), mínimo de 12
   bytes):

   | Formato | `content-type` |
   |---|---|
   | JPEG | `image/jpeg` |
   | PNG | `image/png` |
   | WebP | `image/webp` |
   | GIF | `image/gif` |
   | BMP | `image/bmp` |
   | TIFF | `image/tiff` |
   | HEIF | `image/heif` |
   | AVIF | `image/avif` |

2. **Extensão** (`TpArq` normalizado: `String(tpArq ?? "")`, sem espaços nas pontas, sem `.`, minúsculas):
   `jpg`/`jpeg` → `image/jpeg`, `png` → `image/png`, `gif` → `image/gif`, `webp` → `image/webp`,
   `bmp` → `image/bmp`, `pdf` → `application/pdf`.

3. **Padrão**: `image/jpeg`.

Usar a mesma detecção do envio garante que o que foi gravado como WebP seja servido como WebP. A extensão
cobre conteúdos curtos e os não imagem (PDF).

## Respostas

| Situação | Antes (legado) | Depois |
|---|---|---|
| Foto encontrada | `200`, `content-type: image/jpg`, bytes | `200`, `content-type` pela regra, `X-Content-Type-Options: nosniff`, mesmos bytes |
| Zero linhas | **sem resposta** (R-10) | `404` `{"Mensagem":"Documento não encontrado"}` |
| `Conteudo` nulo ou 0 bytes | `200` com corpo vazio, ou erro | `404` `{"Mensagem":"Documento não encontrado"}` |
| Autorização inválida | `203` + erro interno (R-05) | **sem mudança** nesta entrega |
| Erro da procedure | `404 {"Mensagem": ...}` | sem mudança |

## Tabela de casos (oráculo dos testes)

Conteúdos de teste fictícios (só o cabeçalho de cada formato), em base64:

| Id | Conteúdo (base64, bytes) | `TpArq` | Esperado |
|---|---|---|---|
| C01 | `UklGRhoAAABXRUJQVlA4IA==` (WebP, 16) | `WEBP` | `image/webp` |
| C02 | `UklGRhoAAABXRUJQVlA4IA==` | `JPG` | `image/webp` (bytes vencem) |
| C03 | `UklGRhoAAABXRUJQVlA4IA==` | `null` / ausente | `image/webp` |
| C04 | `/9j/4AAQSkZJRgAB` (JPEG, 12) | `JPG` | `image/jpeg` |
| C05 | `/9j/4AAQSkZJRgAB` | `WEBP` | `image/jpeg` (bytes vencem) |
| C06 | `iVBORw0KGgoAAAAN` (PNG, 12) | `JPG` | `image/png` |
| C07 | `R0lGODlhAQABAAAA` (GIF, 12) | `''` | `image/gif` |
| C08 | `Qk0AAAAAAAAAAAAAAAAoAAAA` (BMP, 18, cabeçalho 40) | `''` | `image/bmp` |
| C09 | `Qk0AAAAAAAAAAAAAAAApAAAA` (`BM`, cabeçalho 41) | `''` | `image/jpeg` (não é BMP) |
| C10 | `SUkqAAAAAAAAAAAA` (TIFF, 12) | `''` | `image/tiff` |
| C11 | `AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWlj` (HEIC, 24) | `''` | `image/heif` |
| C12 | `AAAAGGZ0eXBhdmlmAAAAAG1pZjFhdmlm` (AVIF, 24) | `''` | `image/avif` |
| C13 | `AAAAGGZ0eXBpc29tAAAAAGlzb21pc28y` (MP4, 24) | `''` | `image/jpeg` (vídeo não é imagem) |
| C14 | `UklGRiQAAABXQVZFZm10IA==` (`RIFF…WAVE`, 16) | `''` | `image/jpeg` |
| C15 | `UklGRhoAAABXRUI=` (`RIFF…WEB`, 11) | `''` | `image/jpeg` (menos de 12 bytes) |
| C16 | `UklGRhoAAABXRUI=` | `webp` | `image/webp` (extensão) |
| C17 | `AAECAwQFBgcICQoL` (desconhecido, 12) | ` .Webp ` | `image/webp` (normalização) |
| C18 | `AAECAwQFBgcICQoL` | `PNG` | `image/png` |
| C19 | `JVBERi0xLjcNCiWA` (PDF, 12) | `PDF` | `application/pdf` |
| C20 | `AAECAwQFBgcICQoL` | `null` | `image/jpeg` (padrão) |
| C21 | `AAECAwQFBgcICQoL` | `XYZ` | `image/jpeg` |
| C22 | `/9j/4AAQ` (JPEG curto, 6; fixture atual do harness) | `JPG` | `image/jpeg` (pela extensão) |
| C23 | `iVBORw0K` (PNG curto, 6; fixture atual) | `PNG` | `image/png` (pela extensão) |
| C24 | zero linhas | — | `404` `{"Mensagem":"Documento não encontrado"}` |
| C25 | `Conteudo` nulo | `JPG` | `404` idem |
| C26 | `Conteudo` com 0 bytes | `JPG` | `404` idem |

Em todos os casos `200`, a resposta traz `X-Content-Type-Options: nosniff`.

Técnicas usadas: partição de equivalência (um representante por formato), valor-limite (11 × 12 bytes: C15;
cabeçalho BMP válido × inválido: C08, C09), tabela de decisão (bytes × extensão: C02, C05, C06, C16, C18, C20)
e entradas hostis (caixa, ponto e espaços: C17; `RIFF` e `ftyp` de outros formatos: C13, C14).
