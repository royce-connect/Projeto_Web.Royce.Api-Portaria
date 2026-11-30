"use strict";
/**
 * Fronteira de I/O do tratamento de imagem: decodifica e codifica com `sharp` (libvips + libwebp).
 * Equivale ao NormalizadorImagem do Ace4Storage (SkiaSharp). Os bytes não saem idênticos aos do Storage,
 * mas as decisões são da regra pura (regra.js). Mapeamento: specs/002-formato-webp/research.md W-06.
 */
const sharp = require("sharp");

const MENSAGEM_ILEGIVEL = "Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra.";
const MENSAGEM_GRANDE_DEMAIS = "Esta imagem é grande demais. Escolha uma foto menor.";

// Evita estourar a memória com uma imagem pequena em bytes e enorme em pixels (NormalizadorImagem.LimitePixels)
const LIMITE_PIXELS = 100000000;

/** Erro com texto para o operador (MensagemUsuarioException do Storage). */
class ErroImagem extends Error {}

function temAlfaParcial(dados, canais) {
  if (canais !== 4 && canais !== 2) return false;
  for (let i = canais - 1; i < dados.length; i += canais) if (dados[i] !== 255) return true;
  return false;
}

/**
 * Decodifica a original UMA vez, já em pé (orientação EXIF aplicada, inclusive no PNG).
 * @returns {Promise<{largura:number, altura:number, emPe:boolean, temTransparencia:boolean,
 *   codificar:(p:{largura:number, altura:number, formato:string, qualidade:number}) => Promise<Buffer>}>}
 */
async function decodificarEmPe(bytes) {
  let orientacao;
  let dados;
  let info;
  try {
    orientacao = (await sharp(bytes, { limitInputPixels: LIMITE_PIXELS }).metadata()).orientation;
    ({ data: dados, info } = await sharp(bytes, { limitInputPixels: LIMITE_PIXELS })
      .rotate()
      .raw()
      .toBuffer({ resolveWithObject: true }));
  } catch (e) {
    if (/pixel limit/i.test(String(e && e.message))) throw new ErroImagem(MENSAGEM_GRANDE_DEMAIS);
    // JPEG, PNG e WebP que não decodificam estão corrompidos
    throw new ErroImagem(MENSAGEM_ILEGIVEL);
  }

  const raw = { width: info.width, height: info.height, channels: info.channels };

  /** Redesenha a ORIGINAL em pé na dimensão pedida e codifica (cada tentativa parte dela). */
  async function codificar({ largura, altura, formato, qualidade }) {
    const imagem = sharp(dados, { raw }).resize(largura, altura, { fit: "fill", kernel: "linear" });
    // JPEG não tem alfa: compõe sobre fundo branco (senão a transparência vira preto)
    if (formato === "jpeg") return imagem.flatten({ background: "#ffffff" }).jpeg({ quality: qualidade }).toBuffer();
    if (formato === "png") return imagem.png().toBuffer();
    if (formato === "webp") return imagem.webp({ quality: qualidade }).toBuffer();
    throw new Error(`motorSharp: formato de destino desconhecido: ${formato}`);
  }

  return {
    largura: info.width,
    altura: info.height,
    // Em pé no arquivo = nenhum giro aplicado (orientação ausente, 1 ou fora de 2..8)
    emPe: !(orientacao >= 2 && orientacao <= 8),
    temTransparencia: temAlfaParcial(dados, info.channels),
    codificar,
  };
}

module.exports = { ErroImagem, MENSAGEM_GRANDE_DEMAIS, MENSAGEM_ILEGIVEL, decodificarEmPe };
