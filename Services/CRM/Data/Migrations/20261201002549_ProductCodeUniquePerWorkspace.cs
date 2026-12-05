using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class ProductCodeUniquePerWorkspace : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // A blank code is no code: it must not collide with another product's blank code.
            migrationBuilder.Sql("UPDATE [CRM].[Product] SET [Code] = NULL WHERE LTRIM(RTRIM([Code])) = '';");

            migrationBuilder.DropIndex(
                name: "IX_Product_Code",
                schema: "CRM",
                table: "Product");

            migrationBuilder.CreateIndex(
                name: "IX_Product_TenantId_Code",
                schema: "CRM",
                table: "Product",
                columns: new[] { "TenantId", "Code" },
                unique: true,
                filter: "[Code] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Product_TenantId_Code",
                schema: "CRM",
                table: "Product");

            migrationBuilder.CreateIndex(
                name: "IX_Product_Code",
                schema: "CRM",
                table: "Product",
                column: "Code",
                unique: true,
                filter: "[Code] IS NOT NULL");
        }
    }
}
