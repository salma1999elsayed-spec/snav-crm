using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Auth.Migrations
{
    /// <inheritdoc />
    public partial class AddPortalContactLink : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ContactId",
                schema: "auth",
                table: "Users",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Users_ContactId",
                schema: "auth",
                table: "Users",
                column: "ContactId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Users_ContactId",
                schema: "auth",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "ContactId",
                schema: "auth",
                table: "Users");
        }
    }
}
