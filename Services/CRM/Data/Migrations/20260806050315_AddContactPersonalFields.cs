using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddContactPersonalFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Description",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FirstName",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LastName",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "LeadSourceId",
                schema: "CRM",
                table: "Contact",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "MailingCity",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "MailingCountry",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "MailingState",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "MailingStreet",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "MailingZip",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Owner",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReportsTo",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Salutation",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_Contact_LeadSourceId",
                schema: "CRM",
                table: "Contact",
                column: "LeadSourceId");

            migrationBuilder.AddForeignKey(
                name: "FK_Contact_LeadSource_LeadSourceId",
                schema: "CRM",
                table: "Contact",
                column: "LeadSourceId",
                principalSchema: "CRM",
                principalTable: "LeadSource",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Contact_LeadSource_LeadSourceId",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropIndex(
                name: "IX_Contact_LeadSourceId",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "Description",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "FirstName",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "LastName",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "LeadSourceId",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "MailingCity",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "MailingCountry",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "MailingState",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "MailingStreet",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "MailingZip",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "Owner",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "ReportsTo",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "Salutation",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "Status",
                schema: "CRM",
                table: "Contact");
        }
    }
}
