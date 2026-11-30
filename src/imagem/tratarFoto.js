"use strict";
/**
 * Envio tratado da foto do documento (spec 002, contracts/post-inserirdocumento.md, passos 2 a 8), na ordem
 * do UploadController do Ace4Storage: documento → base64 → tamanho → formato real → formatos aceitos →
 * decodificar em pé → regra do ERP → campos da procedure.
 */
const { performance } = require("node:perf_hooks");

const { decodificaBase64Estrito, montaDescricao, validaDocumento } = require("./entrada");
const { detectarFormato, ehReconhecidoPeloAce4, extensao } = require("./formato");
const { adequarAoPadrao } = require("./regra");

// O motor (sharp, nativo) só é carregado quando o tratamento roda: se o binário faltar na plataforma, a API
// continua subindo e, com o tratamento desligado, funciona como antes (revisão QA, achado 1).
const motor = () => require("./motorSharp");
const MENSAGEM_ILEGIVEL = "Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra.";

const LIMITE_BYTES = 30 * 1024 * 1024; // UploadController.LimiteBytes
const MENSAGEM_LIMITE = "O arquivo passa de 30 MB. Escolha um arquivo menor.";
const MENSAGEM_HEIC = "O sistema Ace4 não aceita o formato HEIC. Tire a foto de novo ou escolha outra imagem.";
const FORMATOS_ACEITOS = "JPG, JPEG, PNG, WEBP";
const EXTENSAO_DO_CONTEUDO = { gif: "gif", bmp: "bmp", tiff: "tif", heif: "heic", avif: "avif" };

/**
 * @param {{Documento?:unknown, Arquivo_64?:unknown}} corpo
 * @param {ReturnType<import("./padrao").interpretarPadrao>} padrao
 * @returns {Promise<{ok:true, documento:string, descricao:string, tpArq:string, conteudo:Buffer, log:object}
 *   | {ok:false, mensagem:string, log:object}>}
 */
async function tratarFoto(corpo, padrao) {
  const inicio = performance.now();
  // Log sem dado pessoal: nunca o documento, o conteúdo ou metadados (GPS/data)
  const log = { evento: "portaria.foto" };
  const fim = (resultado) => {
    log.ms = Math.round(performance.now() - inicio);
    return resultado;
  };
  const recusa = (mensagem, motivo) => {
    log.resultado = "recusado";
    log.motivo = motivo;
    return fim({ ok: false, mensagem, log });
  };

  // 2) documento
  const doc = validaDocumento(corpo.Documento);
  if ("erro" in doc) return recusa(doc.erro, "documento");

  // 3) base64 estrito
  const bytes = decodificaBase64Estrito(corpo.Arquivo_64);
  if (bytes === null) return recusa(MENSAGEM_ILEGIVEL, "base64");
  log.bytesEntrada = bytes.length;

  // 4) tamanho
  if (bytes.length > LIMITE_BYTES) return recusa(MENSAGEM_LIMITE, "tamanho");

  // 5) formato real pelos bytes (TpArq e Descricao do app não valem)
  const formato = detectarFormato(bytes);
  log.formatoEntrada = formato;
  if (formato === "desconhecido") return recusa(MENSAGEM_ILEGIVEL, "formato");

  // 6) só JPEG, PNG e WebP na portaria
  if (formato === "heif") return recusa(MENSAGEM_HEIC, "heic");
  if (!ehReconhecidoPeloAce4(formato)) {
    const ext = EXTENSAO_DO_CONTEUDO[formato];
    return recusa(`Este tipo de arquivo não é aceito aqui: .${ext}. Escolha um arquivo em: ${FORMATOS_ACEITOS}.`, "tipo");
  }

  // 7) decodifica uma vez, em pé, e aplica a regra do ERP
  const { ErroImagem, decodificarEmPe } = motor(); // lança se o sharp não carregar: falha técnica no chamador
  let decodificada;
  try {
    decodificada = await decodificarEmPe(bytes);
  } catch (e) {
    if (e instanceof ErroImagem) return recusa(e.message, "decodificacao");
    throw e;
  }
  log.larguraEntrada = decodificada.largura;
  log.alturaEntrada = decodificada.altura;

  const resultado = await adequarAoPadrao(
    {
      largura: decodificada.largura,
      altura: decodificada.altura,
      bytes,
      formato,
      emPe: decodificada.emPe,
      temTransparencia: decodificada.temTransparencia,
    },
    padrao,
    decodificada.codificar,
  );
  log.rodadas = resultado.rodadas.length;

  if (resultado.tipo === "bloqueado") {
    log.resultado = "bloqueado";
    log.menorBytes = resultado.menorTamanhoBytes;
    return fim({ ok: false, mensagem: resultado.mensagem, log });
  }

  // 8) campos da procedure, do formato gravado
  log.resultado = resultado.tipo;
  log.formatoSaida = resultado.extensao;
  log.largura = resultado.largura;
  log.altura = resultado.altura;
  if (resultado.tipo === "tratado") {
    log.qualidade = resultado.qualidade;
    log.rodada = resultado.rodada;
  }
  log.bytesSaida = resultado.conteudo.length;

  return fim({
    ok: true,
    documento: doc.documento,
    descricao: montaDescricao(doc.documento, resultado.extensao || extensao(formato)),
    tpArq: resultado.extensao,
    conteudo: resultado.conteudo,
    log,
  });
}

module.exports = { tratarFoto };
