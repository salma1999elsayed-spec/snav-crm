using System;
using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddErpSalesOrders : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CurrencyCode",
                schema: "CRM",
                table: "Order",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ErpId",
                schema: "CRM",
                table: "Order",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ErpStatus",
                schema: "CRM",
                table: "Order",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ErpStatusAt",
                schema: "CRM",
                table: "Order",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "FromErp",
                schema: "CRM",
                table: "Order",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "PriceBookId",
                schema: "CRM",
                table: "Order",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Order_ErpId",
                schema: "CRM",
                table: "Order",
                column: "ErpId",
                unique: true,
                filter: "[ErpId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Order_ErpId",
                schema: "CRM",
                table: "Order");

            migrationBuilder.DropColumn(
                name: "CurrencyCode",
                schema: "CRM",
                table: "Order");

            migrationBuilder.DropColumn(
                name: "ErpId",
                schema: "CRM",
                table: "Order");

            migrationBuilder.DropColumn(
                name: "ErpStatus",
                schema: "CRM",
                table: "Order");

            migrationBuilder.DropColumn(
                name: "ErpStatusAt",
                schema: "CRM",
                table: "Order");

            migrationBuilder.DropColumn(
                name: "FromErp",
                schema: "CRM",
                table: "Order");

            migrationBuilder.DropColumn(
                name: "PriceBookId",
                schema: "CRM",
                table: "Order");
        }
    }
}
