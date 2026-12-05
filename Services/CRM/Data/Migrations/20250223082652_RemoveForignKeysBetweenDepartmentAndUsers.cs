using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class RemoveForignKeysBetweenDepartmentAndUsers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Department_UserManagement_ManagerUserId",
                schema: "CRM",
                table: "Department");

            migrationBuilder.DropForeignKey(
                name: "FK_UserManagement_Department_DepartmentId",
                schema: "CRM",
                table: "UserManagement");

            migrationBuilder.DropIndex(
                name: "IX_UserManagement_DepartmentId",
                schema: "CRM",
                table: "UserManagement");

            migrationBuilder.DropIndex(
                name: "IX_Department_ManagerUserId",
                schema: "CRM",
                table: "Department");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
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

            migrationBuilder.AddForeignKey(
                name: "FK_Department_UserManagement_ManagerUserId",
                schema: "CRM",
                table: "Department",
                column: "ManagerUserId",
                principalSchema: "CRM",
                principalTable: "UserManagement",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_UserManagement_Department_DepartmentId",
                schema: "CRM",
                table: "UserManagement",
                column: "DepartmentId",
                principalSchema: "CRM",
                principalTable: "Department",
                principalColumn: "Id");
        }
    }
}
