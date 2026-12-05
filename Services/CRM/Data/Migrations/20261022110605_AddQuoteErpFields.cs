using System;
using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddQuoteErpFields : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ErpId",
                schema: "CRM",
                table: "Quote",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ErpNo",
                schema: "CRM",
                table: "Quote",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "SentToErpAt",
                schema: "CRM",
                table: "Quote",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "WarehouseCode",
                schema: "CRM",
                table: "Quote",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "WarehouseErpId",
                schema: "CRM",
                table: "Quote",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Quote_ErpId",
                schema: "CRM",
                table: "Quote",
                column: "ErpId",
                unique: true,
                filter: "[ErpId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Quote_ErpId",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "ErpId",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "ErpNo",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "SentToErpAt",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "WarehouseCode",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "WarehouseErpId",
                schema: "CRM",
                table: "Quote");
        }
    }
}
