using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddAccountLifecycleStatus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AccountLifecycleStatus",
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
                    table.PrimaryKey("PK_AccountLifecycleStatus", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Account_AccountLifecycleStatusId",
                schema: "CRM",
                table: "Account",
                column: "AccountLifecycleStatusId");

            migrationBuilder.CreateIndex(
                name: "IX_AccountLifecycleStatus_TenantId",
                schema: "CRM",
                table: "AccountLifecycleStatus",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_Account_AccountLifecycleStatus_AccountLifecycleStatusId",
                schema: "CRM",
                table: "Account",
                column: "AccountLifecycleStatusId",
                principalSchema: "CRM",
                principalTable: "AccountLifecycleStatus",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Account_AccountLifecycleStatus_AccountLifecycleStatusId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropTable(
                name: "AccountLifecycleStatus",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Account_AccountLifecycleStatusId",
                schema: "CRM",
                table: "Account");
        }
    }
}
