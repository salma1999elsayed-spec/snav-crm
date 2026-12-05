using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddRoleAndUserManagementRoleId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "RoleId",
                schema: "CRM",
                table: "UserManagement",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Role",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ParentRoleId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Role", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Role_Role_ParentRoleId",
                        column: x => x.ParentRoleId,
                        principalSchema: "CRM",
                        principalTable: "Role",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_UserManagement_RoleId",
                schema: "CRM",
                table: "UserManagement",
                column: "RoleId");

            migrationBuilder.CreateIndex(
                name: "IX_Role_ParentRoleId",
                schema: "CRM",
                table: "Role",
                column: "ParentRoleId");

            migrationBuilder.CreateIndex(
                name: "IX_Role_TenantId",
                schema: "CRM",
                table: "Role",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_UserManagement_Role_RoleId",
                schema: "CRM",
                table: "UserManagement",
                column: "RoleId",
                principalSchema: "CRM",
                principalTable: "Role",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_UserManagement_Role_RoleId",
                schema: "CRM",
                table: "UserManagement");

            migrationBuilder.DropTable(
                name: "Role",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_UserManagement_RoleId",
                schema: "CRM",
                table: "UserManagement");

            migrationBuilder.DropColumn(
                name: "RoleId",
                schema: "CRM",
                table: "UserManagement");
        }
    }
}
