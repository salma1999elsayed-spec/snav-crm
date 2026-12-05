using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddProductSkuAndPriceBookValidity : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Sku",
                schema: "CRM",
                table: "Product",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "UseStandardPrice",
                schema: "CRM",
                table: "PricebookEntry",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Description",
                schema: "CRM",
                table: "PriceBook",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ValidFrom",
                schema: "CRM",
                table: "PriceBook",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ValidTo",
                schema: "CRM",
                table: "PriceBook",
                type: "datetime2",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Sku",
                schema: "CRM",
                table: "Product");

            migrationBuilder.DropColumn(
                name: "UseStandardPrice",
                schema: "CRM",
                table: "PricebookEntry");

            migrationBuilder.DropColumn(
                name: "Description",
                schema: "CRM",
                table: "PriceBook");

            migrationBuilder.DropColumn(
                name: "ValidFrom",
                schema: "CRM",
                table: "PriceBook");

            migrationBuilder.DropColumn(
                name: "ValidTo",
                schema: "CRM",
                table: "PriceBook");
        }
    }
}
