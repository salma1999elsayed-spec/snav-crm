using System;
using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddErpSalesInvoices : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Invoice_OrderId",
                schema: "CRM",
                table: "Invoice");

            migrationBuilder.AlterColumn<Guid>(
                name: "OrderId",
                schema: "CRM",
                table: "Invoice",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddColumn<string>(
                name: "ErpId",
                schema: "CRM",
                table: "Invoice",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ErpPaidAmount",
                schema: "CRM",
                table: "Invoice",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ErpStatus",
                schema: "CRM",
                table: "Invoice",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ErpStatusAt",
                schema: "CRM",
                table: "Invoice",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "FromErp",
                schema: "CRM",
                table: "Invoice",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateIndex(
                name: "IX_Invoice_ErpId",
                schema: "CRM",
                table: "Invoice",
                column: "ErpId",
                unique: true,
                filter: "[ErpId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Invoice_OrderId",
                schema: "CRM",
                table: "Invoice",
                column: "OrderId",
                unique: true,
                filter: "[OrderId] IS NOT NULL AND [FromErp] = 0");
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Invoice_ErpId",
                schema: "CRM",
                table: "Invoice");

            migrationBuilder.DropIndex(
                name: "IX_Invoice_OrderId",
                schema: "CRM",
                table: "Invoice");

            migrationBuilder.DropColumn(
                name: "ErpId",
                schema: "CRM",
                table: "Invoice");

            migrationBuilder.DropColumn(
                name: "ErpPaidAmount",
                schema: "CRM",
                table: "Invoice");

            migrationBuilder.DropColumn(
                name: "ErpStatus",
                schema: "CRM",
                table: "Invoice");

            migrationBuilder.DropColumn(
                name: "ErpStatusAt",
                schema: "CRM",
                table: "Invoice");

            migrationBuilder.DropColumn(
                name: "FromErp",
                schema: "CRM",
                table: "Invoice");

            migrationBuilder.AlterColumn<Guid>(
                name: "OrderId",
                schema: "CRM",
                table: "Invoice",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Invoice_OrderId",
                schema: "CRM",
                table: "Invoice",
                column: "OrderId",
                unique: true);
        }
    }
}
