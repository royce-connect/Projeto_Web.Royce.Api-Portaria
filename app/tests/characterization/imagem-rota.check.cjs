/**
 * Spec 002, T016: POST /InserirDocumento do LEGADO com o tratamento de imagem, de ponta a ponta na rota
 * (Express real, mssql FALSO, guard de rede). Asserções semânticas sobre o que a procedure recebe.
 * Oráculo: specs/002-formato-webp/contracts/post-inserirdocumento.md (P01–P17).
 */
const guard = require("./network-guard.cjs");
const fake = require("mssql");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

if (fake.__isFake !== true) throw new Error("imagem-rota: mssql não é o falso; abortando");

const RAIZ = path.resolve(__dirname, "..", "..", "..");
const gerar = require(path.join(RAIZ, "app", "tests", "fixtures", "imagens", "gerar.cjs"));
const TOKEN = /authorization\s*!=\s*"([^"]+)"/.exec(
  fs.readFileSync(path.join(RAIZ, "src", "padrao.js"), "utf8"),
)[1];

const express = require(path.join(RAIZ, "node_modules", "express"));
const app = express();
app.use(express.json({ limit: "20mb" }));
app.use(require(path.join(RAIZ, "src", "routes.js")));
guard.assertRealDriverNotLoaded();

const ILEGIVEL = "Não foi possível ler esta imagem. Tire a foto de novo ou escolha outra.";
const CHAVES_ENV = [
  "PORTARIA_IMG_TRATAR",
  "PORTARIA_IMG_ConverteWebp",
  "PORTARIA_IMG_QualidadeMin",
  "PORTARIA_IMG_QualidadeMax",
  "PORTARIA_IMG_TamMaxKB",
  "PORTARIA_IMG_DimMinReducao",
  "PORTARIA_IMG_DimMax",
];

let servidor;
let porta;
let logs;
const logOriginal = console.log;
const errorOriginal = console.error;

before(async () => {
  servidor = http.createServer(app);
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  porta = servidor.address().port;
});
after(() => {
  servidor.close();
  for (const k of CHAVES_ENV) delete process.env[k];
  guard.assertRealDriverNotLoaded();
});
beforeEach(() => {
  fake.__reset();
  fake.__setHandler("Sc_Ger_M_PortariaArquivo", () => ({ recordset: undefined }));
  for (const k of CHAVES_ENV) delete process.env[k];
});

function ambiente(env) {
  for (const [k, v] of Object.entries(env)) process.env[k] = v;
}

function corpoDoApp(bytes, extra = {}) {
  return {
    Documento: "12345678900",
    Arquivo_64: Buffer.isBuffer(bytes) ? bytes.toString("base64") : bytes,
    TpOperacao: "I",
    Id_Arquivo: 0,
    Id_TpArquivo: "6",
    Descricao: "12345678900.jpg",
    TpArq: "jpg",
    ...extra,
  };
}

async function postar(corpo) {
  logs = [];
  console.log = (...a) => logs.push(a.join(" "));
  console.error = () => {};
  try {
    const dados = Buffer.from(JSON.stringify(corpo));
    return await new Promise((resolve, reject) => {
      const r = http.request(
        {
          host: "127.0.0.1",
          port: porta,
          method: "POST",
          path: "/InserirDocumento",
          headers: {
            authorization: TOKEN,
            "content-type": "application/json",
            "content-length": dados.length,
          },
        },
        (res) => {
          const partes = [];
          res.on("data", (c) => partes.push(c));
          res.on("end", () => {
            const texto = Buffer.concat(partes).toString("utf8");
            resolve({ status: res.statusCode, corpo: texto ? JSON.parse(texto) : null });
          });
        },
      );
      r.setTimeout(20000, () => r.destroy(new Error("sem resposta")));
      r.on("error", reject);
      r.end(dados);
    });
  } finally {
    console.log = logOriginal;
    console.error = errorOriginal;
  }
}

function parametros() {
  const chamadas = fake.__calls();
  assert.equal(chamadas.length, 1, "uma chamada à procedure");
  assert.equal(chamadas[0].procedure, "Sc_Ger_M_PortariaArquivo");
  return Object.fromEntries(chamadas[0].inputs.map((i) => [i.name, i.value]));
}

/** Como o mssql falso grava um Buffer (base64 até 4096 bytes; resumo acima). */
function gravado(buffer) {
  if (buffer.length > 4096)
    return {
      bytes: buffer.length,
      sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
      inicioHex: buffer.subarray(0, 16).toString("hex"),
    };
  return { base64: buffer.toString("base64") };
}

function assertRecusa(res, mensagem) {
  assert.deepEqual([res.status, res.corpo], [404, { Mensagem: mensagem }]);
  assert.equal(fake.__calls().length, 0, "nenhuma chamada à procedure");
  assert.equal(fake.__connects().length, 0, "nem abre conexão");
}

// ---------- desligado: igual a hoje ----------

for (const [id, env] of [
  ["P01_tratar_ausente", {}],
  ["P02_tratar_0", { PORTARIA_IMG_TRATAR: "0" }],
  ["tratar_true_nao_liga", { PORTARIA_IMG_TRATAR: "true" }],
]) {
  test(`${id}_grava_exatamente_como_hoje`, async () => {
    ambiente(env);
    const jpeg = await gerar.fotoDoApp();
    const res = await postar(corpoDoApp(jpeg));
    assert.equal(res.status, 200);
    assert.deepEqual(parametros(), {
      V_TpOperacao: "I",
      V_Documento: "12345678900",
      V_Id_Arquivo: 0,
      V_Id_TpArquivo: "6",
      V_Descricao: "12345678900.jpg",
      V_TpArq: "jpg",
      V_Conteudo: gravado(jpeg),
    });
    assert.equal(logs.filter((l) => l.includes("portaria.foto")).length, 0, "sem log de tratamento");
  });
}

// ---------- ligado ----------

test("P03_foto_do_app_e_gravada_em_webp_menor", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  const jpeg = await gerar.fotoDoApp();
  const res = await postar(corpoDoApp(jpeg));
  assert.equal(res.status, 200);
  const p = parametros();
  assert.deepEqual(
    [p.V_TpOperacao, p.V_Documento, p.V_Id_Arquivo, p.V_Id_TpArquivo, p.V_Descricao, p.V_TpArq],
    ["I", "12345678900", 0, "6", "12345678900.webp", "webp"],
  );
  assert.equal(p.V_Conteudo.inicioHex.slice(0, 8), Buffer.from("RIFF").toString("hex"));
  assert.equal(p.V_Conteudo.inicioHex.slice(16, 24), Buffer.from("WEBP").toString("hex"));
  assert.ok(p.V_Conteudo.bytes <= 350 * 1024 && p.V_Conteudo.bytes < jpeg.length);

  const linhas = logs.filter((l) => l.includes("portaria.foto"));
  assert.equal(linhas.length, 1, "uma linha de log por envio");
  const log = JSON.parse(linhas[0]);
  assert.deepEqual(
    [log.resultado, log.formatoSaida, log.bytesSaida],
    ["tratado", "webp", p.V_Conteudo.bytes],
  );
  assert.doesNotMatch(linhas[0], /12345678900/, "log sem o documento");
});

test("P04_sem_converter_webp_jpeg_que_nao_melhora_fica_com_os_bytes_enviados", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1", PORTARIA_IMG_ConverteWebp: "N" });
  const ruido = Buffer.alloc(64 * 48 * 3);
  for (let i = 0; i < ruido.length; i++) ruido[i] = (i * 7919) % 251;
  const jpeg = await gerar
    .sharp(ruido, { raw: { width: 64, height: 48, channels: 3 } })
    .jpeg({ quality: 50 })
    .toBuffer();
  const res = await postar(corpoDoApp(jpeg));
  assert.equal(res.status, 200);
  const p = parametros();
  assert.deepEqual([p.V_TpArq, p.V_Descricao], ["jpg", "12345678900.jpg"]);
  assert.deepEqual(p.V_Conteudo, gravado(jpeg), "bytes idênticos aos enviados");
  // Sem isto o teste passaria sem tratamento nenhum: a regra precisa ter rodado e decidido "original"
  const linhas = logs.filter((l) => l.includes("portaria.foto"));
  assert.equal(linhas.length, 1);
  assert.equal(JSON.parse(linhas[0]).resultado, "original");
});

test("P05_documento_invalido_e_recusado_sem_tocar_o_banco", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  const jpeg = await gerar.pequenaJpeg();
  const casos = [
    ["123456789012345", "Documento com mais de 14 caracteres."],
    ["", "Informe o documento."],
    ["   ", "Informe o documento."],
    [undefined, "Informe o documento."],
    ["123:45", "Documento com caractere inválido."],
  ];
  for (const [documento, mensagem] of casos) {
    fake.__reset();
    assertRecusa(await postar(corpoDoApp(jpeg, { Documento: documento })), mensagem);
  }
});

test("P06_base64_invalido_ou_vazio_e_recusado", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  for (const texto of ["/9j/4AAQ$$$$", "", "/9j/4A"]) {
    fake.__reset();
    assertRecusa(await postar(corpoDoApp(texto)), ILEGIVEL);
  }
});

test("P07_base64_com_prefixo_data_e_quebras_de_linha_da_o_mesmo_resultado", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  const jpeg = await gerar.pequenaJpeg();
  await postar(corpoDoApp(jpeg));
  const limpo = parametros().V_Conteudo;
  fake.__reset();
  fake.__setHandler("Sc_Ger_M_PortariaArquivo", () => ({ recordset: undefined }));
  const b64 = jpeg.toString("base64");
  const res = await postar(corpoDoApp(`data:image/jpeg;base64,${b64.slice(0, 100)}\r\n${b64.slice(100)}`));
  assert.equal(res.status, 200);
  assert.deepEqual(parametros().V_Conteudo, limpo);
});

test("P08_P10_nao_imagem_e_jpeg_cortado_sao_ilegiveis", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  for (const bytes of [Buffer.from("%PDF-1.7\n%qualquer coisa\n"), await gerar.jpegTruncado()]) {
    fake.__reset();
    assertRecusa(await postar(corpoDoApp(bytes)), ILEGIVEL);
  }
});

test("P09_heic_e_gif_tem_mensagens_proprias", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  assertRecusa(
    await postar(corpoDoApp("AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWlj")),
    "O sistema Ace4 não aceita o formato HEIC. Tire a foto de novo ou escolha outra imagem.",
  );
  fake.__reset();
  assertRecusa(
    await postar(corpoDoApp("R0lGODlhAQABAAAA")),
    "Este tipo de arquivo não é aceito aqui: .gif. Escolha um arquivo em: JPG, JPEG, PNG, WEBP.",
  );
});

test("P11_fora_do_padrao_e_bloqueado_com_a_mensagem_do_erp", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1", PORTARIA_IMG_TamMaxKB: "1" });
  const res = await postar(corpoDoApp(await gerar.fotoDoApp()));
  assert.equal(res.status, 404);
  assert.match(res.corpo.Mensagem, /^Não é possível incluir: A imagem ficou com \d+ KB e o limite é 1 KB\./);
  assert.equal(fake.__calls().length, 0);
});

test("P14_operacao_que_nao_inclui_passa_sem_tratamento", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  const jpeg = await gerar.pequenaJpeg();
  for (const op of ["D", " I"]) {
    fake.__reset();
    fake.__setHandler("Sc_Ger_M_PortariaArquivo", () => ({ recordset: undefined }));
    const res = await postar(corpoDoApp(jpeg, { TpOperacao: op }));
    assert.equal(res.status, 200);
    const p = parametros();
    assert.deepEqual([p.V_TpOperacao, p.V_TpArq, p.V_Conteudo], [op, "jpg", gravado(jpeg)]);
  }
});

test("inclusao_em_minuscula_ou_truncada_tambem_e_tratada_como_no_banco", async () => {
  // @V_TpOperacao char(1) com collation CI: "i" e "Incluir" (truncado em "I") incluem
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  const jpeg = await gerar.fotoDoApp();
  for (const op of ["i", "Incluir"]) {
    fake.__reset();
    fake.__setHandler("Sc_Ger_M_PortariaArquivo", () => ({ recordset: undefined }));
    assert.equal((await postar(corpoDoApp(jpeg, { TpOperacao: op }))).status, 200);
    assert.equal(parametros().V_TpArq, "webp", op);
  }
});

test("P15_erro_da_procedure_volta_como_hoje", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  fake.__setHandler("Sc_Ger_M_PortariaArquivo", () =>
    fake.erroDeProcedure("*** Erro ao incluir arquivo. ***"),
  );
  const res = await postar(corpoDoApp(await gerar.pequenaJpeg()));
  assert.deepEqual([res.status, res.corpo], [404, { Mensagem: "*** Erro ao incluir arquivo. ***" }]);
});

test("P16_imagem_acima_de_100_megapixels_e_recusada", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  assertRecusa(
    await postar(corpoDoApp(await gerar.pngGrandeDemais())),
    "Esta imagem é grande demais. Escolha uma foto menor.",
  );
});

test("P17_documento_com_acento_e_apostrofo_vira_a_descricao", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  const res = await postar(corpoDoApp(await gerar.fotoDoApp(), { Documento: "D'Ávila" }));
  assert.equal(res.status, 200);
  const p = parametros();
  assert.deepEqual([p.V_Documento, p.V_Descricao], ["D'Ávila", "D'Ávila.webp"]);
});

test("sem_autorizacao_continua_203_mesmo_ligado", async () => {
  ambiente({ PORTARIA_IMG_TRATAR: "1" });
  const dados = Buffer.from(JSON.stringify(corpoDoApp("AAAA")));
  const res = await new Promise((resolve, reject) => {
    const r = http.request(
      {
        host: "127.0.0.1",
        port: porta,
        method: "POST",
        path: "/InserirDocumento",
        headers: { "content-type": "application/json", "content-length": dados.length },
      },
      (rs) => {
        rs.resume();
        rs.on("end", () => resolve(rs.statusCode));
      },
    );
    r.on("error", reject);
    r.end(dados);
  });
  assert.equal(res, 203);
  assert.equal(fake.__calls().length, 0);
});
