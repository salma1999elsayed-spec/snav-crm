using System.Globalization;
using System.Text;

namespace CRM.Audit
{
    /// <summary>
    /// The audit CSV: UTF-8 with a BOM (Excel then reads it as UTF-8), CRLF line ends, RFC 4180 quoting, one line per
    /// field change (a row without changes gets one line with the change columns empty). Cells a spreadsheet would
    /// run as a formula are neutralised.
    /// </summary>
    public static class AuditCsv
    {
        public static readonly string[] Header =
        {
            "CreatedAtUtc", "Action", "ActorType", "ActorId", "ActorEmail", "ActorName", "IpAddress",
            "EntityName", "EntityId", "Field", "OldValue", "NewValue", "CorrelationId", "AuditId",
        };

        private static readonly char[] FormulaStarts = { '=', '+', '-', '@', '\t', '\r' };
        private static readonly char[] NeedsQuotes = { ',', '"', '\r', '\n' };

        /// <summary>Writes the BOM, the header and every row (rows already ordered and limited by the caller).</summary>
        public static async System.Threading.Tasks.Task WriteAsync(Stream output, IAsyncEnumerable<AuditLog> rows, CancellationToken ct)
        {
            await using var writer = new StreamWriter(output, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false), bufferSize: 16 * 1024)
            {
                NewLine = "\r\n",
            };
            await writer.WriteAsync('﻿');
            await writer.WriteLineAsync(Line(Header));
            await foreach (var row in rows.WithCancellation(ct))
            {
                foreach (var line in Lines(row))
                {
                    await writer.WriteLineAsync(line);
                }
            }
            await writer.FlushAsync(ct);
        }

        /// <summary>The CSV lines of one audit row.</summary>
        public static IEnumerable<string> Lines(AuditLog row)
        {
            var changes = AuditCapture.ParseChanges(row.Changes);
            var at = DateTime.SpecifyKind(row.CreatedAt, DateTimeKind.Utc).ToString("O", CultureInfo.InvariantCulture);
            if (changes.Count == 0)
            {
                yield return Line(Cells(row, at, null));
                yield break;
            }
            foreach (var change in changes)
            {
                yield return Line(Cells(row, at, change));
            }
        }

        /// <summary>
        /// One cell: neutralised when it starts like a formula (=, +, -, @, tab, CR get a leading apostrophe), then
        /// quoted when it holds a comma, quote or line break (quotes doubled).
        /// </summary>
        public static string Cell(string? value)
        {
            if (string.IsNullOrEmpty(value))
            {
                return string.Empty;
            }
            if (Array.IndexOf(FormulaStarts, value[0]) >= 0)
            {
                value = "'" + value;
            }
            return value.IndexOfAny(NeedsQuotes) >= 0 ? "\"" + value.Replace("\"", "\"\"") + "\"" : value;
        }

        private static string?[] Cells(AuditLog row, string at, AuditChange? change) => new[]
        {
            at, row.Action, row.ActorType, row.ActorId, row.ActorEmail, row.ActorName, row.IpAddress,
            row.EntityName, row.EntityId, change?.Field, change?.Old, change?.New, row.CorrelationId, row.Id.ToString(),
        };

        private static string Line(IEnumerable<string?> cells) => string.Join(",", cells.Select(Cell));
    }
}
