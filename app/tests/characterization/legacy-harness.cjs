/**
 * T012: harness de caracterização do LEGADO (oráculo de paridade; research T-04).
 *
 * Monta o app Express do legado (src/routes.js, igual a src/index.js mas sem listen fixo) num servidor de
 * loopback em porta efêmera, com `mssql` substituído pelo falso, executa os cenários de
 * tests/contract/scenarios.json e compara com tests/contract/golden/legacy/<id>.json.
 * Regravar os golden: UPDATE_SNAPSHOTS=1. Sai ≠ 0 se algo divergir.
 *
 * Nunca acessa banco: guard de rede + mssql falso carregados antes do código legado.
 */
const guard = require("./network-guard.cjs");
const fake = require("mssql");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const util = require("node:util");

const RAIZ = path.resolve(__dirname, "..", "..", "..");
const APP = path.resolve(__dirname, "..", "..");
const GOLDEN = path.join(APP, "tests", "contract", "golden", "legacy");
const CENARIOS = JSON.parse(fs.readFileSync(path.join(APP, "tests", "contract", "scenarios.json"), "utf8"));
const ATUALIZAR = process.env.UPDATE_SNAPSHOTS === "1";
const TOKEN_ERRADO = "token-errado";

// Determinismo: PORTARIA_IMG_* herdadas do shell não podem mudar o oráculo (revisão QA, achado 4).
// Cada cenário declara as suas em request.env.
for (const chave of Object.keys(process.env)) {
  if (chave.startsWith("PORTARIA_IMG_")) delete process.env[chave];
}
const PRAZO_MS = 1500;

if (fake.__isFake !== true)
  throw new Error("harness: mssql não é o falso; abortando antes de carregar o legado");

// O token aceito é lido do próprio legado (não fica literal em arquivo versionado do app novo).
const padrao = fs.readFileSync(path.join(RAIZ, "src", "padrao.js"), "utf8");
const tokenMatch = /authorization\s*!=\s*"([^"]+)"/.exec(padrao);
if (!tokenMatch) throw new Error("harness: token não encontrado em src/padrao.js");
const TOKEN = tokenMatch[1];

// Garante que o app montado aqui reproduz src/index.js (detecta mudança no legado).
const index = fs.readFileSync(path.join(RAIZ, "src", "index.js"), "utf8");
for (const trecho of ['express.json({ limit: "20mb" })', "app.use(rota)"]) {
  if (!index.includes(trecho))
    throw new Error(`harness: src/index.js mudou (não contém ${trecho}); revise o harness`);
}

const express = require(path.join(RAIZ, "node_modules", "express"));
const app = express();
app.use(express.json({ limit: "20mb" }));
app.use(require(path.join(RAIZ, "src", "routes.js")));
guard.assertRealDriverNotLoaded();

// ---------- valores marcados do scenarios.json ----------
function decode(valor) {
  if (Array.isArray(valor)) return valor.map(decode);
  if (valor !== null && typeof valor === "object") {
    if ("$date" in valor) return new Date(valor.$date);
    if ("$buffer" in valor) return Buffer.from(valor.$buffer, "base64");
    if ("$fixture" in valor) return decode(CENARIOS.fixtures[valor.$fixture]);
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, decode(v)]));
  }
  return valor;
}

function falhaDe(erro) {
  switch (erro.kind) {
    case "procedure":
      return fake.erroDeProcedure(erro.message);
    case "texto":
      return fake.erroTexto(erro.message);
    case "semOriginal":
      return fake.erroSemOriginal(erro.code, erro.message);
    default:
      throw new Error(`harness: tipo de erro desconhecido ${erro.kind}`);
  }
}

function prepararBanco(db) {
  fake.__reset();
  for (const [proc, comportamento] of Object.entries(db)) {
    if (proc === "$connect") {
      if (comportamento.error?.kind !== "conexaoSemInfo")
        throw new Error("harness: $connect só aceita conexaoSemInfo");
      fake.__failConnect(fake.erroConexaoSemInfo());
      continue;
    }
    if (comportamento.error) {
      const falha = falhaDe(comportamento.error);
      fake.__setHandler(proc, () => falha);
    } else {
      fake.__setHandler(proc, () => ({ recordset: decode(comportamento.rows) }));
    }
  }
}

// ---------- requisição ----------
function montarRequisicao(req) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query ?? {})) {
    for (const item of Array.isArray(v) ? v : [v]) params.append(k, item);
  }
  if (req.auth === "query") params.append("Authorization", TOKEN);
  if (req.auth === "wrong-query") params.append("Authorization", TOKEN_ERRADO);
  const qs = params.toString();
  const headers = {};
  if (req.auth === "header") headers.authorization = TOKEN;
  if (req.auth === "wrong-header") headers.authorization = TOKEN_ERRADO;

  let body;
  if (req.body !== undefined) {
    if (req.body.$raw !== undefined) body = Buffer.from(req.body.$raw, "utf8");
    else if (req.body.$size !== undefined)
      body = Buffer.from(`{"x":"${"a".repeat(req.body.$size)}"}`, "utf8");
    else body = Buffer.from(JSON.stringify(req.body), "utf8");
    if (req.contentType !== "none") headers["content-type"] = "application/json";
    headers["content-length"] = String(body.length);
  }
  return { method: req.method, path: qs ? `${req.path}?${qs}` : req.path, headers, body };
}

function enviar(porta, { method, path: caminho, headers, body }) {
  return new Promise((resolve) => {
    const r = http.request({ host: "127.0.0.1", port: porta, method, path: caminho, headers }, (res) => {
      const partes = [];
      res.on("data", (c) => partes.push(c));
      res.on("end", () =>
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(partes) }),
      );
    });
    r.setTimeout(PRAZO_MS, () => {
      r.destroy();
      resolve({ semResposta: true });
    });
    r.on("error", (e) => resolve({ erroDeRede: e.code ?? e.message }));
    if (body) r.write(body);
    r.end();
  });
}

function normalizarResposta(res) {
  if (res.semResposta) return { semResposta: true, prazoMs: PRAZO_MS };
  if (res.erroDeRede) return { erroDeRede: res.erroDeRede };
  const contentType =
    String(res.headers["content-type"] ?? "")
      .split(";")[0]
      .trim() || null;
  let body;
  const texto = res.body.toString("utf8");
  if (contentType === "application/json") body = JSON.parse(texto);
  else if (contentType === "text/html") {
    const m = /<pre>([\s\S]*?)(<br>|<\/pre>)/.exec(texto);
    body = { htmlPrimeiraLinha: m ? m[1].replace(/&nbsp;/g, " ").trim() : texto.slice(0, 80) };
  } else if (contentType?.startsWith("image/") || res.body.length > 0)
    body = { base64: res.body.toString("base64") };
  else body = null;
  const normalizada = { status: res.status, contentType, body };
  // Só aparece quando o legado envia (spec 002): não muda os golden antigos
  if (res.headers["x-content-type-options"] !== undefined)
    normalizada.xContentTypeOptions = res.headers["x-content-type-options"];
  return normalizada;
}

// ---------- variáveis de ambiente por cenário (spec 002: PORTARIA_IMG_*) ----------
function aplicarAmbiente(env) {
  const anteriores = {};
  for (const [chave, valor] of Object.entries(env ?? {})) {
    if (!chave.startsWith("PORTARIA_IMG_"))
      throw new Error(`harness: env não permitida no cenário: ${chave}`);
    anteriores[chave] = process.env[chave];
    if (valor === null) delete process.env[chave];
    else process.env[chave] = String(valor);
  }
  return () => {
    for (const [chave, valor] of Object.entries(anteriores)) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
  };
}

function resumoDaRequisicao(req) {
  const r = { method: req.method, path: req.path, auth: req.auth };
  if (req.query) r.query = req.query;
  if (req.contentType) r.contentType = req.contentType;
  if (req.env) r.env = req.env;
  if (req.body !== undefined) {
    r.body = req.body.$size !== undefined ? { $size: req.body.$size } : req.body;
  }
  return r;
}

// ---------- erros não tratados do legado (evidência de R-04/R-05) ----------
let naoTratados = [];
const registrar = (e) => naoTratados.push({ name: e?.name ?? typeof e, code: e?.code ?? null });
process.on("unhandledRejection", registrar);
process.on("uncaughtException", registrar);

async function main() {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const porta = server.address().port;
  fs.mkdirSync(GOLDEN, { recursive: true });

  const logOriginal = console.log;
  const errorOriginal = console.error;
  let divergencias = 0;
  let gravados = 0;

  for (const cenario of CENARIOS.scenarios) {
    prepararBanco(cenario.db);
    naoTratados = [];
    const restaurarAmbiente = aplicarAmbiente(cenario.request.env);
    console.log = () => {};
    console.error = () => {};
    const resposta = await enviar(porta, montarRequisicao(cenario.request));
    await new Promise((r) => setTimeout(r, 100));
    console.log = logOriginal;
    console.error = errorOriginal;
    restaurarAmbiente();

    const atual = {
      id: cenario.id,
      request: resumoDaRequisicao(cenario.request),
      response: normalizarResposta(resposta),
      connects: fake.__connects().slice(),
      calls: fake.__calls().map((c) => ({ ...c, inputs: c.inputs.slice() })),
      unhandled: naoTratados.slice(),
    };
    const arquivo = path.join(GOLDEN, `${cenario.id}.json`);
    const serializado = `${JSON.stringify(atual, null, 2)}\n`;

    if (ATUALIZAR) {
      fs.writeFileSync(arquivo, serializado);
      gravados += 1;
    } else if (!fs.existsSync(arquivo)) {
      console.error(`✘ ${cenario.id}: golden ausente (rode com UPDATE_SNAPSHOTS=1)`);
      divergencias += 1;
    } else {
      const esperado = JSON.parse(fs.readFileSync(arquivo, "utf8"));
      if (!util.isDeepStrictEqual(esperado, JSON.parse(serializado))) {
        console.error(`✘ ${cenario.id}: divergiu do golden`);
        console.error(`  esperado: ${JSON.stringify(esperado.response)}`);
        console.error(`  atual:    ${JSON.stringify(atual.response)}`);
        divergencias += 1;
      }
    }
  }

  server.close();
  guard.assertRealDriverNotLoaded();
  const total = CENARIOS.scenarios.length;
  if (ATUALIZAR)
    logOriginal(`harness: ${gravados}/${total} golden gravados em ${path.relative(RAIZ, GOLDEN)}`);
  else logOriginal(`harness: ${total - divergencias}/${total} cenários conferem com o golden`);
  process.exit(divergencias === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
