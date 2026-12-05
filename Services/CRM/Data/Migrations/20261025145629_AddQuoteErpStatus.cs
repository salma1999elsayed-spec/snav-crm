using System;
using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddQuoteErpStatus : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ErpStatus",
                schema: "CRM",
                table: "Quote",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ErpStatusAt",
                schema: "CRM",
                table: "Quote",
                type: "datetime2",
                nullable: true);
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ErpStatus",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "ErpStatusAt",
                schema: "CRM",
                table: "Quote");
        }
    }
}
