using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Hunter.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddAccounts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_XpEvents_CreatedAt",
                table: "XpEvents");

            migrationBuilder.DropIndex(
                name: "IX_TestAttempts_PackId_ChapterId_CreatedAt",
                table: "TestAttempts");

            migrationBuilder.DropIndex(
                name: "IX_StepCompletions_PackId_ChapterId_Step",
                table: "StepCompletions");

            migrationBuilder.DropIndex(
                name: "IX_StatPoints_PackId",
                table: "StatPoints");

            migrationBuilder.DropPrimaryKey(
                name: "PK_Settings",
                table: "Settings");

            migrationBuilder.DropIndex(
                name: "IX_RegionClears_PackId_RegionCode",
                table: "RegionClears");

            migrationBuilder.DropIndex(
                name: "IX_PenaltySkips_PackId_Day",
                table: "PenaltySkips");

            migrationBuilder.DropIndex(
                name: "IX_DailyQuests_PackId_Day",
                table: "DailyQuests");

            migrationBuilder.DropIndex(
                name: "IX_BossAttempts_PackId_RegionCode",
                table: "BossAttempts");

            // Ručno uklonjeno: EF bi ovde obrisao seed red (Id = 1). Red ostaje, dobija prazan UserId (podrazumevana
            // vrednost ispod) i preuzima ga prvi nalog zajedno sa napretkom (AccountService.EnsureOwnerAsync).

            migrationBuilder.DropColumn(
                name: "Id",
                table: "Settings");

            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "XpEvents",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "TestAttempts",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "StepCompletions",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "StatPoints",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "Settings",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "RegionClears",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "PenaltySkips",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "DailyQuests",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "BossAttempts",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddPrimaryKey(
                name: "PK_Settings",
                table: "Settings",
                column: "UserId");

            migrationBuilder.CreateTable(
                name: "AspNetRoles",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    NormalizedName = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    ConcurrencyStamp = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetRoles", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "AspNetUsers",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    UserName = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    NormalizedUserName = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    Email = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    NormalizedEmail = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    EmailConfirmed = table.Column<bool>(type: "boolean", nullable: false),
                    PasswordHash = table.Column<string>(type: "text", nullable: true),
                    SecurityStamp = table.Column<string>(type: "text", nullable: true),
                    ConcurrencyStamp = table.Column<string>(type: "text", nullable: true),
                    PhoneNumber = table.Column<string>(type: "text", nullable: true),
                    PhoneNumberConfirmed = table.Column<bool>(type: "boolean", nullable: false),
                    TwoFactorEnabled = table.Column<bool>(type: "boolean", nullable: false),
                    LockoutEnd = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    LockoutEnabled = table.Column<bool>(type: "boolean", nullable: false),
                    AccessFailedCount = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetUsers", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "AspNetRoleClaims",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    RoleId = table.Column<string>(type: "text", nullable: false),
                    ClaimType = table.Column<string>(type: "text", nullable: true),
                    ClaimValue = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetRoleClaims", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AspNetRoleClaims_AspNetRoles_RoleId",
                        column: x => x.RoleId,
                        principalTable: "AspNetRoles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "AspNetUserClaims",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    UserId = table.Column<string>(type: "text", nullable: false),
                    ClaimType = table.Column<string>(type: "text", nullable: true),
                    ClaimValue = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetUserClaims", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AspNetUserClaims_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "AspNetUserLogins",
                columns: table => new
                {
                    LoginProvider = table.Column<string>(type: "text", nullable: false),
                    ProviderKey = table.Column<string>(type: "text", nullable: false),
                    ProviderDisplayName = table.Column<string>(type: "text", nullable: true),
                    UserId = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetUserLogins", x => new { x.LoginProvider, x.ProviderKey });
                    table.ForeignKey(
                        name: "FK_AspNetUserLogins_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "AspNetUserRoles",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "text", nullable: false),
                    RoleId = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetUserRoles", x => new { x.UserId, x.RoleId });
                    table.ForeignKey(
                        name: "FK_AspNetUserRoles_AspNetRoles_RoleId",
                        column: x => x.RoleId,
                        principalTable: "AspNetRoles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_AspNetUserRoles_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "AspNetUserTokens",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "text", nullable: false),
                    LoginProvider = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    Value = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetUserTokens", x => new { x.UserId, x.LoginProvider, x.Name });
                    table.ForeignKey(
                        name: "FK_AspNetUserTokens_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_XpEvents_UserId_CreatedAt",
                table: "XpEvents",
                columns: new[] { "UserId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_TestAttempts_UserId_PackId_ChapterId_CreatedAt",
                table: "TestAttempts",
                columns: new[] { "UserId", "PackId", "ChapterId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_StepCompletions_UserId_PackId_ChapterId_Step",
                table: "StepCompletions",
                columns: new[] { "UserId", "PackId", "ChapterId", "Step" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_StatPoints_UserId_PackId",
                table: "StatPoints",
                columns: new[] { "UserId", "PackId" });

            migrationBuilder.CreateIndex(
                name: "IX_RegionClears_UserId_PackId_RegionCode",
                table: "RegionClears",
                columns: new[] { "UserId", "PackId", "RegionCode" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PenaltySkips_UserId_PackId_Day",
                table: "PenaltySkips",
                columns: new[] { "UserId", "PackId", "Day" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DailyQuests_UserId_PackId_Day",
                table: "DailyQuests",
                columns: new[] { "UserId", "PackId", "Day" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BossAttempts_UserId_PackId_RegionCode",
                table: "BossAttempts",
                columns: new[] { "UserId", "PackId", "RegionCode" });

            migrationBuilder.CreateIndex(
                name: "IX_AspNetRoleClaims_RoleId",
                table: "AspNetRoleClaims",
                column: "RoleId");

            migrationBuilder.CreateIndex(
                name: "RoleNameIndex",
                table: "AspNetRoles",
                column: "NormalizedName",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUserClaims_UserId",
                table: "AspNetUserClaims",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUserLogins_UserId",
                table: "AspNetUserLogins",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUserRoles_RoleId",
                table: "AspNetUserRoles",
                column: "RoleId");

            migrationBuilder.CreateIndex(
                name: "EmailIndex",
                table: "AspNetUsers",
                column: "NormalizedEmail");

            migrationBuilder.CreateIndex(
                name: "UserNameIndex",
                table: "AspNetUsers",
                column: "NormalizedUserName",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AspNetRoleClaims");

            migrationBuilder.DropTable(
                name: "AspNetUserClaims");

            migrationBuilder.DropTable(
                name: "AspNetUserLogins");

            migrationBuilder.DropTable(
                name: "AspNetUserRoles");

            migrationBuilder.DropTable(
                name: "AspNetUserTokens");

            migrationBuilder.DropTable(
                name: "AspNetRoles");

            migrationBuilder.DropTable(
                name: "AspNetUsers");

            migrationBuilder.DropIndex(
                name: "IX_XpEvents_UserId_CreatedAt",
                table: "XpEvents");

            migrationBuilder.DropIndex(
                name: "IX_TestAttempts_UserId_PackId_ChapterId_CreatedAt",
                table: "TestAttempts");

            migrationBuilder.DropIndex(
                name: "IX_StepCompletions_UserId_PackId_ChapterId_Step",
                table: "StepCompletions");

            migrationBuilder.DropIndex(
                name: "IX_StatPoints_UserId_PackId",
                table: "StatPoints");

            migrationBuilder.DropPrimaryKey(
                name: "PK_Settings",
                table: "Settings");

            migrationBuilder.DropIndex(
                name: "IX_RegionClears_UserId_PackId_RegionCode",
                table: "RegionClears");

            migrationBuilder.DropIndex(
                name: "IX_PenaltySkips_UserId_PackId_Day",
                table: "PenaltySkips");

            migrationBuilder.DropIndex(
                name: "IX_DailyQuests_UserId_PackId_Day",
                table: "DailyQuests");

            migrationBuilder.DropIndex(
                name: "IX_BossAttempts_UserId_PackId_RegionCode",
                table: "BossAttempts");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "XpEvents");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "TestAttempts");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "StepCompletions");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "StatPoints");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "Settings");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "RegionClears");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "PenaltySkips");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "DailyQuests");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "BossAttempts");

            migrationBuilder.AddColumn<int>(
                name: "Id",
                table: "Settings",
                type: "integer",
                nullable: false,
                defaultValue: 0)
                .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn);

            migrationBuilder.AddPrimaryKey(
                name: "PK_Settings",
                table: "Settings",
                column: "Id");

            migrationBuilder.InsertData(
                table: "Settings",
                columns: new[] { "Id", "ActivePackId", "DailyGoalMinutes", "Glow", "PenaltyEnabled", "ReduceMotion", "ScanLines", "Theme" },
                values: new object[] { 1, null, 60, true, true, false, true, "sistem" });

            migrationBuilder.CreateIndex(
                name: "IX_XpEvents_CreatedAt",
                table: "XpEvents",
                column: "CreatedAt");

            migrationBuilder.CreateIndex(
                name: "IX_TestAttempts_PackId_ChapterId_CreatedAt",
                table: "TestAttempts",
                columns: new[] { "PackId", "ChapterId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_StepCompletions_PackId_ChapterId_Step",
                table: "StepCompletions",
                columns: new[] { "PackId", "ChapterId", "Step" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_StatPoints_PackId",
                table: "StatPoints",
                column: "PackId");

            migrationBuilder.CreateIndex(
                name: "IX_RegionClears_PackId_RegionCode",
                table: "RegionClears",
                columns: new[] { "PackId", "RegionCode" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PenaltySkips_PackId_Day",
                table: "PenaltySkips",
                columns: new[] { "PackId", "Day" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DailyQuests_PackId_Day",
                table: "DailyQuests",
                columns: new[] { "PackId", "Day" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BossAttempts_PackId_RegionCode",
                table: "BossAttempts",
                columns: new[] { "PackId", "RegionCode" });
        }
    }
}
