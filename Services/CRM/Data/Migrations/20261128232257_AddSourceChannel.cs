using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddSourceChannel : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SourceChannel",
                schema: "CRM",
                table: "Opportunity",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Unknown");

            migrationBuilder.AddColumn<string>(
                name: "SourceChannel",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Unknown");

            // Best-effort attribution of the existing rows (linked conversations, the "Web" lead source, the lead an
            // opportunity was converted from); the rest stay Unknown. See CRM.Shared.SourceChannelBackfill.
            migrationBuilder.Sql(CRM.Shared.SourceChannelBackfill.Sql);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SourceChannel",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropColumn(
                name: "SourceChannel",
                schema: "CRM",
                table: "Lead");
        }
    }
}
