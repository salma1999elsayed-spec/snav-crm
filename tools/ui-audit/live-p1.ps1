# Live check of UI-audit phase 1 against the running API (5041, auto-signed-in user) and MyCrmDev.
$tenant = '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc'
$api = "http://localhost:5041/api/$tenant/CRM"
$results = @()
function Check($name, $ok, $detail = '') { $script:results += ('{0} {1}{2}' -f ($(if ($ok) { 'PASS' } else { 'FAIL' })), $name, $(if ($detail) { " - $detail" } else { '' })) }
function Call($method, $path, $body) {
  try {
    $r = Invoke-WebRequest -Method $method "$api/$path" -ContentType 'application/json' -Body ($(if ($null -ne $body) { $body | ConvertTo-Json -Depth 5 } else { $null })) -UseBasicParsing
    [pscustomobject]@{ Status = [int]$r.StatusCode; Body = $r.Content }
  } catch {
    $resp = $_.Exception.Response
    $text = ''; if ($resp) { try { $text = (New-Object IO.StreamReader($resp.GetResponseStream())).ReadToEnd() } catch {} }
    [pscustomobject]@{ Status = $(if ($resp) { [int]$resp.StatusCode } else { 0 }); Body = $text }
  }
}

foreach ($p in 'AccountTypes','AccountClassifications','AccountLifecycleStatuses','ActivityPrioritys','ActivityStates','ActivityTypes','OpportunityState','OpportunityTypes','TaskPrioritys','Currencies','LeadSources','LeadStates','LeadTypes','ModuleParameters') {
  $r = Call Post "$p/v1/all" @{}; Check "$p/v1/all" ($r.Status -eq 200) $r.Status
}
foreach ($p in 'Departments','UserManagements') { $r = Call Post "$p/v1/page" @{ pageIndex = 1; pageSize = 10 }; Check "$p/v1/page" ($r.Status -eq 200) $r.Status }
$r = Call Post 'Notifications/v1/GetAll' @{ userId = ''; unreadOnly = $false }; Check 'Notifications/v1/GetAll' ($r.Status -eq 200) $r.Status
$r = Call Post 'Notifications/v1/GetUnreadNotificationCount' @{ userId = '' }; Check 'Notifications/v1/GetUnreadNotificationCount' ($r.Status -eq 200 -and $r.Body -match '"count"') "$($r.Status) $($r.Body)"
$r = Call Post 'Tasks/v1/GetCalendar' @{ startDate = (Get-Date).AddDays(-30).ToString('o'); endDate = (Get-Date).AddDays(30).ToString('o') }; Check 'Tasks/v1/GetCalendar' ($r.Status -eq 200) $r.Status
$lead = (sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; SELECT TOP 1 Id FROM CRM.Lead WHERE TenantId='$tenant'" | Select-Object -First 1).Trim()
$r = Call Post 'Tasks/v1/GetActivityTimeline' @{ leadId = $lead }; Check 'Tasks/v1/GetActivityTimeline' ($r.Status -eq 200) $r.Status
$opp = (sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; SELECT TOP 1 Id FROM CRM.Opportunity WHERE TenantId='$tenant'" | Select-Object -First 1).Trim()
$r = Call Post 'DiscountApprovals/v1/GetAll' @{ opportunityId = $opp }; Check 'DiscountApprovals/v1/GetAll' ($r.Status -eq 200) $r.Status
$r = Call Post 'Mails/v1/AcceptMail' @{ id = [guid]::NewGuid() }; Check 'Mails/v1/AcceptMail is routed' ($r.Status -ne 405 -and $r.Body -notmatch '"detail":"Not Found"') $r.Status

# Account currency: save, refuse unknown, change, keep, clear; then remove the test account.
$r = Call Post 'Accounts/v1' @{ name = "p1-live-$([DateTime]::UtcNow.Ticks)"; currencyCode = 'sar' }
$id = $null; try { $j = $r.Body | ConvertFrom-Json; $id = $(if ($j.data) { $j.data.id } else { $j.id }) } catch {}
$cur = { (sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; SELECT ISNULL(CurrencyCode,'<null>') FROM CRM.Account WHERE Id='$id'" | Select-Object -First 1).Trim() }
Check 'account created with currency SAR' ($r.Status -eq 200 -and (& $cur) -eq 'SAR') "$($r.Status) $(& $cur)"
$r = Call Post 'Accounts/v1' @{ name = 'p1-bad-currency'; currencyCode = 'XYZ' }; Check 'unknown currency is 400' ($r.Status -eq 400) $r.Status
$r = Call Put 'Accounts/v1' @{ id = $id; name = 'p1 changed'; currencyCode = 'EGP' }; Check 'currency changed to EGP' ($r.Status -eq 200 -and (& $cur) -eq 'EGP') (& $cur)
$r = Call Put 'Accounts/v1' @{ id = $id; name = 'p1 kept' }; Check 'currency kept when not sent' ((& $cur) -eq 'EGP') (& $cur)
$r = Call Put 'Accounts/v1' @{ id = $id; name = 'p1 cleared'; clearedFields = @('currencyCode') }; Check 'currency cleared' ((& $cur) -eq '<null>') (& $cur)
$r = Call Put 'Accounts/v1' @{ id = $id; name = 'p1 reload'; currencyCode = 'USD' }
$r = Call Get "Accounts/v1/$id" $null; $j = $r.Body | ConvertFrom-Json; $acc = $(if ($j.data) { $j.data } else { $j })
Check 'account read back over the API carries its currency' ($r.Status -eq 200 -and $acc.currencyCode -eq 'USD') "$($r.Status) $($acc.currencyCode)"
$r = Call Delete "Accounts/v1/$id" $null; Check 'test account removed' ($r.Status -in 200, 204) $r.Status

# Departments (renamed route): create, list, update, read back, delete.
$dname = "p1-dept-$([DateTime]::UtcNow.Ticks)"
$r = Call Post 'Departments/v1' @{ name = $dname }
$did = (sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; SELECT Id FROM CRM.Department WHERE Name='$dname'" | Select-Object -First 1).Trim()
Check 'department created on Departments/v1 and stored' ($r.Status -eq 200 -and $did) "$($r.Status) $did"
$r = Call Post 'Departments/v1/page' @{ pageIndex = 1; pageSize = 500 }; Check 'department listed on Departments/v1/page' ($r.Body -match [regex]::Escape($dname))
$r = Call Put 'Departments/v1' @{ id = $did; name = "$dname-x" }
$r2 = Call Get "Departments/v1/$did" $null; Check 'department renamed and read back' ($r.Status -eq 200 -and $r2.Body -match [regex]::Escape("$dname-x")) "$($r.Status) $($r2.Status)"
$r = Call Delete "Departments/v1/$did" $null; Check 'department deleted' ($r.Status -in 200, 204) $r.Status

# Settings (ModuleParameters): change a visible parameter's description, read it back, restore it.
$r = Call Post 'ModuleParameters/v1/all' @{}; $rows = ($r.Body | ConvertFrom-Json); $rows = $(if ($rows.data) { $rows.data } elseif ($rows.items) { $rows.items } else { $rows })
$p = $rows | Where-Object { -not $_.isHidden } | Select-Object -First 1
$orig = $p.description
$r = Call Put 'ModuleParameters/v1' @{ id = $p.id; name = $p.name; value = $p.value; description = 'p1 live check'; valueType = $p.valueType }
$back = (sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; SELECT Description FROM CRM.ModuleParameter WHERE Id='$($p.id)'" | Select-Object -First 1).Trim()
Check "settings saved on ModuleParameters/v1 ($($p.name))" ($r.Status -eq 200 -and $back -eq 'p1 live check') "$($r.Status) $back"
$r = Call Put 'ModuleParameters/v1' @{ id = $p.id; name = $p.name; value = $p.value; description = $orig; valueType = $p.valueType }; Check 'settings restored' ($r.Status -eq 200) $r.Status

# Lead source created on the standard route, listed, then removed.
$code = "P1$([guid]::NewGuid().ToString('N').Substring(0,8))"
$r = Call Post 'LeadSources/v1' @{ code = $code; description = "Phase 1 $code"; arabicDescription = '' }
$r2 = Call Post 'LeadSources/v1/all' @{}; Check 'lead source created and listed' ($r.Status -eq 200 -and $r2.Body -match $code) $r.Status
sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -Q "SET NOCOUNT ON; DELETE FROM CRM.LeadSource WHERE Code='$code'" | Out-Null

# Currencies seeded per workspace
$codes = (sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; SELECT STRING_AGG(Code, ',') WITHIN GROUP (ORDER BY Code) FROM CRM.Currency WHERE TenantId='$tenant'" | Select-Object -First 1).Trim()
Check 'currencies seeded in the workspace' ($codes -match 'USD' -and $codes -match 'SAR') $codes
$idx = (sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; SELECT name FROM sys.indexes WHERE object_id=OBJECT_ID('CRM.Currency') AND is_unique=1 AND name LIKE 'IX_%'" | Select-Object -First 1).Trim()
Check 'currency code unique per workspace' ($idx -eq 'IX_Currency_TenantId_Code') $idx

$results
"{0} of {1} passed" -f @($results | Where-Object { $_ -like 'PASS*' }).Count, $results.Count
