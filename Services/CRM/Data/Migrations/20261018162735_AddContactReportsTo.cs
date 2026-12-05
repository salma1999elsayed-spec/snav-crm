using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddContactReportsTo : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ReportsToId",
                schema: "CRM",
                table: "Contact",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Contact_ReportsToId",
                schema: "CRM",
                table: "Contact",
                column: "ReportsToId");

            migrationBuilder.AddForeignKey(
                name: "FK_Contact_Contact_ReportsToId",
                schema: "CRM",
                table: "Contact",
                column: "ReportsToId",
                principalSchema: "CRM",
                principalTable: "Contact",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Contact_Contact_ReportsToId",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropIndex(
                name: "IX_Contact_ReportsToId",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "ReportsToId",
                schema: "CRM",
                table: "Contact");
        }
    }
}
