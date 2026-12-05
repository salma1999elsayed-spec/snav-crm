/*
  CRM migration check after the ERP merge (PR #141, merged 2026-10-21). Run it once per tenant database.

  Why: #141 moved CRM onto the KitSys BuildingBlocks, which keep EF's migration history in
  CRM.__EFMigrationsHistory (commit 2c1c214 removed the override that kept it in dbo.__EFMigrationsHistory).
  A database whose history is still in dbo looks to EF as if no migration ran: on startup it re-runs the
  2023 migrations, the first one fails (its tables exist), and no newer migration is applied. The code then
  reads columns those migrations add, and the database does not have them:
    - /crm/leads             -> Invalid column name 'ConvertedContactId' / 'ConvertedOpportunityId'
    - Contacts/v1/page (500) -> Contact.ErpId (AddErpIdToContact), ReportsToId, StatusDetails ...
  #141 also dropped the [Migration] attribute of 20261007222614_AddCatalogsAndCategories and
  20261008093629_AddProductSkuAndPriceBookValidity (restored on fix/crm-migrations-after-erp-merge).

  What it does:
    1. Always (read only): where the history is (dbo and CRM), how many of CRM's 85 migrations each records,
       which ones CRM.__EFMigrationsHistory is missing, and whether the columns the errors name exist.
    2. Only with @Apply = 1: copies CRM's own rows (the ids below, nothing of other services) from
       dbo.__EFMigrationsHistory into CRM.__EFMigrationsHistory, creating it if needed. It changes no table
       and no data. Restart the CRM service afterwards: it then applies only the migrations still pending.

  Run it with @Apply = 0 first and send the output; apply only when CRM.__EFMigrationsHistory is missing
  rows that dbo.__EFMigrationsHistory has.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @Apply bit = 0;   -- 0 = report only, 1 = copy the history rows

DECLARE @Crm TABLE (MigrationId nvarchar(150) PRIMARY KEY);
INSERT @Crm (MigrationId) VALUES
 (N'20231210194217_MAccountType'),
 (N'20231210194419_MActivityPriority'),
 (N'20231210194458_MActivityState'),
 (N'20231210194540_MActivityType'),
 (N'20231210194726_MLeadSource'),
 (N'20231210194756_MLeadState'),
 (N'20231210194824_MLeadType'),
 (N'20231210195126_MOpportunityStage'),
 (N'20231210195155_MOpportunityType'),
 (N'20231210195227_MSector'),
 (N'20231210195549_MTaskPriority'),
 (N'20231210195809_MAccount'),
 (N'20231210195900_MContact'),
 (N'20231210201213_MLead'),
 (N'20231210201329_MOpportunity_With_OpportunityProduct'),
 (N'20231210201749_MActivity'),
 (N'20231210201854_MTask'),
 (N'20231210201927_MTaskComment'),
 (N'20231210202044_MMail'),
 (N'20231210202124_MActivityContactAttendee'),
 (N'20231210202145_MActivityEmployeeAttendee'),
 (N'20250206120326_UpgradeToNet8'),
 (N'20250209113723_AddSendEmailTable'),
 (N'20250210061537_AddMeetingTable'),
 (N'20250212091346_ConvertBytsToStringInActivityTable'),
 (N'20250212113138_ConvertFileColumnFromBytsToStringInTaskTable'),
 (N'20250218104413_AddOpportunityStateTable'),
 (N'20250219080826_AddModuleParameterTable'),
 (N'20250219085209_AddUserManagementTable'),
 (N'20250220062017_UpdateUserTable'),
 (N'20250220064453_AddDepartmentTable'),
 (N'20250223082652_RemoveForignKeysBetweenDepartmentAndUsers'),
 (N'20250302081729_AddIsConvertedFromLeadToOpportunityTable'),
 (N'20250306090846_AddMeetUrlColumnToMeetTable'),
 (N'20260806004612_AddLeadPersonalAndAddressFields'),
 (N'20260806035916_AddLeadIsConverted'),
 (N'20260806050315_AddContactPersonalFields'),
 (N'20260806062250_AddAccountNewFields'),
 (N'20260806071818_AddAccountClassification'),
 (N'20260806075114_AddAccountLifecycleStatus'),
 (N'20260806124454_AddIndustry'),
 (N'20260806193742_AddOpportunityPhase1Fields'),
 (N'20260808014634_AddProductPricebookPricebookEntry'),
 (N'20260808184907_RebuildOpportunityProduct'),
 (N'20260808204230_AddActivityOpportunityIdAndLeadAttendee'),
 (N'20260808220352_AddAttachment'),
 (N'20260808222829_AddLabelAndLabelAssignment'),
 (N'20260808231513_AddListView'),
 (N'20260808233721_AddQueueAndQueueMember'),
 (N'20260809002327_AddAssignmentRuleTable'),
 (N'20260809015915_AddCampaignAndCampaignMember'),
 (N'20260809023929_AddCaseEntity'),
 (N'20260809233141_AddTaskUpdatesAndEmailMessage'),
 (N'20260810000212_AddCalendarSupport'),
 (N'20260810011429_AddQuotesAndOpportunityContactRoles'),
 (N'20260810151611_AddDiscountApproval'),
 (N'20260810205454_AddCurrencyModule'),
 (N'20260810215352_AddRoleAndUserManagementRoleId'),
 (N'20260811110939_AddNotificationModule'),
 (N'20260811145043_AddOrderContractValidationRules'),
 (N'20260811151926_ClosedWonAutomationCheck'),
 (N'20260811155728_AddCaseArticleAndFullLeadConversion'),
 (N'20260923232322_AddInvoiceAndPayment'),
 (N'20261007222614_AddCatalogsAndCategories'),
 (N'20261008093629_AddProductSkuAndPriceBookValidity'),
 (N'20261010171123_AddKnowledgeArticleFieldsAndQueueObjects'),
 (N'20261011120000_AddNotesAndAttachmentContent'),
 (N'20261011150000_AddAccountContactDeactivation'),
 (N'20261011180000_AddRecordHistory'),
 (N'20261011190000_AddTaskCaseId'),
 (N'20261013120000_AddActivityThreads'),
 (N'20261013200000_AddOpportunityPrimaryCampaign'),
 (N'20261014062144_RemoveWeatherForecast'),
 (N'20261014090000_AddAccountPrimaryContact'),
 (N'20261014113559_AddErpIdForErpSync'),
 (N'20261014170106_AddContactStatusDetails'),
 (N'20261014190909_AddLeadPrimaryCampaign'),
 (N'20261015055507_AddErpIdToContact'),
 (N'20261018162735_AddContactReportsTo'),
 (N'20261018184742_AddLeadConversionLinksAndActivityRollup'),
 (N'20261018192638_ConvertedLeadActivitiesOnConvertedAccount'),
 (N'20261019213449_ConvertedLeadAddressOntoContactAndAccount'),
 (N'20261019223857_ActivityContactAndLead'),
 (N'20261019232957_AccountFeedAndContractTerms'),
 (N'20261020082256_ActivityLocationRelatedAndReminders');

PRINT N'-- Database: ' + DB_NAME();

DECLARE @HasDbo bit = CASE WHEN OBJECT_ID(N'dbo.__EFMigrationsHistory', N'U') IS NULL THEN 0 ELSE 1 END;
DECLARE @HasCrm bit = CASE WHEN OBJECT_ID(N'CRM.__EFMigrationsHistory', N'U') IS NULL THEN 0 ELSE 1 END;

DECLARE @Dbo TABLE (MigrationId nvarchar(150) PRIMARY KEY, ProductVersion nvarchar(32));
DECLARE @InCrm TABLE (MigrationId nvarchar(150) PRIMARY KEY);
IF @HasDbo = 1
    INSERT @Dbo EXEC (N'SELECT h.MigrationId, h.ProductVersion FROM dbo.__EFMigrationsHistory h');
IF @HasCrm = 1
    INSERT @InCrm EXEC (N'SELECT h.MigrationId FROM CRM.__EFMigrationsHistory h');

PRINT N'-- dbo.__EFMigrationsHistory: ' + CASE WHEN @HasDbo = 1
    THEN CAST((SELECT COUNT(*) FROM @Dbo d JOIN @Crm c ON c.MigrationId = d.MigrationId) AS nvarchar(10)) + N' of CRM''s rows'
    ELSE N'missing' END;
PRINT N'-- CRM.__EFMigrationsHistory: ' + CASE WHEN @HasCrm = 1
    THEN CAST((SELECT COUNT(*) FROM @InCrm i JOIN @Crm c ON c.MigrationId = i.MigrationId) AS nvarchar(10)) + N' of CRM''s rows'
    ELSE N'missing' END;
PRINT N'-- CRM migrations in the code: ' + CAST((SELECT COUNT(*) FROM @Crm) AS nvarchar(10));

DECLARE @line nvarchar(400);
DECLARE missing CURSOR LOCAL FAST_FORWARD FOR
    SELECT c.MigrationId + CASE WHEN d.MigrationId IS NULL THEN N'' ELSE N'   (in dbo history)' END
    FROM @Crm c LEFT JOIN @InCrm i ON i.MigrationId = c.MigrationId LEFT JOIN @Dbo d ON d.MigrationId = c.MigrationId
    WHERE i.MigrationId IS NULL ORDER BY c.MigrationId;
OPEN missing;
FETCH NEXT FROM missing INTO @line;
IF @@FETCH_STATUS = 0 PRINT N'-- Not in CRM.__EFMigrationsHistory:';
WHILE @@FETCH_STATUS = 0 BEGIN PRINT N'--   ' + @line; FETCH NEXT FROM missing INTO @line; END
CLOSE missing; DEALLOCATE missing;

-- The columns and tables the errors name.
SELECT what, CASE WHEN present = 1 THEN N'present' ELSE N'MISSING' END AS state FROM (VALUES
    (N'CRM.Lead.ConvertedContactId',     CASE WHEN COL_LENGTH(N'CRM.Lead', N'ConvertedContactId') IS NULL THEN 0 ELSE 1 END),
    (N'CRM.Lead.ConvertedOpportunityId', CASE WHEN COL_LENGTH(N'CRM.Lead', N'ConvertedOpportunityId') IS NULL THEN 0 ELSE 1 END),
    (N'CRM.Contact.ErpId',               CASE WHEN COL_LENGTH(N'CRM.Contact', N'ErpId') IS NULL THEN 0 ELSE 1 END),
    (N'CRM.Contact.ReportsToId',         CASE WHEN COL_LENGTH(N'CRM.Contact', N'ReportsToId') IS NULL THEN 0 ELSE 1 END),
    (N'CRM.Contact.StatusDetails',       CASE WHEN COL_LENGTH(N'CRM.Contact', N'StatusDetails') IS NULL THEN 0 ELSE 1 END),
    (N'CRM.Account.ErpId',               CASE WHEN COL_LENGTH(N'CRM.Account', N'ErpId') IS NULL THEN 0 ELSE 1 END),
    (N'CRM.Product.ErpId',               CASE WHEN COL_LENGTH(N'CRM.Product', N'ErpId') IS NULL THEN 0 ELSE 1 END),
    (N'CRM.Catalog (table)',             CASE WHEN OBJECT_ID(N'CRM.Catalog', N'U') IS NULL THEN 0 ELSE 1 END),
    (N'CRM.Category (table)',            CASE WHEN OBJECT_ID(N'CRM.Category', N'U') IS NULL THEN 0 ELSE 1 END)
) AS c(what, present);

DECLARE @ToCopy int = (SELECT COUNT(*) FROM @Dbo d JOIN @Crm c ON c.MigrationId = d.MigrationId
                       WHERE NOT EXISTS (SELECT 1 FROM @InCrm i WHERE i.MigrationId = d.MigrationId));
PRINT N'-- CRM rows to copy from dbo into CRM.__EFMigrationsHistory: ' + CAST(@ToCopy AS nvarchar(10));

IF @Apply = 1 AND @ToCopy > 0
BEGIN
    BEGIN TRANSACTION;
    IF OBJECT_ID(N'CRM.__EFMigrationsHistory', N'U') IS NULL
        EXEC (N'CREATE TABLE CRM.__EFMigrationsHistory (MigrationId nvarchar(150) NOT NULL CONSTRAINT PK___EFMigrationsHistory PRIMARY KEY, ProductVersion nvarchar(32) NOT NULL);');
    DECLARE @copy nvarchar(max) = N'INSERT CRM.__EFMigrationsHistory (MigrationId, ProductVersion) SELECT d.MigrationId, d.ProductVersion FROM dbo.__EFMigrationsHistory d WHERE d.MigrationId IN ('
        + (SELECT STRING_AGG(CAST(N'N''' + MigrationId + N'''' AS nvarchar(max)), N',') FROM @Crm)
        + N') AND NOT EXISTS (SELECT 1 FROM CRM.__EFMigrationsHistory c WHERE c.MigrationId = d.MigrationId);';
    EXEC sys.sp_executesql @copy;
    COMMIT;
    PRINT N'-- Copied. Restart the CRM service so it applies the migrations still pending.';
END
ELSE IF @Apply = 1
    PRINT N'-- Nothing to copy.';
ELSE
    PRINT N'-- Report only. Set @Apply = 1 to copy the rows.';
