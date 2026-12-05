using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddActivityThreads : Migration
    {
        private static readonly string[] Tables = { "Task", "Activity", "EmailMessage" };

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            foreach (var table in Tables)
            {
                migrationBuilder.AddColumn<Guid>(
                    name: "ParentTaskId",
                    schema: "CRM",
                    table: table,
                    type: "uniqueidentifier",
                    nullable: true);

                migrationBuilder.CreateIndex(
                    name: $"IX_{table}_ParentTaskId",
                    schema: "CRM",
                    table: table,
                    column: "ParentTaskId");
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            foreach (var table in Tables)
            {
                migrationBuilder.DropIndex(name: $"IX_{table}_ParentTaskId", schema: "CRM", table: table);
                migrationBuilder.DropColumn(name: "ParentTaskId", schema: "CRM", table: table);
            }
        }
    }
}
