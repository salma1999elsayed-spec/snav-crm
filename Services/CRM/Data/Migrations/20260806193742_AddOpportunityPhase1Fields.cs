using Microsoft.EntityFrameworkCore.Migrations;
#nullable disable
namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddOpportunityPhase1Fields : Migration
    {
        /// <inheritdoc />  
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "Amount",
                schema: "CRM",
                table: "Opportunity",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ForecastCategory",
                schema: "CRM",
                table: "Opportunity",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LeadSource",
                schema: "CRM",
                table: "Opportunity",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Name",
                schema: "CRM",
                table: "Opportunity",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "NextStep",
                schema: "CRM",
                table: "Opportunity",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Probability",
                schema: "CRM",
                table: "Opportunity",
                type: "int",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Amount",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropColumn(
                name: "ForecastCategory",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropColumn(
                name: "LeadSource",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropColumn(
                name: "Name",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropColumn(
                name: "NextStep",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropColumn(
                name: "Probability",
                schema: "CRM",
                table: "Opportunity");
        }
    }
}
