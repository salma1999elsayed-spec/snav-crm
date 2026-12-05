using CRM.ActivityType;

using CRM.ActivityEmployeeAttendee;
using CRM.Activity;
using CRM.AccountType;
using CRM.ActivityPriority;
using CRM.Account;
using CRM.Contact;
using CRM.Sector;
using CRM.ActivityState;
using CRM.GrpcServices.asa.V1;
using CRM.GrpcServices.V1;
using CRM.GrpcServices2.V1;


using CRM.Mail;
using CRM.OpportunityStage;
using CRM.OpportunityType;
using CRM.Opportunity;
using CRM.Leads;
using CRM.TaskPriority;
using CRM.Task;
using CRM.GrpcServices.LeadSources.V1;
using CRM.GrpcServices.LeadStates.V1;
using CRM.GrpcServices.LeadTypes.V1;
using GNavCRM.ServiceRegistrationLibrary;
using CRM.SendEmail;
using CRM.GrpcServices.SendEmail.V1;
using CRM.Meeting;
using CRM.GrpcServices.Meeting.V1;
using CRM.GrpcServices.Currency.V1;
using CRM.OpportunityState;
using CRM.GrpcServices.OpportunityState.V1;
using CRM.ModuleParameters;
using CRM.GrpcServices.ModuleParameters.V1;
using CRM.UserManagement;
using CRM.GrpcServices.UserManagement.V1;
using CRM.Department;
using CRM.GrpcServices.Department.V1;
using CRM.GrpcServices.Dashboard.V1;
using CRM.GrpcServices.Campaign.V1;
using CRM.GrpcServices.CampaignMember.V1;
using CRM.GrpcServices.Catalog.V1;
using CRM.GrpcServices.Category.V1;
using CRM.GrpcServices.ProductCategory.V1;
using CRM.GrpcServices.Product.V1;
using CRM.GrpcServices.PriceBook.V1;
using CRM.GrpcServices.PricebookEntry.V1;
using CRM.GrpcServices.Industry.V1;
using CRM.GrpcServices.AccountClassification.V1;
using CRM.GrpcServices.AccountLifecycleStatus.V1;
using CRM.GrpcServices.ActivityLeadAttendee.V1;
using CRM.GrpcServices.ActivityContactAttendee.V1;

using CRM.GrpcServices.OpportunityContactRole.V1;
using CRM.GrpcServices.OpportunityProduct.V1;
using CRM.GrpcServices.Case.V1;
using CRM.GrpcServices.CaseArticle.V1;
using CRM.GrpcServices.CaseEscalation.V1;
using CRM.GrpcServices.EmailMessage.V1;
using CRM.GrpcServices.ListView.V1;
using CRM.GrpcServices.Note.V1;
using CRM.GrpcServices.RecordHistory.V1;
using CRM.GrpcServices.KnowledgeArticle.V1;
using CRM.GrpcServices.Queue.V1;
using CRM.GrpcServices.QueueMember.V1;
using CRM.GrpcServices.Quote.V1;
using CRM.GrpcServices.QuoteLineItem.V1;
using CRM.GrpcServices.DiscountApproval.V1;
using CRM.GrpcServices.Order.V1;
using CRM.GrpcServices.OrderLineItem.V1;
using CRM.GrpcServices.Contract.V1;
using CRM.GrpcServices.Invoice.V1;
using CRM.GrpcServices.Payment.V1;
using CRM.GrpcServices.Campaign.V1;
using CRM.GrpcServices.CampaignMember.V1;
using CRM.GrpcServices.Role.V1;
using CRM.GrpcServices.TaskComment.V1;
using CRM.GrpcServices.AssignmentRule.V1;
using CRM.GrpcServices.Attachment.V1;
using CRM.GrpcServices.Label.V1;
using CRM.GrpcServices.LabelAssignment.V1;
using CRM.GrpcServices.Notification.V1;
using CRM.GrpcServices.DropDown.V1;

namespace CRM
{
    public static class Constants
    {
        public const string ModuleName = "CRM";
        public const int MIN_PAGE_SIZE = 5;
        public const int MAX_PAGE_SIZE = 250;
        public const int DEFAULT_PAGE_SIZE = 10;
        public const int REQUISITION_NO_LENGTH = 8;
        public const int INQUIRY_NO_LENGTH = 8;
        public const int ORDER_NO_LENGTH = 8;

        public static IServiceCollection AddValidations(this IServiceCollection services, IConfiguration configuration, IWebHostEnvironment env)
        {


            services.AddScoped<IActivityTypeValidations, ActivityTypeValidations>();
            services.AddScoped<IAccountValidations, AccountValidations>();
            services.AddScoped<IActivityPriorityValidations, ActivityPriorityValidations>();
            services.AddScoped<IActivityStateValidations, ActivityStateValidations>();
            services.AddScoped<IAccountTypeValidations, AccountTypeValidations>();
            services.AddScoped<ISectorValidations, SectorValidations>();
            services.AddScoped<IActivityEmployeeAttendeeValidations, ActivityEmployeeAttendeeValidations>();
            services.AddScoped<IActivityValidations, ActivityValidations>();
            services.AddScoped<IContactValidations, ContactValidations>();
            services.AddScoped<ITaskPriorityValidations, TaskPriorityValidations>();
            services.AddScoped<ITaskValidations, TaskValidations>();
            services.AddScoped<IMailValidations, MailValidations>();
            services.AddScoped<IOpportunityStageValidations, OpportunityStageValidations>();
            services.AddScoped<IOpportunityTypeValidations, OpportunityTypeValidations>();
            services.AddScoped<IOpportunityValidations, OpportunityValidations>();
            services.AddScoped<IOpportunityStateValidations, OpportunityStateValidations>();
            services.AddScoped<ILeadValidations, LeadValidations>();
            services.AddScoped<ILeadSourceValidations, LeadSourceValidations>();
            services.AddScoped<ISendEmailValidations, SendEmailValidations>();
            services.AddScoped<IMeetingValidations, MeetingValidations>();
            services.AddScoped<IModuleParameterValidations, ModuleParameterValidations>();
            services.AddScoped<IUserManagementValidations, UserManagementValidations>();
            services.AddScoped<IDepartmentValidations, DepartmentValidations>();


            if (env.IsDevelopment())
            {
                services.AddHostedService<HostApplicationLifetimeEventsHostedService>();
            }

            return services;
        }

        public static WebApplication UseGRPC_Services(this WebApplication app)
        {

            app.MapGrpcService<GrpcActivityPriorityServer>();
            app.MapGrpcService<GrpcAccountTypeServer>();
            app.MapGrpcService<GrpcSectorServer>();
            app.MapGrpcService<GrpcActivityStateServer>();
            app.MapGrpcService<GrpcActivityTypeServer>();
            app.MapGrpcService<GrpcActivityEmployeeAttendeeServer>();
            app.MapGrpcService<GrpcActivityServer>();
            app.MapGrpcService<GrpcAccountServer>();
            app.MapGrpcService<GrpcContactServer>();
            app.MapGrpcService<GrpcTaskPriorityServer>();
            app.MapGrpcService<GrpcTaskServer>();
            app.MapGrpcService<GrpcMailServer>();
            app.MapGrpcService<GrpcOpportunityStageServer>();
            app.MapGrpcService<GrpcOpportunityTypeServer>();
            app.MapGrpcService<GrpcOpportunityServer>();
            app.MapGrpcService<GrpcOpportunityStateServer>();
            app.MapGrpcService<GrpcLeadServer>();
            app.MapGrpcService<GrpcLeadSourcesServer>();
            app.MapGrpcService<GrpcLeadStatesServer>();
            app.MapGrpcService<GrpcLeadTypesServer>();
            app.MapGrpcService<GrpcSendEmailServer>();
            app.MapGrpcService<GrpcMeetingServer>();
            app.MapGrpcService<GrpcModuleParametersServer>();
            app.MapGrpcService<GrpcUserManagementServer>();
            app.MapGrpcService<GrpcDepartmentServer>();
            app.MapGrpcService<GrpcDashboardServer>();
            app.MapGrpcService<GrpcCurrencyServer>();
            app.MapGrpcService<GrpcCampaignServer>();
            app.MapGrpcService<GrpcCampaignMemberServer>();
            app.MapGrpcService<GrpcCatalogServer>();
            app.MapGrpcService<GrpcCategoryServer>();
            app.MapGrpcService<GrpcProductCategoryServer>();
            app.MapGrpcService<GrpcProductServer>();
            app.MapGrpcService<GrpcPriceBookServer>();
            app.MapGrpcService<GrpcPricebookEntryServer>();

            // Account lookups and activity attendees: REST existed, gRPC is what the gateway reaches.
            app.MapGrpcService<GrpcIndustryServer>();
            app.MapGrpcService<GrpcAccountClassificationServer>();
            app.MapGrpcService<GrpcAccountLifecycleStatusServer>();
            app.MapGrpcService<GrpcActivityLeadAttendeeServer>();
            app.MapGrpcService<GrpcActivityContactAttendeeServer>();

            // New CRM Modules. Product, PriceBook, PricebookEntry, Campaign and CampaignMember are
            // mapped once, above: mapping a service twice gives every one of its calls two matching
            // endpoints, and ASP.NET answers them with an ambiguous-match error.
            app.MapGrpcService<GrpcOpportunityContactRoleServer>();
            app.MapGrpcService<GrpcOpportunityProductServer>();
            app.MapGrpcService<GrpcCaseServer>();
            app.MapGrpcService<GrpcCaseArticleServer>();
            app.MapGrpcService<GrpcCaseEscalationServer>();
            app.MapGrpcService<GrpcEmailMessageServer>();
            app.MapGrpcService<GrpcListViewServer>();
            app.MapGrpcService<GrpcNoteServer>();
            app.MapGrpcService<GrpcRecordHistoryServer>();
            app.MapGrpcService<GrpcKnowledgeArticleServer>();
            app.MapGrpcService<GrpcQueueServer>();
            app.MapGrpcService<GrpcQueueMemberServer>();
            app.MapGrpcService<GrpcQuoteServer>();
            app.MapGrpcService<GrpcQuoteLineItemServer>();
            app.MapGrpcService<GrpcDiscountApprovalServer>();
            app.MapGrpcService<GrpcOrderServer>();
            app.MapGrpcService<GrpcOrderLineItemServer>();
            app.MapGrpcService<GrpcContractServer>();
            app.MapGrpcService<GrpcInvoiceServer>();
            app.MapGrpcService<GrpcPaymentServer>();
            app.MapGrpcService<GrpcRoleServer>();
            app.MapGrpcService<GrpcTaskCommentServer>();
            app.MapGrpcService<GrpcAssignmentRuleServer>();
            app.MapGrpcService<GrpcAttachmentServer>();
            app.MapGrpcService<GrpcLabelServer>();
            app.MapGrpcService<GrpcLabelAssignmentServer>();
            app.MapGrpcService<GrpcNotificationServer>();
            app.MapGrpcService<GrpcDropDownServer>();

            return app;
        }


        public static Guid String_To_guid(this string value)
        {
            return Guid.TryParse(value, out var result) ? result : Guid.Empty;
        }

        /// <summary>
        /// A reference id, or null when the caller did not send one.
        /// </summary>
        /// <remarks>
        /// Use this for every optional foreign key. String_To_guid answers Guid.Empty for a
        /// missing or unparseable value, and saving Guid.Empty into an optional FK column names a
        /// row that does not exist, so SQL Server rejects the INSERT:
        /// "conflicted with the FOREIGN KEY constraint ... column 'Id'", which reaches the browser
        /// as a bare 500. That is what stopped lead conversion creating its Opportunity — the
        /// conversion sends no opportunityTypeId, because it does not ask for one.
        /// </remarks>
        public static Guid? String_To_guid_OrNull(this string value)
        {
            var id = value.String_To_guid();
            return id == Guid.Empty ? (Guid?)null : id;
        }
        public static string Guid_To_String(this Guid value)
        {
            return value.ToString();
        }

    }



}
