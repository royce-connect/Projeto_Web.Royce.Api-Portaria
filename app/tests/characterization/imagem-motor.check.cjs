/**
 * Spec 002, T014: motor com `sharp` REAL + orquestração do envio (tratarFoto), com imagens geradas por código.
 * Oráculo: specs/002-formato-webp/contracts/post-inserirdocumento.md (passos 2 a 8) e regra-imagem-erp.md.
 * Sem `sharp` carregável, os testes são PULADOS com aviso explícito (nunca passam em silêncio).
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const RAIZ = path.resolve(__dirname, "..", "..", "..");

let carregado = null;
let motivo = "";
try {
  carregado = {
    gerar: require(path.join(RAIZ, "app", "tests", "fixtures", "imagens", "gerar.cjs")),
    tratarFoto: require(path.join(RAIZ, "src", "imagem", "tratarFoto.js")).tratarFoto,
  };
} catch (e) {
  motivo = e.message.split("\n")[0];
  if (/sharp/i.test(motivo)) console.warn(`⚠ imagem-motor: sharp indisponível, testes pulados: ${motivo}`);
}
// Módulo do projeto ausente é vermelho (TDD), não "pulado"
if (!carregado && !/sharp/i.test(motivo)) throw new Error(motivo);
const pular = carregado ? false : `sharp indisponível: ${motivo}`;

const PADRAO = Object.freeze({
  tratar: true,
  converteWebp: true,
  qualidadeMin: 70,
  qualidadeMax: 80,
  tamMaxKB: 350,
  dimMinReducao: 600,
  dimMax: 2000,
});

const ILEGIVEL = "Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra.";

async function enviar(bytesOuTexto, extra = {}, padrao = PADRAO) {
  const Arquivo_64 = Buffer.isBuffer(bytesOuTexto) ? bytesOuTexto.toString("base64") : bytesOuTexto;
  return carregado.tratarFoto({ Documento: "12345678900", Arquivo_64, ...extra }, padrao);
}

async function meta(bytes) {
  return carregado.gerar.sharp(bytes).metadata();
}

test("foto_do_app_vira_webp_menor_e_dentro_do_limite", { skip: pular }, async () => {
  const jpeg = await carregado.gerar.fotoDoApp();
  const r = await enviar(jpeg);
  assert.equal(r.ok, true, r.mensagem);
  assert.equal(r.tpArq, "webp");
  assert.equal(r.descricao, "12345678900.webp");
  assert.equal(r.documento, "12345678900");
  assert.equal(r.conteudo.toString("latin1", 0, 4), "RIFF");
  assert.equal(r.conteudo.toString("latin1", 8, 12), "WEBP");
  assert.ok(r.conteudo.length <= 350 * 1024, `tamanho ${r.conteudo.length}`);
  assert.ok(r.conteudo.length < jpeg.length);
  const m = await meta(r.conteudo);
  assert.deepEqual([m.format, m.width, m.height], ["webp", 1200, 1600]);
  assert.equal(r.log.resultado, "tratado");
  assert.deepEqual([r.log.qualidade, r.log.rodada], [80, 0]);
});

test("foto_deitada_e_gravada_em_pe", { skip: pular }, async () => {
  const r = await enviar(await carregado.gerar.fotoDeitada());
  assert.equal(r.ok, true, r.mensagem);
  const m = await meta(r.conteudo);
  assert.deepEqual([m.width, m.height], [1200, 1600]);
  assert.equal(m.orientation, undefined);
});

test("gps_do_exif_nao_chega_na_saida_nem_no_log", { skip: pular }, async () => {
  const entrada = await carregado.gerar.fotoComGps();
  assert.ok((await meta(entrada)).exif, "a fixture precisa ter EXIF");
  const r = await enviar(entrada);
  assert.equal(r.ok, true, r.mensagem);
  if (r.tpArq !== "jpg") assert.equal((await meta(r.conteudo)).exif, undefined);
  else assert.fail("a fixture com GPS deveria ser tratada (não original)");
  assert.doesNotMatch(JSON.stringify(r.log), /gps|lat|lng|12345678900/i);
});

test("png_com_alfa_mantem_a_transparencia", { skip: pular }, async () => {
  const r = await enviar(await carregado.gerar.pngComAlfa());
  assert.equal(r.ok, true, r.mensagem);
  const s = await carregado.gerar.sharp(r.conteudo).stats();
  assert.equal(s.isOpaque, false);
});

test("jpeg_pequeno_tem_decisao_valida_e_bytes_coerentes", { skip: pular }, async () => {
  const jpeg = await carregado.gerar.pequenaJpeg();
  const r = await enviar(jpeg);
  assert.equal(r.ok, true, r.mensagem);
  if (r.log.resultado === "original") {
    assert.equal(r.tpArq, "jpg");
    assert.ok(r.conteudo.equals(jpeg), "original = bytes idênticos aos enviados");
  } else {
    assert.ok(r.conteudo.length < jpeg.length, "tratado só fica se for menor que a original");
  }
});

test("jpeg_com_corpo_cortado_e_recusado_como_ilegivel", { skip: pular }, async () => {
  const r = await enviar(await carregado.gerar.jpegTruncado());
  assert.deepEqual([r.ok, r.mensagem], [false, ILEGIVEL]);
});

test("imagem_acima_de_100_megapixels_e_recusada", { skip: pular }, async () => {
  const r = await enviar(await carregado.gerar.pngGrandeDemais());
  assert.deepEqual([r.ok, r.mensagem], [false, "Esta imagem é grande demais. Escolha uma foto menor."]);
});

test("conteudo_que_nao_e_imagem_e_recusado_como_ilegivel", { skip: pular }, async () => {
  const r = await enviar(Buffer.from("%PDF-1.7\n%conteudo de pdf qualquer\n"));
  assert.deepEqual([r.ok, r.mensagem], [false, ILEGIVEL]);
});

test("heic_tem_mensagem_propria", { skip: pular }, async () => {
  const r = await enviar(Buffer.from("AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWlj", "base64"));
  assert.deepEqual(
    [r.ok, r.mensagem],
    [false, "O sistema Ace4 não aceita o formato HEIC. Tire a foto de novo ou escolha outra imagem."],
  );
});

test("gif_nao_e_aceito_na_portaria", { skip: pular }, async () => {
  const r = await enviar(Buffer.from("R0lGODlhAQABAAAA", "base64"));
  assert.deepEqual(
    [r.ok, r.mensagem],
    [false, "Este tipo de arquivo não é aceito aqui: .gif. Escolha um arquivo em: JPG, JPEG, PNG, WEBP."],
  );
});

test("base64_invalido_e_recusado_antes_de_decodificar", { skip: pular }, async () => {
  const r = await enviar("/9j/4AAQ$$$$");
  assert.deepEqual([r.ok, r.mensagem], [false, ILEGIVEL]);
});

test("documento_e_validado_antes_da_imagem", { skip: pular }, async () => {
  const r = await enviar("isto-nem-e-base64", { Documento: "123456789012345" });
  assert.deepEqual([r.ok, r.mensagem], [false, "Documento com mais de 14 caracteres."]);
});

test("acima_de_30_mb_e_recusado", { skip: pular }, async () => {
  const r = await enviar(Buffer.alloc(30 * 1024 * 1024 + 1));
  assert.deepEqual([r.ok, r.mensagem], [false, "O arquivo passa de 30 MB. Escolha um arquivo menor."]);
});

test("limite_apertado_bloqueia_com_a_mensagem_do_erp", { skip: pular }, async () => {
  const r = await enviar(await carregado.gerar.fotoDoApp(), {}, { ...PADRAO, tamMaxKB: 1 });
  assert.equal(r.ok, false);
  assert.match(
    r.mensagem,
    /^Não é possível incluir: A imagem ficou com \d+ KB e o limite é 1 KB\. Entre em contato com o suporte para revisar o padrão de imagens\.$/,
  );
  assert.equal(r.log.resultado, "bloqueado");
});
