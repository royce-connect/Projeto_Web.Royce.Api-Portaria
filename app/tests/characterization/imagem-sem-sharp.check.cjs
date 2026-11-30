/**
 * Spec 002, revisão QA (achados 1 e 9): sem o `sharp` carregável, a API NÃO pode cair. Com o tratamento
 * desligado tudo funciona como antes; ligado, o envio recebe a mensagem de falha técnica e nada é gravado.
 * Roda o legado num processo filho com o preload `sem-sharp.cjs` (mssql falso + guard de rede).
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const AQUI = __dirname;
const RAIZ = path.resolve(AQUI, "..", "..", "..");

const ROTEIRO = String.raw`
const guard = require(${JSON.stringify(path.join(AQUI, "network-guard.cjs"))});
const fake = require("mssql");
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const RAIZ = ${JSON.stringify(RAIZ)};
const TOKEN = /authorization\s*!=\s*"([^"]+)"/.exec(fs.readFileSync(path.join(RAIZ, "src", "padrao.js"), "utf8"))[1];
const express = require(path.join(RAIZ, "node_modules", "express"));
const app = express();
app.use(express.json({ limit: "20mb" }));
app.use(require(path.join(RAIZ, "src", "routes.js")));
fake.__setHandler("Sc_Ger_M_PortariaArquivo", () => ({ recordset: undefined }));
const servidor = http.createServer(app).listen(0, "127.0.0.1", () => {
  const corpo = Buffer.from(JSON.stringify({ Documento: "123", Arquivo_64: "/9j/4AAQSkZJRgAB", TpOperacao: "I",
    Id_Arquivo: 0, Id_TpArquivo: "6", Descricao: "123.jpg", TpArq: "jpg" }));
  const r = http.request({ host: "127.0.0.1", port: servidor.address().port, method: "POST", path: "/InserirDocumento",
    headers: { authorization: TOKEN, "content-type": "application/json", "content-length": corpo.length } }, (res) => {
    const partes = []; res.on("data", (c) => partes.push(c));
    res.on("end", () => {
      process.stdout.write("RESULTADO " + JSON.stringify({ status: res.statusCode, corpo: Buffer.concat(partes).toString(),
        chamadas: fake.__calls().length }) + "\n");
      servidor.close();
    });
  });
  r.end(corpo);
});
`;

function rodar(env) {
  const r = spawnSync(process.execPath, ["--require", path.join(AQUI, "sem-sharp.cjs"), "-e", ROTEIRO], {
    env: { ...process.env, PORTARIA_IMG_TRATAR: "", ...env },
    encoding: "utf8",
    timeout: 20000,
  });
  const linha = (r.stdout || "").split("\n").find((l) => l.startsWith("RESULTADO "));
  return { saida: linha ? JSON.parse(linha.slice(10)) : null, stderr: r.stderr, status: r.status };
}

test("sem_sharp_e_tratamento_desligado_a_api_sobe_e_grava_como_hoje", () => {
  const r = rodar({ PORTARIA_IMG_TRATAR: "" });
  assert.ok(r.saida, `a API não subiu: ${r.stderr.split("\n")[0]}`);
  assert.deepEqual([r.saida.status, r.saida.chamadas], [200, 1]);
});

test("sem_sharp_e_tratamento_ligado_recusa_com_falha_tecnica_sem_gravar", () => {
  const r = rodar({ PORTARIA_IMG_TRATAR: "1" });
  assert.ok(r.saida, `a API não subiu: ${r.stderr.split("\n")[0]}`);
  assert.equal(r.saida.status, 404);
  assert.deepEqual(JSON.parse(r.saida.corpo), {
    Mensagem: "Não foi possível enviar agora. Tente de novo em alguns minutos.",
  });
  assert.equal(r.saida.chamadas, 0);
  assert.match(r.stderr, /"evento":"portaria\.foto","resultado":"falha"/);
});
