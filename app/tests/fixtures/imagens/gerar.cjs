/**
 * Spec 002, T003: imagens de teste geradas por código (determinísticas, sem foto de pessoa nem documento).
 * Ficam em memória (não há binário versionado). `node gerar.cjs <pasta>` grava os arquivos para inspeção.
 *
 * | Função | O que prova |
 * |---|---|
 * | fotoDoApp | JPEG 1200×1600 q90 com gradiente e textura, como o app novo envia: vira WebP menor |
 * | fotoDeitada | JPEG 1600×1200 com EXIF orientação 6: gravada em pé (1200×1600) |
 * | fotoComGps | JPEG com EXIF de GPS: a saída sai sem EXIF |
 * | pngComAlfa | PNG com transparência: não ganha fundo preto |
 * | pequenaJpeg | JPEG 64×48 pequeno: decisão em rodada 0 |
 * | jpegTruncado | cabeçalho JPEG válido com o corpo cortado: ilegível |
 * | pngGrandeDemais | só o cabeçalho de um PNG 10001×10000 (> 100 MP): grande demais |
 */
const path = require("node:path");
const zlib = require("node:zlib");

const sharp = require(path.resolve(__dirname, "..", "..", "..", "..", "node_modules", "sharp"));

/** Pixels RGB determinísticos: gradiente suave + textura senoidal + ruído de LCG com semente fixa. */
function pixels(largura, altura, semente = 12345) {
  const dados = Buffer.alloc(largura * altura * 3);
  let s = semente >>> 0;
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const ruido = (s >>> 24) % 24;
      const i = (y * largura + x) * 3;
      const onda = Math.sin(x / 23) * 30 + Math.cos(y / 17) * 30;
      dados[i] = (60 + (x * 120) / largura + onda + ruido) & 0xff;
      dados[i + 1] = (80 + (y * 100) / altura + ruido) & 0xff;
      dados[i + 2] = (150 - onda / 2 + ruido) & 0xff;
    }
  }
  return dados;
}

function rgb(largura, altura, semente) {
  return sharp(pixels(largura, altura, semente), { raw: { width: largura, height: altura, channels: 3 } });
}

const fotoDoApp = () => rgb(1200, 1600).jpeg({ quality: 90 }).toBuffer();
const fotoDeitada = () => rgb(1600, 1200).withMetadata({ orientation: 6 }).jpeg({ quality: 90 }).toBuffer();
const fotoComGps = () =>
  rgb(800, 600)
    .withExif({
      IFD3: {
        GPSLatitudeRef: "S",
        GPSLatitude: "23/1 32/1 0/1",
        GPSLongitudeRef: "W",
        GPSLongitude: "46/1 38/1 0/1",
      },
    })
    .jpeg({ quality: 90 })
    .toBuffer();
const pequenaJpeg = () => rgb(64, 48).jpeg({ quality: 90 }).toBuffer();

function pngComAlfa() {
  const largura = 400;
  const altura = 300;
  const dados = Buffer.alloc(largura * altura * 4);
  for (let i = 0; i < largura * altura; i++) {
    const x = i % largura;
    dados[i * 4] = 200;
    dados[i * 4 + 1] = 40;
    dados[i * 4 + 2] = 40;
    dados[i * 4 + 3] = x < largura / 2 ? 0 : 255; // metade esquerda transparente
  }
  return sharp(dados, { raw: { width: largura, height: altura, channels: 4 } })
    .png()
    .toBuffer();
}

async function jpegTruncado() {
  const inteiro = await fotoDoApp();
  return inteiro.subarray(0, Math.floor(inteiro.length / 3));
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) {
    let c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunkPng(tipo, dados) {
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(dados.length);
  const corpo = Buffer.concat([Buffer.from(tipo, "latin1"), dados]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo));
  return Buffer.concat([tamanho, corpo, crc]);
}

/** PNG só com cabeçalho declarando largura × altura (o limite de pixels é checado antes de decodificar). */
function pngDeclarado(largura, altura) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0);
  ihdr.writeUInt32BE(altura, 4);
  ihdr[8] = 8; // profundidade
  ihdr[9] = 0; // tons de cinza
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunkPng("IHDR", ihdr),
    chunkPng("IDAT", zlib.deflateSync(Buffer.alloc(16))),
    chunkPng("IEND", Buffer.alloc(0)),
  ]);
}

const pngGrandeDemais = async () => pngDeclarado(10001, 10000);

module.exports = {
  fotoComGps,
  fotoDeitada,
  fotoDoApp,
  jpegTruncado,
  pequenaJpeg,
  pngComAlfa,
  pngGrandeDemais,
  sharp,
};

if (require.main === module) {
  const fs = require("node:fs");
  const destino = process.argv[2];
  if (!destino) {
    console.error("uso: node gerar.cjs <pasta>");
    process.exit(2);
  }
  fs.mkdirSync(destino, { recursive: true });
  const extensoes = { pngComAlfa: "png", pngGrandeDemais: "png" };
  (async () => {
    for (const nome of Object.keys(module.exports).filter((n) => n !== "sharp")) {
      const bytes = await module.exports[nome]();
      const arquivo = path.join(destino, `${nome}.${extensoes[nome] ?? "jpg"}`);
      fs.writeFileSync(arquivo, bytes);
      console.log(`${arquivo} ${bytes.length} bytes`);
    }
  })();
}
