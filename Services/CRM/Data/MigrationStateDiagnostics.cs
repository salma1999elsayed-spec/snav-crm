using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;

namespace CRM.Data
{
    /// <summary>
    /// TEMPORARY, read-only. Logs where each tenant database keeps CRM's tables and migration history, so the
    /// SNav migration failures can be fixed without direct database access. Only runs SELECTs, never throws.
    /// Remove once the migration-history fix is in.
    /// </summary>
    public static class MigrationStateDiagnostics
    {
        const string Prefix = "[CRM-DB-CHECK]";

        // Tables created by the early (2023 / early 2025) migrations, which did not specify a schema.
        static readonly string[] TableNames =
        {
            "__EFMigrationsHistory", "Account", "AccountType", "Activity", "ActivityContactAttendee", "ActivityEmployeeAttendee",
            "ActivityPriority", "ActivityState", "ActivityType", "Contact", "DropDown", "Lead", "LeadSource", "LeadState",
            "LeadType", "Mail", "Meeting", "Opportunity", "OpportunityProduct", "OpportunityStage", "OpportunityType",
            "Sector", "Task", "TaskComment", "TaskPriority", "WeatherForecast",
        };

        public static async System.Threading.Tasks.Task LogAsync(DbContext context, CancellationToken cancellationToken)
        {
            string db = "?";
            try
            {
                var connection = context.Database.GetDbConnection();
                db = connection.Database;
                var wasClosed = connection.State != ConnectionState.Open;
                if (wasClosed)
                    await context.Database.OpenConnectionAsync(cancellationToken);
                try
                {
                    var user = await QueryAsync(connection,
                        "SELECT USER_NAME(), (SELECT default_schema_name FROM sys.database_principals WHERE name = USER_NAME()), " +
                        "(SELECT COUNT(*) FROM sys.tables WHERE schema_id = SCHEMA_ID(N'CRM'))", cancellationToken);
                    Write(db, $"user={user[0][0]} default_schema={user[0][1]} tables_in_CRM_schema={user[0][2]}");

                    var names = string.Join(",", TableNames.Select(n => $"N'{n}'"));
                    var tables = await QueryAsync(connection,
                        "SELECT s.name, t.name, CONVERT(nvarchar(19), t.create_date, 126) FROM sys.tables t " +
                        $"JOIN sys.schemas s ON s.schema_id = t.schema_id WHERE t.name IN ({names}) ORDER BY t.name, s.name",
                        cancellationToken);
                    foreach (var row in tables)
                        Write(db, $"table {row[0]}.{row[1]} created={row[2]}");

                    var crmMigrations = context.Database.GetMigrations().ToList();
                    var ids = crmMigrations.Count == 0 ? "N''" : string.Join(",", crmMigrations.Select(m => $"N'{m}'"));
                    foreach (var row in tables.Where(r => r[1] == "__EFMigrationsHistory"))
                    {
                        var table = $"[{row[0].Replace("]", "]]")}].[__EFMigrationsHistory]";
                        var counts = await QueryAsync(connection,
                            $"SELECT COUNT(*), SUM(CASE WHEN MigrationId IN ({ids}) THEN 1 ELSE 0 END), " +
                            $"MIN(CASE WHEN MigrationId IN ({ids}) THEN MigrationId END), " +
                            $"MAX(CASE WHEN MigrationId IN ({ids}) THEN MigrationId END) FROM {table}",
                            cancellationToken);
                        Write(db, $"history {row[0]}: total_rows={counts[0][0]} crm_rows={counts[0][1]}/{crmMigrations.Count} " +
                                  $"first_crm={counts[0][2]} last_crm={counts[0][3]}");
                    }
                }
                finally
                {
                    if (wasClosed)
                        await context.Database.CloseConnectionAsync();
                }
            }
            catch (Exception ex)
            {
                Write(db, $"check failed: {ex.GetType().Name}: {ex.Message}");
            }
        }

        static async System.Threading.Tasks.Task<List<string[]>> QueryAsync(DbConnection connection, string sql, CancellationToken cancellationToken)
        {
            await using var command = connection.CreateCommand();
            command.CommandText = sql;
            var rows = new List<string[]>();
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                var row = new string[reader.FieldCount];
                for (var i = 0; i < reader.FieldCount; i++)
                    row[i] = reader.IsDBNull(i) ? "NULL" : Convert.ToString(reader.GetValue(i)) ?? "NULL";
                rows.Add(row);
            }
            return rows;
        }

        static void Write(string db, string message) => Console.WriteLine($"{Prefix} db={db} {message}");
    }
}
