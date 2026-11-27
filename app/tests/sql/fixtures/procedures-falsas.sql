-- ACE4 TECNOLOGIA
-- Procedures FALSAS para o SQL Server descartável dos testes (T016). Mesmos nomes e parâmetros das
-- procedures do ERP (catálogo em app/src/application/procedures/catalog.ts); tamanhos de varchar
-- provisórios até .claude/db/docs/001. Nunca executar fora do contêiner de teste.
-- Gatilhos: '__raiserror__' dispara raiserror; '__demora__' espera 3 s (timeout/cancelamento).

create procedure Sc_Ger_I_Portaria @V_Id_Portaria int = null, @V_Id_Horario varchar(4000) = null,
                                   @V_Veiculo varchar(4000) = null, @V_Placa varchar(4000) = null,
                                   @V_Condutor varchar(4000) = null, @V_Flg_Tipo varchar(4000) = null,
                                   @V_Empresa varchar(4000) = null, @V_Documento varchar(4000) = null,
                                   @V_Flg_Origem varchar(4000) = null, @V_Cracha varchar(4000) = null
as
begin
    set nocount on

    if @V_Cracha = '__raiserror__'
    begin
        raiserror( 'Crachá não cadastrado', 16, 1 )
        return
    end

    if @V_Cracha = '__demora__'
        waitfor delay '00:00:03'

    select 1 as Retorno, @V_Id_Portaria as Id_Portaria, @V_Id_Horario as Id_Horario, @V_Condutor as Condutor
end
go

create procedure Sc_Ger_S_Portaria_Doc_Entrada @V_Documento varchar(4000) = null
as
begin
    set nocount on

    select @V_Documento as Documento, cast( '2024-01-24T12:05:00' as datetime ) as Dt_Entrada,
           cast( 12.50 as decimal(10, 2) ) as Valor, cast( 9007199254740993 as bigint ) as Grande,
           cast( 1 as bit ) as Ativo, cast( 0xFFD8FFE0 as varbinary(max) ) as Conteudo,
           cast( null as varchar(10) ) as Obs, 'JPG' as TpArq

    select 2 as SegundoResultSet
end
go

create procedure Sc_Ger_S_Portaria_Doc @V_Documento varchar(4000) = null
as
begin
    set nocount on

    select @V_Documento as Documento where @V_Documento is not null
end
go

create procedure Sc_Ger_S_Portaria_Doc_Saida @V_Cracha varchar(4000) = null
as
begin
    set nocount on

    select db_name() as Banco, @V_Cracha as Cracha
end
go

create procedure Sc_Ger_M_PortariaArquivo @V_TpOperacao varchar(4000) = null, @V_Documento varchar(4000) = null,
                                          @V_Id_Arquivo int = null, @V_Id_TpArquivo int = null,
                                          @V_Descricao varchar(4000) = null, @V_TpArq varchar(4000) = null,
                                          @V_Conteudo image = null
as
begin
    set nocount on

    select datalength( @V_Conteudo ) as Tamanho, @V_TpOperacao as TpOperacao
end
go

create procedure SE_ROY_App_M_EmbarqueAponta @V_Chave varchar(4000) = null
as
begin
    set nocount on

    select db_name() as Banco, @V_Chave as Chave
end
go

create procedure Sc_Mob_M_TesteCodigoBarra @V_CodigoBarra varchar(4000) = null
as
begin
    set nocount on

    select db_name() as Banco, @V_CodigoBarra as CodigoBarra
end
go

create procedure SE_ROY_App_S_Sep1 @V_Id_Codigo int = null
as
begin
    set nocount on

    select @V_Id_Codigo as Id_Codigo
end
go

create procedure SE_ROY_App_S_Sep2 @V_Id_Pedido int = null
as
begin
    set nocount on

    select @V_Id_Pedido as Id_Pedido
end
go
