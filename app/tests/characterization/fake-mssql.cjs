/**
 * mssql falso para executar o código legado em testes (T011; contracts/procedure-gateway.md).
 *
 * Imita só o que os controllers legados usam: connect(connStr), close(), pool.request().input().execute(),
 * e os tipos VarChar/Int/Image. Grava cada chamada com o NOME DO BANCO extraído da connection string;
 * host, usuário e senha nunca são guardados.
 */

const tipo = (nome) => Object.freeze({ __fakeType: nome });
const VarChar = tipo("VarChar");
const Int = tipo("Int");
const Image = tipo("Image");

let handlers = new Map();
let calls = [];
let connects = [];
let connectFailure;
let globalPool;

function bancoDe(connStr) {
  const m = /(?:^|;)\s*Database\s*=\s*([^;]+)/i.exec(String(connStr));
  return m ? m[1].trim() : "(desconhecido)";
}

// Spec 002: buffer grande (foto tratada) vira resumo verificável em vez do base64 inteiro no golden
const LIMITE_BASE64_NO_GOLDEN = 4096;

function valorGravado(valor) {
  if (Buffer.isBuffer(valor) && valor.length > LIMITE_BASE64_NO_GOLDEN) {
    return {
      bytes: valor.length,
      sha256: require("node:crypto").createHash("sha256").update(valor).digest("hex"),
      inicioHex: valor.subarray(0, 16).toString("hex"),
    };
  }
  if (Buffer.isBuffer(valor)) return { base64: valor.toString("base64") };
  return valor === undefined ? null : valor;
}

class FakeRequest {
  constructor(database) {
    this.database = database;
    this.inputs = [];
  }

  input(name, type, value) {
    this.inputs.push({ name, type: type?.__fakeType ?? String(type), value: valorGravado(value) });
    return this;
  }

  async execute(procedure) {
    const inputs = this.inputs;
    calls.push({ database: this.database, procedure, inputs });
    const handler = handlers.get(procedure);
    if (handler === undefined) throw new Error(`fake-mssql: nenhum handler para "${procedure}"`);
    const porNome = Object.fromEntries(inputs.map((i) => [i.name, i]));
    const resultado = await handler(porNome);
    if (resultado instanceof Falha) throw resultado.valor;
    const recordset = resultado.recordset ?? [];
    return {
      recordset,
      recordsets: [recordset],
      output: {},
      rowsAffected: [recordset.length],
      returnValue: 0,
    };
  }
}

class FakePool {
  constructor(database) {
    this.database = database;
  }

  request() {
    return new FakeRequest(this.database);
  }
}

class Falha {
  constructor(valor) {
    this.valor = valor;
  }
}

/** Formato 1: string lançada (catch do legado: `typeof err == typeof ""`). */
const erroTexto = (mensagem) => new Falha(mensagem);

/** Formato 2: erro de procedure (raiserror) — o legado lê err.originalError.info.message. */
function erroDeProcedure(mensagem, numero = 50000) {
  const e = new Error(mensagem);
  e.name = "RequestError";
  e.code = "EREQUEST";
  e.number = numero;
  e.originalError = { message: mensagem, info: { message: mensagem, number: numero } };
  return new Falha(e);
}

/** Formato 3: erro do driver sem originalError (ex.: EPARAM) — o legado devolve o objeto. */
function erroSemOriginal(code, mensagem) {
  const e = new Error(mensagem);
  e.name = "RequestError";
  e.code = code;
  return new Falha(e);
}

/** Erro de conexão cujo originalError não tem `info` (o catch do legado lança TypeError: R-04). */
function erroConexaoSemInfo() {
  const e = new Error("Failed to connect");
  e.name = "ConnectionError";
  e.code = "ESOCKET";
  e.originalError = { message: "Could not connect (sequence)", code: "ESOCKET" };
  return e;
}

async function connect(connStr) {
  connects.push(bancoDe(connStr));
  if (connectFailure !== undefined) throw connectFailure;
  globalPool = new FakePool(bancoDe(connStr));
  return globalPool;
}

async function close() {
  globalPool = undefined;
}

module.exports = {
  VarChar,
  Int,
  Image,
  connect,
  close,
  erroTexto,
  erroDeProcedure,
  erroSemOriginal,
  erroConexaoSemInfo,
  __isFake: true,
  __setHandler(procedure, handler) {
    handlers.set(procedure, handler);
  },
  __failConnect(erro) {
    connectFailure = erro;
  },
  __calls() {
    return calls;
  },
  __connects() {
    return connects;
  },
  __reset() {
    handlers = new Map();
    calls = [];
    connects = [];
    connectFailure = undefined;
    globalPool = undefined;
  },
};
