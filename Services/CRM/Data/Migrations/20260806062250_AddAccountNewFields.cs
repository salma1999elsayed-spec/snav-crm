using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddAccountNewFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "AccountClassificationId",
                schema: "CRM",
                table: "Account",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "AccountLifecycleStatusId",
                schema: "CRM",
                table: "Account",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BillingCity",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BillingCountry",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BillingState",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BillingStreet",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BillingZip",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "IndustryId",
                schema: "CRM",
                table: "Account",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Name",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ParentAccountId",
                schema: "CRM",
                table: "Account",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ShippingCity",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ShippingCountry",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ShippingState",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ShippingStreet",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ShippingZip",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Account_ParentAccountId",
                schema: "CRM",
                table: "Account",
                column: "ParentAccountId");

            migrationBuilder.AddForeignKey(
                name: "FK_Account_Account_ParentAccountId",
                schema: "CRM",
                table: "Account",
                column: "ParentAccountId",
                principalSchema: "CRM",
                principalTable: "Account",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Account_Account_ParentAccountId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropIndex(
                name: "IX_Account_ParentAccountId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "AccountClassificationId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "AccountLifecycleStatusId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "BillingCity",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "BillingCountry",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "BillingState",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "BillingStreet",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "BillingZip",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "IndustryId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "Name",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "ParentAccountId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "ShippingCity",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "ShippingCountry",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "ShippingState",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "ShippingStreet",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "ShippingZip",
                schema: "CRM",
                table: "Account");
        }
    }
}
