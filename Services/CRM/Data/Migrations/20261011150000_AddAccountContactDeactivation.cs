using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddAccountContactDeactivation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Every account there today is active.
            migrationBuilder.AddColumn<bool>(
                name: "IsActive",
                schema: "CRM",
                table: "Account",
                type: "bit",
                nullable: false,
                defaultValue: true);

            foreach (var table in new[] { "Account", "Contact" })
            {
                migrationBuilder.AddColumn<string>(
                    name: "DeactivationReason",
                    schema: "CRM",
                    table: table,
                    type: "nvarchar(250)",
                    maxLength: 250,
                    nullable: true);

                migrationBuilder.AddColumn<DateTime>(
                    name: "DeactivatedAt",
                    schema: "CRM",
                    table: table,
                    type: "datetime2",
                    nullable: true);

                migrationBuilder.AddColumn<string>(
                    name: "DeactivatedBy",
                    schema: "CRM",
                    table: table,
                    type: "nvarchar(250)",
                    maxLength: 250,
                    nullable: true);
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "IsActive", schema: "CRM", table: "Account");

            foreach (var table in new[] { "Account", "Contact" })
            {
                migrationBuilder.DropColumn(name: "DeactivationReason", schema: "CRM", table: table);
                migrationBuilder.DropColumn(name: "DeactivatedAt", schema: "CRM", table: table);
                migrationBuilder.DropColumn(name: "DeactivatedBy", schema: "CRM", table: table);
            }
        }
    }
}
