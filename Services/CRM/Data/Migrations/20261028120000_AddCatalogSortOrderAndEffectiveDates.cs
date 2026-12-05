using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <summary>
    /// A catalog's and a category's display priority (SortOrder, 0 for the rows already there, so
    /// they keep sorting by name), and a catalog's optional effective dates for seasonal targeting.
    /// </summary>
    public partial class AddCatalogSortOrderAndEffectiveDates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                schema: "CRM",
                table: "Catalog",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTime>(
                name: "EffectiveStartDate",
                schema: "CRM",
                table: "Catalog",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "EffectiveEndDate",
                schema: "CRM",
                table: "Catalog",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                schema: "CRM",
                table: "Category",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "SortOrder", schema: "CRM", table: "Catalog");
            migrationBuilder.DropColumn(name: "EffectiveStartDate", schema: "CRM", table: "Catalog");
            migrationBuilder.DropColumn(name: "EffectiveEndDate", schema: "CRM", table: "Catalog");
            migrationBuilder.DropColumn(name: "SortOrder", schema: "CRM", table: "Category");
        }
    }
}
