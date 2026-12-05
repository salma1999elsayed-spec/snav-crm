using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddDepartmentTable : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "DepartmentId",
                schema: "CRM",
                table: "UserManagement",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.CreateTable(
                name: "Department",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ManagerUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Department", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Department_UserManagement_ManagerUserId",
                        column: x => x.ManagerUserId,
                        principalSchema: "CRM",
                        principalTable: "UserManagement",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_UserManagement_DepartmentId",
                schema: "CRM",
                table: "UserManagement",
                column: "DepartmentId");

            migrationBuilder.CreateIndex(
                name: "IX_Department_ManagerUserId",
                schema: "CRM",
                table: "Department",
                column: "ManagerUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Department_TenantId",
                schema: "CRM",
                table: "Department",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_UserManagement_Department_DepartmentId",
                schema: "CRM",
                table: "UserManagement",
                column: "DepartmentId",
                principalSchema: "CRM",
                principalTable: "Department",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_UserManagement_Department_DepartmentId",
                schema: "CRM",
                table: "UserManagement");

            migrationBuilder.DropTable(
                name: "Department",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_UserManagement_DepartmentId",
                schema: "CRM",
                table: "UserManagement");

            migrationBuilder.AlterColumn<string>(
                name: "DepartmentId",
                schema: "CRM",
                table: "UserManagement",
                type: "nvarchar(max)",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);
        }
    }
}
