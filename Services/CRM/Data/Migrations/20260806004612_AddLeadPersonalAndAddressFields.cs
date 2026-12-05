using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddLeadPersonalAndAddressFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "AnnualRevenue",
                schema: "CRM",
                table: "Lead",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "City",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Company",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Country",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Email",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "EmailOptOut",
                schema: "CRM",
                table: "Lead",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "FirstName",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Industry",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LastName",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "NumberOfEmployees",
                schema: "CRM",
                table: "Lead",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Phone",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Salutation",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StateProvince",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Street",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Title",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Website",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ZipPostalCode",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(max)",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AnnualRevenue",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "City",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "Company",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "Country",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "Email",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "EmailOptOut",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "FirstName",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "Industry",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "LastName",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "NumberOfEmployees",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "Phone",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "Salutation",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "StateProvince",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "Street",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "Title",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "Website",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "ZipPostalCode",
                schema: "CRM",
                table: "Lead");
        }
    }
}
