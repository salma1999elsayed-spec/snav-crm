using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class ListViewColumnsSortAndDefault : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ColumnsJson",
                schema: "CRM",
                table: "ListView",
                type: "nvarchar(4000)",
                maxLength: 4000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SortDirection",
                schema: "CRM",
                table: "ListView",
                type: "nvarchar(4)",
                maxLength: 4,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SortField",
                schema: "CRM",
                table: "ListView",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ListViewDefault",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    EntityType = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    ViewKey = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ListViewDefault", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ListViewDefault_TenantId",
                schema: "CRM",
                table: "ListViewDefault",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "UX_ListViewDefault_TenantId_UserId_EntityType",
                schema: "CRM",
                table: "ListViewDefault",
                columns: new[] { "TenantId", "UserId", "EntityType" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ListViewDefault",
                schema: "CRM");

            migrationBuilder.DropColumn(
                name: "ColumnsJson",
                schema: "CRM",
                table: "ListView");

            migrationBuilder.DropColumn(
                name: "SortDirection",
                schema: "CRM",
                table: "ListView");

            migrationBuilder.DropColumn(
                name: "SortField",
                schema: "CRM",
                table: "ListView");
        }
    }
}
