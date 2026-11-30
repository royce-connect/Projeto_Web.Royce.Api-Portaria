"use strict";
/**
 * Formato da imagem pelos primeiros bytes. Port de `FormatoImagem.Detectar` do Ace4Storage
 * (Ace4.Arquivos.Web/Servicos/FormatoImagem.cs, 9de9cfb), que segue a regra do ERP.
 * Contrato: specs/002-formato-webp/contracts/regra-imagem-erp.md §3 e get-documento.md.
 * O nome do arquivo, o TpArq e a Descricao enviados pelo app não valem: podem estar errados.
 */

const MARCAS_HEIF = ["heic", "heix", "hevc", "hevx", "heim", "heis"];
const MARCAS_AVIF = ["avif", "avis"];
const MARCAS_GENERICAS_HEIF = ["mif1", "msf1"];
// A caixa ftyp de uma foto tem poucas marcas; não vale ler além disso
const LIMITE_CAIXA_FTYP = 64;
const CABECALHOS_BMP = [12, 16, 40, 52, 56, 64, 108, 124];

const TIPO_POR_FORMATO = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  tiff: "image/tiff",
  heif: "image/heif",
  avif: "image/avif",
};

const TIPO_POR_EXTENSAO = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  pdf: "application/pdf",
};

function comeca(bytes, posicao, assinatura) {
  if (bytes.length < posicao + assinatura.length) return false;
  for (let i = 0; i < assinatura.length; i++) {
    if (bytes[posicao + i] !== assinatura[i]) return false;
  }
  return true;
}

function texto(bytes, posicao, tamanho) {
  return bytes.length < posicao + tamanho ? "" : bytes.toString("latin1", posicao, posicao + tamanho);
}

function detectarIsoBmff(bytes) {
  const principal = texto(bytes, 8, 4);
  if (MARCAS_AVIF.includes(principal)) return "avif";
  if (MARCAS_HEIF.includes(principal)) return "heif";

  // Marca principal genérica (mif1/msf1): decide pelas marcas compatíveis
  const tamanhoCaixa = bytes.readInt32BE(0);
  const fim = Math.min(tamanhoCaixa, LIMITE_CAIXA_FTYP, bytes.length);
  let temHeif = MARCAS_GENERICAS_HEIF.includes(principal);

  // 8..11 marca principal, 12..15 versão, 16.. marcas compatíveis
  for (let i = 16; i + 4 <= fim; i += 4) {
    const marca = texto(bytes, i, 4);
    if (MARCAS_AVIF.includes(marca)) return "avif";
    if (MARCAS_HEIF.includes(marca) || MARCAS_GENERICAS_HEIF.includes(marca)) temHeif = true;
  }

  // Outros ftyp (MP4, MOV, 3GP) são vídeo: não são imagem
  return temHeif ? "heif" : "desconhecido";
}

/**
 * @param {Buffer|null|undefined} bytes
 * @returns {"jpeg"|"png"|"webp"|"gif"|"bmp"|"tiff"|"heif"|"avif"|"desconhecido"}
 */
function detectarFormato(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return "desconhecido";

  if (comeca(bytes, 0, [0xff, 0xd8, 0xff])) return "jpeg";
  if (comeca(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (texto(bytes, 0, 4) === "RIFF" && texto(bytes, 8, 4) === "WEBP") return "webp";

  const inicio = texto(bytes, 0, 6);
  if (inicio === "GIF87a" || inicio === "GIF89a") return "gif";

  if (comeca(bytes, 0, [0x49, 0x49, 0x2a, 0x00]) || comeca(bytes, 0, [0x4d, 0x4d, 0x00, 0x2a])) return "tiff";

  if (texto(bytes, 4, 4) === "ftyp") return detectarIsoBmff(bytes);

  // BM por último: são só 2 bytes, então confere também o tamanho de cabeçalho conhecido
  if (bytes[0] === 0x42 && bytes[1] === 0x4d && bytes.length >= 18 && CABECALHOS_BMP.includes(bytes.readInt32LE(14)))
    return "bmp";

  return "desconhecido";
}

/** Formatos que o ACE4 abre: jpg, jpeg, png e webp. */
function ehReconhecidoPeloAce4(formato) {
  return formato === "jpeg" || formato === "png" || formato === "webp";
}

/** Extensão gravada para o formato real (jpeg → jpg); vazia para os demais. */
function extensao(formato) {
  switch (formato) {
    case "jpeg":
      return "jpg";
    case "png":
      return "png";
    case "webp":
      return "webp";
    default:
      return "";
  }
}

/**
 * Content-type da foto lida: formato pelos bytes, senão a extensão gravada (TpArq), senão image/jpeg.
 * @param {Buffer|null|undefined} bytes
 * @param {unknown} tpArq
 */
function tipoDoConteudo(bytes, tpArq) {
  const pelosBytes = TIPO_POR_FORMATO[detectarFormato(bytes)];
  if (pelosBytes) return pelosBytes;

  const ext = String(tpArq ?? "")
    .trim()
    .replace(/\./g, "")
    .toLowerCase();
  return Object.hasOwn(TIPO_POR_EXTENSAO, ext) ? TIPO_POR_EXTENSAO[ext] : "image/jpeg";
}

module.exports = { detectarFormato, ehReconhecidoPeloAce4, extensao, tipoDoConteudo };
