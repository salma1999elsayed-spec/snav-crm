using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddErpIdForErpSync : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ErpId",
                schema: "CRM",
                table: "Product",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ErpId",
                schema: "CRM",
                table: "PriceBook",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ErpId",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Product_ErpId",
                schema: "CRM",
                table: "Product",
                column: "ErpId",
                unique: true,
                filter: "[ErpId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_PriceBook_ErpId",
                schema: "CRM",
                table: "PriceBook",
                column: "ErpId",
                unique: true,
                filter: "[ErpId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Account_ErpId",
                schema: "CRM",
                table: "Account",
                column: "ErpId",
                unique: true,
                filter: "[ErpId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Product_ErpId",
                schema: "CRM",
                table: "Product");

            migrationBuilder.DropIndex(
                name: "IX_PriceBook_ErpId",
                schema: "CRM",
                table: "PriceBook");

            migrationBuilder.DropIndex(
                name: "IX_Account_ErpId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "ErpId",
                schema: "CRM",
                table: "Product");

            migrationBuilder.DropColumn(
                name: "ErpId",
                schema: "CRM",
                table: "PriceBook");

            migrationBuilder.DropColumn(
                name: "ErpId",
                schema: "CRM",
                table: "Account");
        }
    }
}
