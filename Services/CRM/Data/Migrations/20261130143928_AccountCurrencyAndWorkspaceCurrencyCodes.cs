using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AccountCurrencyAndWorkspaceCurrencyCodes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Currency_Code",
                schema: "CRM",
                table: "Currency");

            migrationBuilder.AddColumn<string>(
                name: "CurrencyCode",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Currency_TenantId_Code",
                schema: "CRM",
                table: "Currency",
                columns: new[] { "TenantId", "Code" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Currency_TenantId_Code",
                schema: "CRM",
                table: "Currency");

            migrationBuilder.DropColumn(
                name: "CurrencyCode",
                schema: "CRM",
                table: "Account");

            migrationBuilder.CreateIndex(
                name: "IX_Currency_Code",
                schema: "CRM",
                table: "Currency",
                column: "Code",
                unique: true);
        }
    }
}
