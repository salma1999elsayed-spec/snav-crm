using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddProductPricebookPricebookEntry : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "PriceBookId",
                schema: "CRM",
                table: "Opportunity",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "PriceBook",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Currency = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    IsStandard = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PriceBook", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Product",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ArabicDescription = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ProductFamily = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Product", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "PricebookEntry",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PriceBookId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProductId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ListPrice = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PricebookEntry", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PricebookEntry_PriceBook_PriceBookId",
                        column: x => x.PriceBookId,
                        principalSchema: "CRM",
                        principalTable: "PriceBook",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_PricebookEntry_Product_ProductId",
                        column: x => x.ProductId,
                        principalSchema: "CRM",
                        principalTable: "Product",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Opportunity_PriceBookId",
                schema: "CRM",
                table: "Opportunity",
                column: "PriceBookId");

            migrationBuilder.CreateIndex(
                name: "IX_PriceBook_TenantId",
                schema: "CRM",
                table: "PriceBook",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_PricebookEntry_PriceBookId_ProductId",
                schema: "CRM",
                table: "PricebookEntry",
                columns: new[] { "PriceBookId", "ProductId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PricebookEntry_ProductId",
                schema: "CRM",
                table: "PricebookEntry",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_PricebookEntry_TenantId",
                schema: "CRM",
                table: "PricebookEntry",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_Product_Code",
                schema: "CRM",
                table: "Product",
                column: "Code",
                unique: true,
                filter: "[Code] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Product_TenantId",
                schema: "CRM",
                table: "Product",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_Opportunity_PriceBook_PriceBookId",
                schema: "CRM",
                table: "Opportunity",
                column: "PriceBookId",
                principalSchema: "CRM",
                principalTable: "PriceBook",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Opportunity_PriceBook_PriceBookId",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropTable(
                name: "PricebookEntry",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "PriceBook",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "Product",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Opportunity_PriceBookId",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropColumn(
                name: "PriceBookId",
                schema: "CRM",
                table: "Opportunity");
        }
    }
}
