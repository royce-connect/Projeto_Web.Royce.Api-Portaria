const padrao = require("../padrao");
const formato = require("../imagem/formato");
const { interpretarPadrao } = require("../imagem/padrao");
const { tratarFoto } = require("../imagem/tratarFoto");

// Texto do Ace4Storage para falha técnica (UploadController.MensagemFalhaTecnica)
const MENSAGEM_FALHA_TECNICA = "Não foi possível enviar agora. Tente de novo em alguns minutos.";

/** @V_TpOperacao é char(1) com collation CI: o banco inclui quando o 1º caractere é "I" ou "i". */
function ehInclusao(corpo) {
  const operacao = corpo && corpo.TpOperacao;
  return String(operacao === undefined || operacao === null ? "" : operacao).charAt(0).toUpperCase() === "I";
}

const sql = require("mssql");

const connStr =
  "Server=191.238.219.249,1822;Database=manbrape_pro;User Id=ace4;Password=@4_dba;";

module.exports = {
  async PedirDoc(request, response) {
    var cod_erro = 404;
    var valida = padrao.ValidaRequisicao(request, response);

    if (valida.Cod_Erro != 0) {
      return response
        .status(valida.Cod_Erro)
        .json({ success: false, message: valida.Msg });
    }

    sql
      .connect(connStr)
      .then((pool) => {
        const { Documento } = request.query;

        return pool
          .request()
          .input("V_Documento", sql.VarChar, Documento)
          .execute("Sc_Ger_S_Portaria_Doc_Entrada");
      })
      .then((result) => {
        sql.close();
        return response.json(result.recordset);
      })
      .catch((err) => {
        sql.close();
        if (typeof err == typeof "") {
          return response.status(cod_erro).json({
            Mensagem: err,
          });
        } else {
          if (err.originalError != null) {
            return response.status(cod_erro).json({
              Mensagem: err.originalError.info.message,
            });
          } else {
            return response.status(cod_erro).json({
              Mensagem: err,
            });
          }
        }
      });
  },
  async DadosDoc(request, response) {
    var cod_erro = 404;
    var valida = padrao.ValidaRequisicao(request, response);

    if (valida.Cod_Erro != 0) {
      return response
        .status(valida.Cod_Erro)
        .json({ success: false, message: valida.Msg });
    }

    sql
      .connect(connStr)
      .then((pool) => {
        const { Documento } = request.query;

        return pool
          .request()
          .input("V_Documento", sql.VarChar, Documento)
          .execute("Sc_Ger_S_Portaria_Doc");
      })
      .then((result) => {
        sql.close();
        return response.json(result.recordset);
      })
      .catch((err) => {
        sql.close();
        if (typeof err == typeof "") {
          return response.status(cod_erro).json({
            Mensagem: err,
          });
        } else {
          if (err.originalError != null) {
            return response.status(cod_erro).json({
              Mensagem: err.originalError.info.message,
            });
          } else {
            return response.status(cod_erro).json({
              Mensagem: err,
            });
          }
        }
      });
  },
  async Imagem(request, response) {
    var cod_erro = 404;

    sql
      .connect(connStr)
      .then((pool) => {
        const { Documento, Authorization } = request.query;

        if (Authorization != "RoyceApp") {
          return response
            .status(203)
            .json({ success: false, message: "Não permitido" });
        }

        return pool
          .request()
          .input("V_Documento", sql.VarChar, Documento)
          .execute("Sc_Ger_S_Portaria_Doc_Entrada");
      })
      .then((result) => {
        sql.close();
        // Spec 002: lê a linha antes de responder (R-10) e rotula pelo formato real (W-01)
        const linha = result.recordset[0];
        const conteudo = linha ? linha.Conteudo : null;
        if (!conteudo || conteudo.length === 0) {
          return response.status(404).json({ Mensagem: "Documento não encontrado" });
        }
        response.writeHead(200, {
          "content-type": formato.tipoDoConteudo(conteudo, linha.TpArq),
          "x-content-type-options": "nosniff",
        });
        response.write(conteudo);
        return response.end();
      })
      .catch((err) => {
        sql.close();
        if (typeof err == typeof "") {
          return response.status(cod_erro).json({
            Mensagem: err,
          });
        } else {
          if (err.originalError != null) {
            return response.status(cod_erro).json({
              Mensagem: err.originalError.info.message,
            });
          } else {
            return response.status(cod_erro).json({
              Mensagem: err,
            });
          }
        }
      });
  },
  async IncluiDoc(request, response) {
    var cod_erro = 404;
    var valida = padrao.ValidaRequisicao(request, response);

    if (valida.Cod_Erro != 0) {
      return response
        .status(valida.Cod_Erro)
        .json({ success: false, message: valida.Msg });
    }

    // Spec 002: com PORTARIA_IMG_TRATAR=1, a foto da inclusão passa pela regra de imagem do ERP antes de
    // gravar. Desligado (padrão), nada abaixo muda. Recusas respondem antes de abrir conexão com o banco.
    let tratada = null;
    const padraoImagem = interpretarPadrao(process.env);
    if (padraoImagem.tratar && ehInclusao(request.body)) {
      let resultado;
      try {
        resultado = await tratarFoto(request.body, padraoImagem);
      } catch (err) {
        console.error(JSON.stringify({ evento: "portaria.foto", resultado: "falha", erro: String(err && err.name) }));
        return response.status(cod_erro).json({ Mensagem: MENSAGEM_FALHA_TECNICA });
      }
      console.log(JSON.stringify(resultado.log));
      if (!resultado.ok) return response.status(cod_erro).json({ Mensagem: resultado.mensagem });
      tratada = resultado;
    }

    sql
      .connect(connStr)
      .then((pool) => {
        const {
          Documento,
          Arquivo_64,
          TpOperacao,
          Id_Arquivo,
          Id_TpArquivo,
          Descricao,
          TpArq,
        } = request.body;

        var data = null;

        try {
          if (Arquivo_64 != null && Arquivo_64 != "") {
            data = Buffer.from(Arquivo_64, "base64");
          }
        } catch (err) {
          return response.status(404).json(err);
        }

        return pool
          .request()
          .input("V_TpOperacao", sql.VarChar, TpOperacao)
          .input("V_Documento", sql.VarChar, tratada ? tratada.documento : Documento)
          .input("V_Id_Arquivo", sql.Int, Id_Arquivo)
          .input("V_Id_TpArquivo", sql.Int, Id_TpArquivo)
          .input("V_Descricao", sql.VarChar, tratada ? tratada.descricao : Descricao)
          .input("V_TpArq", sql.VarChar, tratada ? tratada.tpArq : TpArq)
          .input("V_Conteudo", sql.Image, tratada ? tratada.conteudo : data)
          .execute("Sc_Ger_M_PortariaArquivo");
      })
      .then((result) => {
        sql.close();
        return response.json(result.recordset);
      })
      .catch((err) => {
        sql.close();
        console.log(err);
        if (typeof err == typeof "") {
          return response.status(cod_erro).json({
            Mensagem: err,
          });
        } else {
          if (err.originalError != null) {
            return response.status(cod_erro).json({
              Mensagem: err.originalError.info.message,
            });
          } else {
            return response.status(cod_erro).json({
              Mensagem: err,
            });
          }
        }
      });
  },
  async Saida(request, response) {
    var cod_erro = 404;
    var valida = padrao.ValidaRequisicao(request, response);

    if (valida.Cod_Erro != 0) {
      return response
        .status(valida.Cod_Erro)
        .json({ success: false, message: valida.Msg });
    }

    sql
      .connect(connStr)
      .then((pool) => {
        const { Cracha } = request.query;

        return pool
          .request()
          .input("V_Cracha", sql.VarChar, Cracha)
          .execute("Sc_Ger_S_Portaria_Doc_Saida");
      })
      .then((result) => {
        sql.close();
        return response.json(result.recordset);
      })
      .catch((err) => {
        sql.close();
        console.log(err);
        if (typeof err == typeof "") {
          return response.status(cod_erro).json({
            Mensagem: err,
          });
        } else {
          if (err.originalError != null) {
            return response.status(cod_erro).json({
              Mensagem: err.originalError.info.message,
            });
          } else {
            return response.status(cod_erro).json({
              Mensagem: err,
            });
          }
        }
      });
  },
};
