using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using BuildingBlocks.Core.Model;
using BuildingBlocks.EFCore;
using CRM.CustomFields;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace CRM.Audit
{
    /// <summary>
    /// Turns the pending changes of a save into audit rows, added to the same save (so they are written in the same
    /// transaction as the change, and roll back with it). Runs in ApplicationDbContext.SaveChanges*, before the base
    /// stamps tenant and audit columns. Only changes that go through the change tracker are seen: bulk SQL
    /// (ExecuteUpdate/ExecuteDelete, raw SQL) on CRM entities skips the audit log.
    /// </summary>
    public static class AuditCapture
    {
        public const int ValueMaxLength = 1000;

        /// <summary>Not audited: the log itself, and system tables that are logs or queues of their own.</summary>
        private static readonly HashSet<Type> SkippedEntities = new()
        {
            typeof(AuditLog),
            typeof(CRM.Models.RecordHistory),
            typeof(CRM.Webhooks.WebhookDelivery),
            typeof(CRM.Models.Notification),
            typeof(CRM.SendEmail.Models.SendEmail),
            // A conversation's content, not a change to CRM data (and personal data): never in the audit log.
            typeof(CRM.Conversations.ConversationMessage),
            // Workflow run history: a log of its own (the rules themselves are audited).
            typeof(CRM.Workflows.WorkflowExecutionLog),
        };

        /// <summary>Columns whose values never go in the audit log: only that they were set, changed or cleared.</summary>
        private static readonly Dictionary<Type, HashSet<string>> Redacted = new()
        {
            [typeof(CRM.Conversations.ChannelAccount)] = new(StringComparer.Ordinal) { nameof(CRM.Conversations.ChannelAccount.Credentials) },
        };

        public const string RedactedValue = "[redacted]";

        /// <summary>
        /// Columns not audited at all: a conversation's rolling counters, which every inbound message moves. An update
        /// that changes only these has no audit row.
        /// </summary>
        private static readonly Dictionary<Type, HashSet<string>> Ignored = new()
        {
            [typeof(CRM.Conversations.Conversation)] = new(StringComparer.Ordinal)
            {
                nameof(CRM.Conversations.Conversation.LastMessageAt),
                nameof(CRM.Conversations.Conversation.LastMessagePreview),
                nameof(CRM.Conversations.Conversation.UnreadCount),
                nameof(CRM.Conversations.Conversation.FirstInboundAt),
                nameof(CRM.Conversations.Conversation.LastInboundAt),
                nameof(CRM.Conversations.Conversation.LastInboundExternalId),
            },
        };

        /// <summary>Columns every row has, stamped by the context: never reported as changes.</summary>
        private static readonly HashSet<string> Boilerplate = new(StringComparer.Ordinal)
        {
            nameof(Aggregate<Guid>.TenantId),
            nameof(Aggregate<Guid>.CreatedAt),
            nameof(Aggregate<Guid>.CreatedBy),
            nameof(Aggregate<Guid>.LastModified),
            nameof(Aggregate<Guid>.LastModifiedBy),
        };

        /// <summary>Where a deleted record's name is looked for, in this order (FirstName + LastName after FullName).</summary>
        private static readonly string[] NameFields = { "Name", "FullName", "Subject", "Company", "Title", "Label", "Email", "Code" };

        private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
        {
            // Stored, not served as HTML: keep Arabic and other text readable.
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        };

        /// <summary>Refuses a save that would change or delete an audit row.</summary>
        public static void GuardAppendOnly(ChangeTracker tracker)
        {
            foreach (var entry in tracker.Entries<AuditLog>())
            {
                if (entry.State is EntityState.Modified or EntityState.Deleted)
                {
                    throw new InvalidOperationException(
                        $"CRM.AuditLog is append-only: audit row {entry.Entity.Id} cannot be {(entry.State == EntityState.Deleted ? "deleted" : "changed")}.");
                }
            }
        }

        /// <summary>Adds one audit row per created, really changed or deleted aggregate (unless <see cref="AuditSuppression"/> is on).</summary>
        public static void Capture(DbContext context, Func<AuditActor> actor)
        {
            if (AuditSuppression.IsActive)
            {
                return;
            }

            var entries = context.ChangeTracker.Entries()
                .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted
                            && e.Entity is IHasDomainEvents
                            && !SkippedEntities.Contains(e.Metadata.ClrType))
                .ToList();
            if (entries.Count == 0)
            {
                return;
            }

            var who = actor();
            var now = DateTime.UtcNow;

            // Custom field values are audited as part of their record: one Update of the record per save, fields
            // "cf.<key>". Values that go because their record is deleted are covered by the record's own Delete row.
            var values = entries.Where(e => e.Entity is CustomFieldValue).ToList();
            entries = entries.Except(values).ToList();
            var deletedRecords = entries.Where(e => e.State == EntityState.Deleted).Select(KeyOf).ToHashSet();
            foreach (var record in values
                         .Select(e => (Entry: e, Value: (CustomFieldValue)e.Entity))
                         .Where(x => !deletedRecords.Contains(x.Value.RecordId.ToString()))
                         .GroupBy(x => (x.Value.EntityType, x.Value.RecordId)))
            {
                var changes = record.Select(x => ValueChange(x.Entry, x.Value))
                    .Where(c => !string.Equals(c.Old, c.New, StringComparison.Ordinal))
                    .OrderBy(c => c.Field, StringComparer.Ordinal)
                    .ToList();
                if (changes.Count > 0)
                {
                    context.Add(NewRow(AuditActions.Update, who, record.Key.EntityType.ToString(), record.Key.RecordId.ToString(), changes, now));
                }
            }

            foreach (var entry in entries)
            {
                var (action, changes) = entry.State switch
                {
                    EntityState.Added => (AuditActions.Create, Created(entry)),
                    EntityState.Modified => (AuditActions.Update, Updated(entry)),
                    _ => (AuditActions.Delete, Deleted(entry)),
                };
                if (action == AuditActions.Update && changes.Count == 0)
                {
                    continue; // saved, but nothing a user could see changed
                }

                context.Add(NewRow(action, who, entry.Metadata.ClrType.Name, KeyOf(entry), changes, now));
            }
        }

        /// <summary>A new audit row; the tenant is stamped on save (and the save fails without one).</summary>
        public static AuditLog NewRow(string action, AuditActor actor, string? entityName, string? entityId,
            IReadOnlyCollection<AuditChange>? changes, DateTime at) => new()
        {
            Id = Guid.NewGuid(),
            CreatedAt = at,
            CreatedBy = actor.Id ?? "0",
            Action = action,
            ActorType = actor.Type,
            ActorId = actor.Id,
            ActorEmail = actor.Email,
            ActorName = actor.Name,
            IpAddress = actor.IpAddress,
            EntityName = entityName,
            EntityId = entityId,
            Changes = changes is { Count: > 0 } ? JsonSerializer.Serialize(changes, Json) : null,
            CorrelationId = actor.CorrelationId,
        };

        /// <summary>Reads a row's <see cref="AuditLog.Changes"/> back.</summary>
        public static IReadOnlyList<AuditChange> ParseChanges(string? changes) =>
            string.IsNullOrEmpty(changes) ? Array.Empty<AuditChange>() : JsonSerializer.Deserialize<List<AuditChange>>(changes, Json)!;

        /// <summary>A custom field value's change, before and after, as the parent record's field <c>cf.&lt;key&gt;</c>.</summary>
        private static AuditChange ValueChange(EntityEntry entry, CustomFieldValue value)
        {
            string? Of(Func<string, object?> read) => CustomFieldValue.Display(
                (string?)read(nameof(CustomFieldValue.TextValue)), (decimal?)read(nameof(CustomFieldValue.NumberValue)),
                (DateOnly?)read(nameof(CustomFieldValue.DateValue)), (bool?)read(nameof(CustomFieldValue.BoolValue)));
            var before = entry.State == EntityState.Added ? null : Of(p => entry.Property(p).OriginalValue);
            var after = entry.State == EntityState.Deleted ? null : Of(p => entry.Property(p).CurrentValue);
            return new AuditChange("cf." + value.Key, Clip(before), Clip(after));
        }

        private static List<AuditChange> Created(EntityEntry entry)
        {
            var changes = new List<AuditChange>();
            foreach (var property in entry.Properties)
            {
                if (IsSkipped(property)) continue;
                var value = Format(property.CurrentValue);
                if (string.IsNullOrEmpty(value)) continue;
                changes.Add(new AuditChange(property.Metadata.Name, null, Shown(entry, property, value)));
            }
            return changes;
        }

        private static List<AuditChange> Updated(EntityEntry entry)
        {
            var changes = new List<AuditChange>();
            foreach (var property in entry.Properties)
            {
                if (!property.IsModified || IsSkipped(property)) continue;
                var before = Format(property.OriginalValue);
                var after = Format(property.CurrentValue);
                if (string.Equals(before, after, StringComparison.Ordinal)) continue;
                changes.Add(new AuditChange(property.Metadata.Name, Shown(entry, property, before), Shown(entry, property, after)));
            }
            return changes;
        }

        /// <summary>The record's id is the row's EntityId; its name, when it has one, goes in the changes.</summary>
        private static List<AuditChange> Deleted(EntityEntry entry)
        {
            foreach (var field in NameFields)
            {
                var value = ValueOf(entry, field);
                if (!string.IsNullOrWhiteSpace(value))
                {
                    return new List<AuditChange> { new(field, Clip(value), null) };
                }
                if (field == "FullName")
                {
                    var name = $"{ValueOf(entry, "FirstName")} {ValueOf(entry, "LastName")}".Trim();
                    if (name.Length > 0)
                    {
                        return new List<AuditChange> { new("Name", Clip(name), null) };
                    }
                }
            }
            return new List<AuditChange>();
        }

        private static string? ValueOf(EntityEntry entry, string property) =>
            entry.Metadata.FindProperty(property) is null ? null : Format(entry.Property(property).OriginalValue);

        private static bool IsSkipped(PropertyEntry property) =>
            property.Metadata.IsPrimaryKey() || Boilerplate.Contains(property.Metadata.Name)
            || (Ignored.TryGetValue(property.EntityEntry.Metadata.ClrType, out var columns) && columns.Contains(property.Metadata.Name));

        private static string? KeyOf(EntityEntry entry)
        {
            var key = entry.Metadata.FindPrimaryKey();
            return key is null ? null : string.Join(",", key.Properties.Select(p => Format(entry.Property(p.Name).CurrentValue)));
        }

        private static string? Format(object? value) => value switch
        {
            null => null,
            string text => text,
            DateTime time => time.ToString("O", CultureInfo.InvariantCulture),
            DateTimeOffset time => time.ToString("O", CultureInfo.InvariantCulture),
            bool flag => flag ? "true" : "false",
            byte[] bytes => $"({bytes.Length} bytes)",
            IFormattable formattable => formattable.ToString(null, CultureInfo.InvariantCulture),
            _ => value.ToString(),
        };

        /// <summary>A value as the audit row keeps it: clipped, or <see cref="RedactedValue"/> for a redacted column.</summary>
        private static string? Shown(EntityEntry entry, PropertyEntry property, string? value) =>
            value is not null && Redacted.TryGetValue(entry.Metadata.ClrType, out var columns) && columns.Contains(property.Metadata.Name)
                ? RedactedValue
                : Clip(value);

        private static string? Clip(string? value) =>
            value is { Length: > ValueMaxLength } ? value[..ValueMaxLength] : value;
    }
}
