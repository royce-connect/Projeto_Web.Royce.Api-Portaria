create procedure [dbo].[Sc_Ger_S_Arquivo]
@V_lstIdArquivo varchar(255)
AS
-- ACE4 TECNOLOGIA
-- V5553 ** ace4mac ++ 13/09/2022 09:54:29 °° VMAGUILERA
-- O sistema passa a considerar que pode gravar e ler os arquivos fora do SqlServer
-- V5582 ** Ace4Vander ++ 14/10/2022 16:04:53 °° VMVANDER
-- Adicionado outros tipos de documentos para impressão.
-- V6353 ** Ace4Vander ++ 19/07/2024 09:17:57 °° VM24VANDER
-- Alterado para ler até o banco Doc 9
-- V7266 ** Ace4Vander ++ 03/03/2026 17:37:10 °° DESKTOP-KVRGR7J
-- 03/03/03/2026 - Ace4Vander - Adicionado no retorno o tipo do arquivo
-- V7486 ** Ace4Vander ++ 07/09/2026 13:44:36 °° DESKTOP-KVRGR7J
-- 07/09/2026 - Ace4Vander - Adicinado o Tipo webp
-- V7488 ** Ace4Vander ++ 09/09/2026 09:29:33 °° DESKTOP-KVRGR7J
-- 09/09/2026 - Ace4Vander - Adicionado a possibilidade ter até 20 bancos Doc
-- +Novos Comentários+
--
-- +Fim dos Comentários+

set nocount on

declare @cSql            varchar(max),
        @NomeDBDoc        varchar(50),
        @Arq_Path        varchar(250),
        @Arq_Descricao  varchar(100),
        @Arq_TpArq        varchar(5),
        @Arq_TpArquivo    varchar(2),
        @npos            int

create table #TmpImg ( Descricao varchar(100), Id_TpArquivo int, TpArq varchar(5), TpAcao varchar(5),  Conteudo image)
create table #TmpId (Id_Arquivo int, id_seq_arquivo int identity(1,1) )
create table #TmpDBDoc ( NomeDB varchar(50))

insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc1'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc2'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc3'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc4'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc5'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc6'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc7'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc8'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc9'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc10'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc11'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc12'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc13'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc14'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc15'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc16'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc17'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc18'
insert    #TmpDBDoc select name from sys.databases where name  = db_name() + '_Doc19'

select  @V_lstIdArquivo = replace(isnull(@V_lstIdArquivo,'') + '|','||','|')
while charindex('|', @V_lstIdArquivo ) > 0
begin
        insert    #TmpId
        select  substring(@V_lstIdArquivo,1,charindex('|',@V_lstIdArquivo ) -1)

        select @V_lstIdArquivo = substring(@V_lstIdArquivo,charindex('|',@V_lstIdArquivo ) +1 , len(@V_lstIdArquivo) )
end

if  dbo.Padrao_String ('ARQ_DOC_GRAVAEXTERNO',0,'N') = 'S'
begin
        select @npos = 0
        while exists (select 'x' from #TmpId where id_seq_arquivo > @npos)
        begin
                select @npos = min(id_seq_arquivo) from #TmpId where id_seq_arquivo > @npos

                select    @Arq_Path        = isnull(d.caminho_fisico,''),
                        @Arq_Descricao    = isnull(d.Descricao,''),
                        @Arq_TpArq        = isnull(d.TpArq,''),
                        @Arq_TpArquivo    = isnull(d.Id_TpArquivo,'')
                from    Tc_Ger_Arquivo D
                where    D.Id_Arquivo in (select Id_Arquivo from  #TmpId where id_seq_arquivo = @npos )

                if @Arq_Path <> ''
                begin
                     begin TRY
                            select @cSql= 'select '''+@Arq_Descricao+''','''+@Arq_TpArquivo+''','''+@Arq_TpArq+''',* from OPENROWSET( BULK '''+@Arq_Path+''',   SINGLE_BLOB) as conteudo'

                            insert    #TmpImg
                            (        Descricao, Id_TpArquivo, TpArq,    Conteudo )
                            exec (    @cSql)
                    end TRY
                    begin CATCH
                            select @cSql= 'select '
                    end CATCH
                end
        end
end

select @NomeDBDoc = ''
while exists(select '*' from #TmpDBDoc where NomeDB > @NomeDBDoc)
begin
        select    @NomeDBDoc = min(NomeDB)
        from    #TmpDBDoc
        where    NomeDB > @NomeDBDoc

        if exists (select '*' from sys.databases with(NoLock) where name  = @NomeDBDoc)
        begin
                select @cSql= 'select P.Descricao, P.Id_TpArquivo, P.TpArq, D.Conteudo from ' + @NomeDBDoc
                            + '.dbo.Tc_Ger_Arquivo D with(NoLock) '
                            + ' Inner join Tc_Ger_Arquivo P with(NoLock) ON P.Id_Arquivo = D.Id_Arquivo '+
                            + ' where D.Id_Arquivo in (select Id_Arquivo from  #TmpId )'

                insert    #TmpImg
                (        Descricao, Id_TpArquivo, TpArq,    Conteudo )
                exec (    @cSql)
        end
end

drop table #TmpDBDoc

insert    #TmpImg
(        Descricao, Id_TpArquivo, TpArq,    Conteudo )
select    Descricao, Id_TpArquivo, TpArq,    Conteudo
from    Tc_Ger_Arquivo with(NoLock)
where    Id_Arquivo in (select Id_Arquivo from  #TmpId )

drop table #TmpId

delete    #TmpImg
where    Conteudo is null

update    #TmpImg
set        Descricao    = ltrim(rtrim(isnull(Descricao,''))),
        TpArq        = ltrim(rtrim(replace(isnull(TpArq,''),'.','')))

update    #TmpImg
set        Descricao = 'Arquivo'
where    Descricao = ''

--REMOVE A EXTENSAO
update    #TmpImg
set        Descricao = left(Descricao,len(Descricao) - (len(TpArq)+1))
where    right(Descricao, (len(TpArq)+1 ) )  = '.'+TpArq

if exists(select '*' from #TmpImg where charindex('\',Descricao) > 0 )
begin
        update    #TmpImg
        set        Descricao = reverse(substring(reverse(Descricao),1,charindex('\',reverse(Descricao)) - 1 ))
end

update    #TmpImg
set        TpAcao = rtrim(isnull(TpAcao,'')) + 'V' --V-Visualizar
where    TpArq in ('jpg','jpeg','bmp','gif','png','ico','webp','pdf','xls','xlsx','doc','docx','rtf','txt','csv','xml','sql','ini','mp3','wav')

update    #TmpImg
set        TpAcao = rtrim(isnull(TpAcao,'')) + 'I' --I-Imprimir
where    TpArq in ('pdf','doc','docx','rtf','txt')

update    #TmpImg
set        TpAcao = rtrim(isnull(TpAcao,'')) +'SE' --E-Email \ S-Salvar

select    Descricao, Id_TpArquivo, TpArq, TpAcao, Conteudo
from    #TmpImg
