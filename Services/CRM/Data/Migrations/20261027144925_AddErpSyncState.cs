using System;
using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddErpSyncState : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ErpHash",
                schema: "CRM",
                table: "Quote",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ErpHash",
                schema: "CRM",
                table: "Order",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ErpSyncState",
                schema: "CRM",
                columns: table => new
                {
                    Entity = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    LastQuickRunAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastFullRunAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    FullRunStartedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    FullRunPage = table.Column<int>(type: "int", nullable: true),
                    LastErrorAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastError = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ErpSyncState", x => x.Entity);
                });
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ErpSyncState",
                schema: "CRM");

            migrationBuilder.DropColumn(
                name: "ErpHash",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "ErpHash",
                schema: "CRM",
                table: "Order");
        }
    }
}
