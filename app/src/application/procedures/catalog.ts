/**
 * Catálogo das 9 procedures do ERP (T024; data-model.md ProcedureDescriptor e entidades de entrada).
 * Nome, banco, ordem e tipo dos parâmetros conferidos contra as chamadas reais do legado
 * (tests/unit/application/catalog.test.ts). Tipos de linha refinados após .claude/db/docs/001.
 */
import { defineProcedure } from "../ports/procedure-gateway.ts";

export const RegistrarPortaria = defineProcedure({
  database: "manbrape",
  name: "Sc_Ger_I_Portaria",
  params: {
    V_Id_Portaria: "int",
    V_Id_Horario: "varchar",
    V_Veiculo: "varchar",
    V_Placa: "varchar",
    V_Condutor: "varchar",
    V_Flg_Tipo: "varchar",
    V_Empresa: "varchar",
    V_Documento: "varchar",
    V_Flg_Origem: "varchar",
    V_Cracha: "varchar",
  },
});

export const DocumentoEntrada = defineProcedure({
  database: "manbrape",
  name: "Sc_Ger_S_Portaria_Doc_Entrada",
  params: { V_Documento: "varchar" },
});

export const DadosDocumento = defineProcedure({
  database: "manbrape",
  name: "Sc_Ger_S_Portaria_Doc",
  params: { V_Documento: "varchar" },
});

export const SaidaPorCracha = defineProcedure({
  database: "manbrape",
  name: "Sc_Ger_S_Portaria_Doc_Saida",
  params: { V_Cracha: "varchar" },
});

export const ManterArquivoDocumento = defineProcedure({
  database: "manbrape",
  name: "Sc_Ger_M_PortariaArquivo",
  params: {
    V_TpOperacao: "varchar",
    V_Documento: "varchar",
    V_Id_Arquivo: "int",
    V_Id_TpArquivo: "int",
    V_Descricao: "varchar",
    V_TpArq: "varchar",
    V_Conteudo: "image",
  },
});

export const ApontarEmbarqueRoyce = defineProcedure({
  database: "royce",
  name: "SE_ROY_App_M_EmbarqueAponta",
  params: { V_Chave: "varchar" },
});

export const ApontarEmbarqueDs = defineProcedure({
  database: "ds",
  name: "Sc_Mob_M_TesteCodigoBarra",
  params: { V_CodigoBarra: "varchar" },
});

export const ListarPedidosSeparacao = defineProcedure({
  database: "royceCtg",
  name: "SE_ROY_App_S_Sep1",
  params: { V_Id_Codigo: "int" },
});

export const ListarItensPedido = defineProcedure({
  database: "royceCtg",
  name: "SE_ROY_App_S_Sep2",
  params: { V_Id_Pedido: "int" },
});

export const CATALOGO = {
  RegistrarPortaria,
  DocumentoEntrada,
  DadosDocumento,
  SaidaPorCracha,
  ManterArquivoDocumento,
  ApontarEmbarqueRoyce,
  ApontarEmbarqueDs,
  ListarPedidosSeparacao,
  ListarItensPedido,
} as const;
