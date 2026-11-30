create or alter procedure [dbo].[Sc_Ger_S_Portaria_Doc_Entrada]
    @V_Documento    char(14)
as

-- ACE4 TECNOLOGIA
-- V4968 ** LEANDRO ++ 14/07/2020 09:53:34 °° VMAGUILERA \ VMLEANDRO
-- primeira publicação
-- V4972 ** LEANDRO ++ 17/07/2020 15:07:54 °° VMLEANDRO
-- alterado top 1  para max
-- +Novos Comentários+
--
-- +Fim dos Comentários+
declare @V_lstIdArquivo varchar(255)

/*select    D.Id_Arquivo,
        A.Conteudo
from    Tc_Ger_Portaria_Doc    D with(NoLock)
        Inner join    Tc_Ger_Arquivo A with(NoLock) On A.Id_Arquivo = D.Id_Arquivo
where    D.Documento = @V_Documento
order by D.Id_Arquivo*/

--create table #TmpImg ( Descricao varchar(100), TpArq varchar(5), TpAcao varchar(5),  Conteudo image)

set @V_lstIdArquivo = (select max(D.Id_Arquivo) from Tc_Ger_Portaria_Doc D with(NoLock) where D.Documento = @V_Documento)

exec [Sc_Ger_S_Arquivo] @V_lstIdArquivo

/*select    D.Id_Arquivo
into #Retorno
from    Tc_Ger_Portaria_Doc    D with(NoLock)
where    D.Documento = @V_Documento

select @V_lstIdArquivo = Id_Arquivo
from #Retorno

insert #TmpImg ( Descricao , TpArq , TpAcao ,  Conteudo )
exec [Sc_Ger_S_Arquivo] @V_lstIdArquivo

select id_arquivo,conteudo
from #Retorno , #TmpImg*/
