<#
.SYNOPSIS
  Prepares MyCRM on this machine for REAL WhatsApp, Facebook Messenger, Instagram and e-mail accounts.

.DESCRIPTION
  Nothing secret is written in this script, passed on a command line or printed. Secrets are read from hidden prompts,
  or from environment variables when you set them first (handy to re-run):

    App-level (stored in the API's user-secrets, %APPDATA%\Microsoft\UserSecrets\mycrm-crm-api\secrets.json,
    outside the repo; the same file `dotnet user-secrets` writes):
      WhatsApp:AppSecret     $env:MYCRM_META_APP_SECRET    Meta app › App settings › Basic › App secret
      WhatsApp:VerifyToken   $env:MYCRM_META_VERIFY_TOKEN  any long random string (generated when left empty,
                                                           copied to the clipboard for Meta's webhook settings)
      Webhooks:PublicBaseUrl -PublicBaseUrl                your tunnel, e.g. https://abc.trycloudflare.com
    Facebook and Instagram use the WhatsApp section's app secret and verify token (one Meta app). Only if they are
    separate Meta apps: -SeparateApps asks for Facebook:* and Instagram:* too.

    Per channel (sent to the running API, which keeps them encrypted in the database; -Channels):
      WhatsApp   phone number id + access token      $env:MYCRM_WHATSAPP_TOKEN
      Facebook   Page id + Page access token          $env:MYCRM_FACEBOOK_TOKEN
      Instagram  account id + access token            $env:MYCRM_INSTAGRAM_TOKEN
      Email      mailbox + SMTP (+ IMAP) password     $env:MYCRM_SMTP_PASSWORD, $env:MYCRM_IMAP_PASSWORD

.EXAMPLE
  # 1. app secrets and the tunnel address (prompts), then start the API without any mock
  .\tools\omnichannel\configure-real-channels.ps1 -PublicBaseUrl https://abc.trycloudflare.com
  .\tools\omnichannel\configure-real-channels.ps1 -Start
  # 2. in another window, with the API running: create / update the channels (prompts) and check their health
  .\tools\omnichannel\configure-real-channels.ps1 -Channels
  # what is set (names only)
  .\tools\omnichannel\configure-real-channels.ps1 -Show
#>
param(
    # Your tunnel's https address (cloudflared / ngrok); saved as Webhooks:PublicBaseUrl.
    [string]$PublicBaseUrl,
    # Skip the Meta app secret / verify token prompts (only the other steps).
    [switch]$SkipMeta,
    # Facebook and Instagram are separate Meta apps: ask for their own secrets too.
    [switch]$SeparateApps,
    # Create or update the real channels through the running API and check their health.
    [switch]$Channels,
    # Only these channel types with -Channels (default: ask for each).
    [ValidateSet('WhatsApp', 'Facebook', 'Instagram', 'Email')][string[]]$Only,
    # Start the API normally: no mock Graph URLs, no local test secrets (the user-secrets above apply).
    [switch]$Start,
    # Which keys are set (names only, never values), then stop.
    [switch]$Show,
    # Remove the local mock settings from user-secrets (WhatsApp/Facebook/Instagram:GraphBaseUrl), if any.
    [switch]$ClearMockGraph,
    [string]$Api = 'http://localhost:5041',
    [string]$Tenant = '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc',
    [string]$DevUser = 'manager'
)

$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$secretsFile = Join-Path $env:APPDATA 'Microsoft\UserSecrets\mycrm-crm-api\secrets.json'

# ---- user-secrets (the file dotnet user-secrets manages: flat "Section:Key" names) ----

function Read-Secrets {
    $map = [ordered]@{}
    if (Test-Path $secretsFile) {
        $text = [IO.File]::ReadAllText($secretsFile)
        if ($text.Trim()) {
            $json = $text | ConvertFrom-Json
            foreach ($p in $json.PSObject.Properties) { $map[$p.Name] = [string]$p.Value }
        }
    }
    return $map
}

function Write-Secrets($map) {
    New-Item -ItemType Directory -Force -Path (Split-Path $secretsFile) | Out-Null
    $json = ($map | ConvertTo-Json -Depth 2)
    [IO.File]::WriteAllText($secretsFile, $json, (New-Object Text.UTF8Encoding $false))
}

function Show-Keys {
    $map = Read-Secrets
    if ($map.Count -eq 0) { Write-Host 'No user-secrets set for the API.'; return }
    Write-Host 'User-secrets set for the API (names only):'
    foreach ($k in $map.Keys) { Write-Host "  $k" }
}

function Read-Plain([string]$prompt, [string]$envName, [switch]$AllowEmpty) {
    if ($envName -and (Test-Path "env:$envName") -and (Get-Item "env:$envName").Value) {
        Write-Host "  $prompt : from `$env:$envName"
        return (Get-Item "env:$envName").Value
    }
    $secure = Read-Host -AsSecureString -Prompt "  $prompt (hidden$(if ($AllowEmpty) { ', Enter to skip' }))"
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    if (-not $value -and -not $AllowEmpty) { throw "$prompt is required." }
    return $value
}

function New-VerifyToken {
    $bytes = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return 'mycrm-' + (([BitConverter]::ToString($bytes)) -replace '-', '').ToLowerInvariant()
}

if ($Show) { Show-Keys; return }

if ($Start) {
    # The mock settings of start-api.ps1 are process environment variables: never in this API process.
    foreach ($name in 'WhatsApp__GraphBaseUrl', 'Facebook__GraphBaseUrl', 'Instagram__GraphBaseUrl',
                      'WhatsApp__AppSecret', 'WhatsApp__VerifyToken', 'Facebook__AppSecret', 'Facebook__VerifyToken',
                      'Instagram__AppSecret', 'Instagram__VerifyToken') {
        Remove-Item "env:$name" -ErrorAction SilentlyContinue
    }
    $map = Read-Secrets
    if (-not $map.Contains('WhatsApp:AppSecret') -or -not $map.Contains('WhatsApp:VerifyToken')) {
        Write-Warning 'WhatsApp:AppSecret / WhatsApp:VerifyToken are not set: the Meta callbacks will answer 404. Run this script without -Start first.'
    }
    if (-not $map.Contains('Webhooks:PublicBaseUrl')) { Write-Warning 'Webhooks:PublicBaseUrl is not set (Live setup cannot show full callback URLs or test the tunnel).' }
    Get-Process CRM -ErrorAction SilentlyContinue | Stop-Process -Force
    $env:ASPNETCORE_ENVIRONMENT = 'Development'
    $env:DevAuth__AutoSignInUser = $DevUser
    Set-Location $repo
    Write-Host "Starting the API on $Api (real Meta Graph API, dev auto sign-in as $DevUser)..."
    dotnet run --project Services/CRM --launch-profile http
    return
}

# ---- 1. app-level user-secrets ----

if (-not $Channels -or $PublicBaseUrl -or $ClearMockGraph) {
    $map = Read-Secrets
    $changed = @()

    if ($PublicBaseUrl) {
        $uri = $null
        if (-not [Uri]::TryCreate($PublicBaseUrl.TrimEnd('/'), [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -ne 'https') {
            throw 'PublicBaseUrl must be an https address, e.g. https://abc.trycloudflare.com'
        }
        $map['Webhooks:PublicBaseUrl'] = $PublicBaseUrl.TrimEnd('/'); $changed += 'Webhooks:PublicBaseUrl'
    }

    if ($ClearMockGraph) {
        foreach ($k in 'WhatsApp:GraphBaseUrl', 'Facebook:GraphBaseUrl', 'Instagram:GraphBaseUrl') {
            if ($map.Contains($k)) { $map.Remove($k); $changed += "$k (removed)" }
        }
    }

    if (-not $SkipMeta -and -not $Channels) {
        Write-Host 'Meta app (WhatsApp, Facebook Messenger and Instagram share it):'
        $map['WhatsApp:AppSecret'] = Read-Plain 'Meta app secret' 'MYCRM_META_APP_SECRET'; $changed += 'WhatsApp:AppSecret'
        $verify = Read-Plain 'Webhook verify token' 'MYCRM_META_VERIFY_TOKEN' -AllowEmpty
        if (-not $verify) {
            if ($map.Contains('WhatsApp:VerifyToken')) { $verify = $map['WhatsApp:VerifyToken']; Write-Host '  verify token: kept the one already set' }
            else { $verify = New-VerifyToken; Write-Host '  verify token: generated' }
        }
        $map['WhatsApp:VerifyToken'] = $verify; $changed += 'WhatsApp:VerifyToken'
        if (-not $env:MYCRM_META_VERIFY_TOKEN) {
            # Typed, kept or generated: on the clipboard for Meta's webhook settings (never printed).
            try { Set-Clipboard -Value $verify; Write-Host '  The verify token is on the clipboard: paste it into Meta › Webhooks › Verify token.' }
            catch { Write-Host "  (No clipboard here: copy WhatsApp:VerifyToken from $secretsFile yourself.)" }
        }

        if ($SeparateApps) {
            foreach ($section in 'Facebook', 'Instagram') {
                Write-Host "$section (separate Meta app; Enter to use the WhatsApp one):"
                $secret = Read-Plain "$section app secret" "MYCRM_$($section.ToUpper())_APP_SECRET" -AllowEmpty
                if ($secret) {
                    $map["${section}:AppSecret"] = $secret; $map["${section}:VerifyToken"] = $verify
                    $changed += "${section}:AppSecret", "${section}:VerifyToken"
                }
            }
        }
    }

    if ($changed.Count -gt 0) {
        Write-Secrets $map
        Write-Host "Saved to the API's user-secrets: $($changed -join ', ')"
        Write-Host 'Restart the API for them to apply:  .\tools\omnichannel\configure-real-channels.ps1 -Start'
    }
}

# ---- 2. channels, through the running API (credentials are encrypted there) ----

if ($Channels) {
    try { Invoke-RestMethod "$Api/health" -TimeoutSec 10 | Out-Null } catch { throw "The API is not answering on $Api. Start it with -Start in another window." }
    $token = (Invoke-RestMethod -Method Post "$Api/api/dev/token" -ContentType 'application/json' -Body '{"user":"admin"}').accessToken
    $headers = @{ Authorization = "Bearer $token" }
    $base = "$Api/api/$Tenant/CRM/Channels/v1"
    $existing = @(Invoke-RestMethod "$base" -Headers $headers)

    function Save-Channel($type, $name, $externalId, $credentials, $sla) {
        $found = $existing | Where-Object { $_.channelType -eq $type -and $_.name -eq $name } | Select-Object -First 1
        $body = @{ name = $name; externalAccountId = $externalId; credentials = $credentials; firstResponseSlaMinutes = $sla }
        try {
            if ($found) {
                $saved = Invoke-RestMethod -Method Put "$base/$($found.id)" -Headers $headers -ContentType 'application/json' -Body ($body | ConvertTo-Json)
                Write-Host "  updated $type channel '$name'"
            } else {
                $body.channelType = $type
                $saved = Invoke-RestMethod -Method Post "$base" -Headers $headers -ContentType 'application/json' -Body ($body | ConvertTo-Json)
                Write-Host "  created $type channel '$name'"
            }
        } catch {
            $detail = $_.ErrorDetails.Message
            throw "Saving the $type channel failed: $detail"
        }
        $health = Invoke-RestMethod -Method Post "$base/$($saved.id)/health-check" -Headers $headers -ContentType 'application/json' -Body '{}'
        if ($health.status -eq 'Connected') { Write-Host "  health: Connected" -ForegroundColor Green }
        else { Write-Host "  health: $($health.status) - $($health.lastError)" -ForegroundColor Yellow }
        return $saved
    }

    $types = if ($Only) { $Only } else { @('WhatsApp', 'Facebook', 'Instagram', 'Email') }
    foreach ($type in $types) {
        if (-not $Only) {
            $answer = Read-Host "Set up the $type channel now? (y/N)"
            if ($answer -notmatch '^(y|yes)$') { continue }
        }
        Write-Host "$type channel:"
        switch ($type) {
            'WhatsApp' {
                $name = Read-Host '  Name (e.g. Store WhatsApp)'
                $id = Read-Host '  Phone number ID (WhatsApp Manager › API setup; digits, not the phone number)'
                $secret = Read-Plain 'Access token (a System User token, permanent)' 'MYCRM_WHATSAPP_TOKEN'
                Save-Channel 'WhatsApp' $name $id $secret 15 | Out-Null
            }
            'Facebook' {
                $name = Read-Host '  Name (e.g. Store Messenger)'
                $id = Read-Host '  Facebook Page ID (Page › About › Page transparency, or Meta app › Messenger API settings)'
                $secret = Read-Plain 'Page access token' 'MYCRM_FACEBOOK_TOKEN'
                Save-Channel 'Facebook' $name $id $secret 15 | Out-Null
            }
            'Instagram' {
                $name = Read-Host '  Name (e.g. Store Instagram)'
                $id = Read-Host '  Instagram professional account ID (Meta app › Instagram › API setup; digits, not @username)'
                $secret = Read-Plain 'Instagram access token' 'MYCRM_INSTAGRAM_TOKEN'
                Save-Channel 'Instagram' $name $id $secret 15 | Out-Null
            }
            'Email' {
                $name = Read-Host '  Name (e.g. Support mailbox)'
                $mailbox = Read-Host '  Mailbox address (e.g. support@yourdomain.com or you@gmail.com)'
                $gmail = $mailbox -match '@(gmail|googlemail)\.com$'
                $smtpHost = Read-Host "  SMTP host$(if ($gmail) { ' [smtp.gmail.com]' })"; if (-not $smtpHost -and $gmail) { $smtpHost = 'smtp.gmail.com' }
                $smtpPort = Read-Host '  SMTP port [587]'; if (-not $smtpPort) { $smtpPort = '587' }
                $user = Read-Host "  Username [$mailbox]"; if (-not $user) { $user = $mailbox }
                $smtpPassword = Read-Plain 'SMTP password (Gmail: an app password)' 'MYCRM_SMTP_PASSWORD'
                $fromName = Read-Host '  Sender name (optional)'
                $smtp = [ordered]@{ host = $smtpHost; port = [int]$smtpPort; security = 'StartTls'; username = $user; password = $smtpPassword }
                if ($fromName) { $smtp.fromName = $fromName }
                $useImap = Read-Host '  Read incoming mail by IMAP? (Y/n)'
                if ($useImap -notmatch '^(n|no)$') {
                    $imapHost = Read-Host "  IMAP host$(if ($gmail) { ' [imap.gmail.com]' })"; if (-not $imapHost -and $gmail) { $imapHost = 'imap.gmail.com' }
                    $imapPort = Read-Host '  IMAP port [993]'; if (-not $imapPort) { $imapPort = '993' }
                    $imapPassword = Read-Plain 'IMAP password (Enter: same as SMTP)' 'MYCRM_IMAP_PASSWORD' -AllowEmpty
                    if (-not $imapPassword) { $imapPassword = $smtpPassword }
                    $smtp.imap = [ordered]@{ host = $imapHost; port = [int]$imapPort; security = 'SslOnConnect'; username = $user; password = $imapPassword; folder = 'INBOX' }
                }
                Save-Channel 'Email' $name $mailbox ($smtp | ConvertTo-Json -Compress -Depth 3) 60 | Out-Null
                $smtp = $null; $smtpPassword = $null; $imapPassword = $null
            }
        }
    }
    Write-Host ''
    Write-Host 'Next: Settings › Channels › Live setup (http://localhost:4236/crm/settings/channels) shows the callback URLs,'
    Write-Host '"Test through the tunnel", and what each callback has received.'
}
