create procedure SC_Ger_M_NovoLanc
@nTipo        Tinyint,
@nRetorno    int OUTPUT
AS

-- ACE4 TECNOLOGIA
-- V3303 ** VANDERLEI ++ 05/02/2014 15:32:54
-- Novo esquema de Comentários e alteração na sintaxe sql para Sql 2005 ou superior
-- V3334 ** IVAN ++ 20/02/2014 16:39:23 °° MV-IVAN
--

-- Alteração na sintaxe do raise Error
-- V3945 ** VANDERLEI ++ 24/11/2015 18:40:13 °° XE6-VANDER
-- Alteração na sintaxe do raiserror
-- V5080 ** VANDERLEI ++ 24/12/2020 17:43:37 °° VMVANDER
--
-- Substituição da função nativa [g e t d a t e ( )] pela Função customizada [Agora]
-- +Novos Comentários+
--
-- +Fim dos Comentários+

declare @Proximo Integer,
        @Limite  Integer,
        @MsgErro  varchar(2000)

begin Transaction

if not exists ( select  Id_Tipo from  Tc_Ger_Lanc  where  Id_Tipo = @nTipo)
begin
        insert Tc_Ger_Lanc (Id_Tipo,Numero_Livre, Local_Uso)
        values    (@nTipo,1,convert(char,dbo.Agora()))
end

--11/03/2009   para garantir que não será a unicidade
update  Tc_Ger_Lanc
Set        Numero_Livre = Numero_Livre
where    Id_Tipo = @nTipo

select  @nRetorno = Numero_Livre
from    Tc_Ger_Lanc
where    Id_Tipo = @nTipo

select    @Proximo = Numero_Livre + isnull(Incremento,1),
        @Limite  = isnull(Limite,0)
from    Tc_Ger_Lanc
where    Id_Tipo  = @nTipo
if    ( @nRetorno > @Limite ) and ( @Limite > 0 )
begin
        select @MsgErro = '*** Limite de Codigo Excedido... do lancto: '+ convert(varchar,@nTipo) +'  ***'
        goto Error
end

update  Tc_Ger_Lanc
Set        Numero_Livre = Numero_Livre + isnull(Incremento,1)
where    Id_Tipo = @nTipo

commit Transaction

return 0

Error:

rollback Transaction

select @nRetorno = null -- pra não retornar valor invalido

if isnull(@MsgErro,'') = ''
    select @MsgErro = '*** Não foi possivel gerar um novo lançamento. ***'

Raiserror (@MsgErro,  11, 1 )

return 1
