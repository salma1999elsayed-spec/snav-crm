using BuildingBlocks.Core.Model;
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Workflows
{
    /// <summary>What starts a workflow rule.</summary>
    public enum WorkflowTrigger
    {
        /// <summary>A lead was created (any path: Leads/v1, web-to-lead, a conversation's create-lead, gRPC).</summary>
        LeadCreated,
        /// <summary>A customer's message arrived on a channel (one event per conversation per delivery, its newest message).</summary>
        InboundMessageReceived,
    }

    /// <summary>What a workflow rule does when its conditions match.</summary>
    public enum WorkflowAction
    {
        /// <summary>Assigns the lead / conversation to one user, or round robin among active staff.</summary>
        AssignOwner,
        /// <summary>Creates a task due in N hours or days, linked to the lead, or to the conversation and its records.</summary>
        CreateFollowUpTask,
        /// <summary>Queues an automated reply on the conversation (InboundMessageReceived only), with loop guards.</summary>
        SendAutoReply,
    }

    public enum WorkflowRunStatus
    {
        Succeeded,
        Skipped,
        Failed,
    }

    /// <summary>
    /// A workspace's automation rule (CRM.WorkflowRule): when <see cref="Trigger"/> happens and every condition matches,
    /// do <see cref="Action"/> with <see cref="ActionConfig"/>. Rules of one trigger run in <see cref="ExecutionOrder"/>
    /// (then creation). Conditions and action configuration are stored as normalized JSON (see WorkflowDefinitions).
    /// Audited like other records.
    /// </summary>
    public record WorkflowRule : Aggregate<Guid>
    {
        public const int NameMaxLength = 100;
        public const int JsonMaxLength = 4000;

        public string Name { get; set; } = string.Empty;

        public bool IsEnabled { get; set; } = true;

        public WorkflowTrigger Trigger { get; set; }

        /// <summary>JSON array of <c>{ field, operator, value }</c>; all must match. "[]": always.</summary>
        public string Conditions { get; set; } = "[]";

        public WorkflowAction Action { get; set; }

        /// <summary>JSON object; its shape depends on <see cref="Action"/>.</summary>
        public string ActionConfig { get; set; } = "{}";

        public int ExecutionOrder { get; set; }

        /// <summary>
        /// Round robin's cursor: the user this rule assigned last. Moved with a conditional update (never through the
        /// change tracker), so it is not audited and two runs at once do not pick from the same position.
        /// </summary>
        public string? LastAssignedUserId { get; set; }
    }

    /// <summary>
    /// One run of one rule (CRM.WorkflowExecutionLog): which event, which record, and what happened. Only rules whose
    /// conditions matched are recorded. <see cref="Summary"/> is fixed text plus ids: never message text, customer
    /// details, credentials or exception messages. Not audited (a log of its own).
    /// </summary>
    public record WorkflowExecutionLog : Aggregate<Guid>
    {
        public const int SummaryMaxLength = 500;

        /// <summary>The rule (no foreign key: the log outlives a deleted rule; <see cref="RuleName"/> is copied).</summary>
        public Guid RuleId { get; set; }

        public string RuleName { get; set; } = string.Empty;

        public WorkflowTrigger Trigger { get; set; }

        public WorkflowAction Action { get; set; }

        /// <summary>"Lead" or "Conversation".</summary>
        public string EntityType { get; set; } = string.Empty;

        public Guid EntityId { get; set; }

        public WorkflowRunStatus Status { get; set; }

        public string Summary { get; set; } = string.Empty;
    }

    public sealed class EfConfigWorkflowRule : DomainEfConfigBase<WorkflowRule>
    {
        public override void Configure(EntityTypeBuilder<WorkflowRule> entity)
        {
            base.Configure(entity);
            entity.ToTable("WorkflowRule");
            entity.Property(x => x.Name).IsRequired().HasMaxLength(WorkflowRule.NameMaxLength);
            entity.Property(x => x.Trigger).HasConversion<string>().HasMaxLength(40).IsRequired();
            entity.Property(x => x.Action).HasConversion<string>().HasMaxLength(40).IsRequired();
            entity.Property(x => x.Conditions).IsRequired().HasMaxLength(WorkflowRule.JsonMaxLength);
            entity.Property(x => x.ActionConfig).IsRequired().HasMaxLength(WorkflowRule.JsonMaxLength);
            entity.Property(x => x.IsEnabled).HasDefaultValue(true);
            entity.Property(x => x.LastAssignedUserId).HasMaxLength(250);
            entity.HasIndex(x => new { x.TenantId, x.Trigger, x.IsEnabled, x.ExecutionOrder })
                .HasDatabaseName("IX_WorkflowRule_TenantId_Trigger_IsEnabled_ExecutionOrder");
        }
    }

    public sealed class EfConfigWorkflowExecutionLog : DomainEfConfigBase<WorkflowExecutionLog>
    {
        public override void Configure(EntityTypeBuilder<WorkflowExecutionLog> entity)
        {
            base.Configure(entity);
            entity.ToTable("WorkflowExecutionLog");
            entity.Property(x => x.RuleName).IsRequired().HasMaxLength(WorkflowRule.NameMaxLength);
            entity.Property(x => x.Trigger).HasConversion<string>().HasMaxLength(40).IsRequired();
            entity.Property(x => x.Action).HasConversion<string>().HasMaxLength(40).IsRequired();
            entity.Property(x => x.EntityType).IsRequired().HasMaxLength(40);
            entity.Property(x => x.Status).HasConversion<string>().HasMaxLength(20).IsRequired();
            entity.Property(x => x.Summary).IsRequired().HasMaxLength(WorkflowExecutionLog.SummaryMaxLength);
            entity.HasIndex(x => new { x.TenantId, x.CreatedAt }).HasDatabaseName("IX_WorkflowExecutionLog_TenantId_CreatedAt");
            entity.HasIndex(x => new { x.TenantId, x.RuleId, x.CreatedAt }).HasDatabaseName("IX_WorkflowExecutionLog_TenantId_RuleId_CreatedAt");
        }
    }
}
