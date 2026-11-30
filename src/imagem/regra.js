"use strict";
/**
 * Regra de imagem do ERP (`ImgAdequarAoPadrao`, FuncaoImgSkia.pas), na forma portada pelo Ace4Storage em
 * `TratamentoImagem.Adequar` (Ace4.Arquivos.Web/Servicos/TratamentoImagem.cs, 9de9cfb).
 *
 * Função pura: o codificador é injetado (`codificar`), então as DECISÕES são testadas sem codificador real.
 * A ORDEM dos passos faz parte da regra: specs/002-formato-webp/contracts/regra-imagem-erp.md §4.
 */

const FATOR_REDUCAO = 0.85;
const PASSO_QUALIDADE = 5;
// Sem DimMinReducao, a redução para depois desse número de rodadas
const RODADAS_SEM_PISO = 4;
// Segurança contra laço infinito
const RODADAS_MAXIMAS = 30;
const QUALIDADE_SEM_PERDA = 100;

/** `Math.Round` do .NET (MidpointRounding.ToEven): meio para o par. `Math.round` do JS não serve. */
function arredondar(valor) {
  const piso = Math.floor(valor);
  const resto = valor - piso;
  if (resto > 0.5) return piso + 1;
  if (resto < 0.5) return piso;
  return piso % 2 === 0 ? piso : piso + 1;
}

/** Texto do ERP (Lib_ArquivoVisual) para a imagem que não coube, com o tamanho arredondado para cima. */
function mensagemBloqueio(menorBytes, limiteKB) {
  return (
    `Não é possível incluir: A imagem ficou com ${Math.ceil(menorBytes / 1024)} KB e o limite é ${limiteKB} KB. ` +
    "Entre em contato com o suporte para revisar o padrão de imagens."
  );
}

/** De QualidadeMax até QualidadeMin, de 5 em 5 (o mínimo sempre é tentado). PNG não tem qualidade. */
function qualidades(formato, padrao) {
  if (formato === "png") return [QUALIDADE_SEM_PERDA];
  const lista = [];
  for (let q = padrao.qualidadeMax; q > padrao.qualidadeMin; q -= PASSO_QUALIDADE) lista.push(q);
  lista.push(padrao.qualidadeMin);
  return lista;
}

/** Formato de origem quando é um que o ACE4 abre; null nos demais. */
function formatoOrigem(formato) {
  return formato === "jpeg" || formato === "png" || formato === "webp" ? formato : null;
}

function formatoDestino(formato, padrao, temTransparencia) {
  if (padrao.converteWebp) return "webp";
  const origem = formatoOrigem(formato);
  if (origem) return origem;
  if (formato === "gif" || formato === "bmp") return "png";
  // HEIC, AVIF, TIFF: JPG, ou PNG quando há transparência
  return temTransparencia ? "png" : "jpeg";
}

function extensaoDoFormato(formato) {
  if (formato === "jpeg") return "jpg";
  if (formato === "png") return "png";
  return "webp";
}

function resultadoOriginal(imagem, rodadas) {
  return {
    tipo: "original",
    conteudo: imagem.bytes,
    // Extensão do formato real, como o ERP: foto.jpeg mantida é gravada como jpg
    extensao: extensaoDoFormato(imagem.formato),
    formato: imagem.formato,
    largura: imagem.largura,
    altura: imagem.altura,
    rodadas,
  };
}

/**
 * @param {{largura:number, altura:number, bytes:Buffer, formato:string, emPe:boolean, temTransparencia?:boolean}} imagem
 *   a original já decodificada em pé (dimensões em pé) e os bytes recebidos
 * @param {{converteWebp:boolean, qualidadeMin:number, qualidadeMax:number, tamMaxKB:number, dimMinReducao:number, dimMax:number}} padrao
 * @param {(p:{largura:number, altura:number, formato:string, qualidade:number}) => Promise<Buffer>} codificar
 *   redesenha a ORIGINAL na dimensão pedida e codifica (fronteira: sharp em produção, falso nos testes)
 */
async function adequarAoPadrao(imagem, padrao, codificar) {
  const limiteBytes = padrao.tamMaxKB * 1024;
  const maiorLado = Math.max(imagem.largura, imagem.altura);

  // ---------- a original serve? Mesmo servindo, as tentativas rodam: ela só fica se for <= ao resultado ----------
  // (na portaria não há giro nem recorte: "sem ajuste" é sempre verdadeiro)
  const originalServe =
    formatoOrigem(imagem.formato) !== null &&
    imagem.emPe === true &&
    maiorLado <= padrao.dimMax &&
    imagem.bytes.length <= limiteBytes;

  // ---------- formato de destino e alternativo (converter só se compensar) ----------
  const destino = formatoDestino(imagem.formato, padrao, imagem.temTransparencia === true);
  let alternativo = formatoOrigem(imagem.formato);
  if (alternativo === destino) alternativo = null;

  // ---------- dimensão inicial: maior lado até DimMax, nunca amplia ----------
  const escala = Math.min(1, padrao.dimMax / maiorLado);
  const larguraInicial = Math.max(1, arredondar(imagem.largura * escala));
  const alturaInicial = Math.max(1, arredondar(imagem.altura * escala));

  let menorTamanho = Number.POSITIVE_INFINITY;
  const rodadas = [];

  // ---------- rodadas: dimensão × 0,85ⁿ, sempre a partir da original ----------
  for (let rodada = 0; rodada <= RODADAS_MAXIMAS; rodada++) {
    const fator = FATOR_REDUCAO ** rodada;
    const largura = arredondar(larguraInicial * fator);
    const altura = arredondar(alturaInicial * fator);

    if (rodada > 0) {
      const abaixoDoPiso = padrao.dimMinReducao > 0 && Math.max(largura, altura) < padrao.dimMinReducao;
      const semPisoEsgotou = padrao.dimMinReducao === 0 && rodada > RODADAS_SEM_PISO;
      if (abaixoDoPiso || semPisoEsgotou || largura < 1 || altura < 1) break;
    }
    rodadas.push(rodada);

    const codificarEm = (formato, qualidade) =>
      codificar({
        largura,
        altura,
        formato,
        qualidade: formato === "png" ? QUALIDADE_SEM_PERDA : qualidade,
      });

    // Otimização do Storage (research R2): se nem a mínima cabe, a rodada não tem solução. Mesma decisão do ERP
    const naMinima = await codificarEm(destino, padrao.qualidadeMin);
    if (naMinima.length > limiteBytes) {
      menorTamanho = Math.min(menorTamanho, naMinima.length);
      continue;
    }

    for (const qualidade of qualidades(destino, padrao)) {
      let codificada = await codificarEm(destino, qualidade);
      menorTamanho = Math.min(menorTamanho, codificada.length);
      if (codificada.length > limiteBytes) continue;

      // ---------- coube: fica com o menor entre destino e formato de origem ----------
      let formatoFinal = destino;
      if (alternativo) {
        const naOrigem = await codificarEm(alternativo, qualidade);
        if (naOrigem.length < codificada.length) {
          codificada = naOrigem;
          formatoFinal = alternativo;
        }
      }

      // ---------- a original serve e não é maior: fica a original, sem recompressão ----------
      if (originalServe && imagem.bytes.length <= codificada.length) return resultadoOriginal(imagem, rodadas);

      return {
        tipo: "tratado",
        conteudo: codificada,
        extensao: extensaoDoFormato(formatoFinal),
        formato: formatoFinal,
        largura,
        altura,
        qualidade: formatoFinal === "png" ? QUALIDADE_SEM_PERDA : qualidade,
        rodada,
        rodadas,
      };
    }
  }

  // ---------- nenhuma tentativa coube: a original, se servir; senão bloqueia ----------
  if (originalServe) return resultadoOriginal(imagem, rodadas);

  return {
    tipo: "bloqueado",
    menorTamanhoBytes: menorTamanho,
    mensagem: mensagemBloqueio(menorTamanho, padrao.tamMaxKB),
    rodadas,
  };
}

module.exports = { adequarAoPadrao, arredondar, formatoDestino, mensagemBloqueio, qualidades };
