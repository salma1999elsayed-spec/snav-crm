using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddIndustry : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Industry",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    Description = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    ArabicDescription = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Industry", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Account_IndustryId",
                schema: "CRM",
                table: "Account",
                column: "IndustryId");

            migrationBuilder.CreateIndex(
                name: "IX_Industry_TenantId",
                schema: "CRM",
                table: "Industry",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_Account_Industry_IndustryId",
                schema: "CRM",
                table: "Account",
                column: "IndustryId",
                principalSchema: "CRM",
                principalTable: "Industry",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Account_Industry_IndustryId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropTable(
                name: "Industry",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Account_IndustryId",
                schema: "CRM",
                table: "Account");
        }
    }
}
