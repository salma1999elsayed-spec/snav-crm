using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class RemoveErpSyncState : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ErpSyncState",
                schema: "CRM");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ErpSyncState",
                schema: "CRM",
                columns: table => new
                {
                    Entity = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    FullRunPage = table.Column<int>(type: "int", nullable: true),
                    FullRunStartedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastError = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    LastErrorAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastFullRunAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastQuickRunAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ErpSyncState", x => x.Entity);
                });
        }
    }
}
