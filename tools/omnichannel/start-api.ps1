# Starts the CRM API on http://localhost:5041 for local omnichannel testing:
#   - the Meta app's webhook secrets (WhatsApp, Facebook and Instagram share them) set to the local test values below,
#     so seed-ecommerce.js can sign deliveries exactly as Meta does (X-Hub-Signature-256);
#   - the Graph API base URLs pointed at mock-providers.js (http://localhost:5099), so health checks connect and
#     replies are "sent" without real tokens.
# These are throwaway local values, not secrets: never use them for a real Meta app. For real webhooks, set your own
# with user-secrets (see README.md) and start the API normally.
# Usage (PowerShell): .\tools\omnichannel\start-api.ps1 [-User manager|admin|rep] [-RealGraph]
param(
    [string]$User = 'manager',
    # Keep Meta's real Graph API (real tokens needed) instead of the local mock.
    [switch]$RealGraph
)

$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Get-Process CRM -ErrorAction SilentlyContinue | Stop-Process -Force

$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:DevAuth__AutoSignInUser = $User
$env:WhatsApp__AppSecret = 'local-dev-meta-app-secret'
$env:WhatsApp__VerifyToken = 'local-dev-verify-token'
if (-not $RealGraph) {
    $env:WhatsApp__GraphBaseUrl = 'http://localhost:5099'
    $env:Facebook__GraphBaseUrl = 'http://localhost:5099'
    $env:Instagram__GraphBaseUrl = 'http://localhost:5099'
}

Set-Location $repo
dotnet run --project Services/CRM --launch-profile http
