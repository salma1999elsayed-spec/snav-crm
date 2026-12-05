# Phase 5 live check against the running API (5041, auto-signed-in manager) and MyCrmDev:
# A. the routes behind run-time-built URLs (dynamic-calls.js) answer with the bodies the screens send;
# B. history records real changes: record history (field, old -> new, who) and the audit log (admin).
# Everything it creates is removed at the end.
$tenant = '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc'
$api = "http://localhost:5041/api/$tenant/CRM"
$manager = '0d5e7a01-0000-4000-8000-000000000001'
$rep = '0d5e7a01-0000-4000-8000-000000000002'
$results = @()
function Check($name, $ok, $detail = '') { $script:results += ('{0} {1}{2}' -f ($(if ($ok) { 'PASS' } else { 'FAIL' })), $name, $(if ($detail) { " - $detail" } else { '' })) }
function Call($method, $path, $body, $headers = @{}) {
  try {
    $json = $(if ($null -ne $body) { $body | ConvertTo-Json -Depth 6 -Compress } else { $null })
    $r = Invoke-WebRequest -Method $method "$api/$path" -ContentType 'application/json; charset=utf-8' -Body $json -Headers $headers -UseBasicParsing
    $obj = $null; try { $obj = $r.Content | ConvertFrom-Json } catch {}
    [pscustomobject]@{ Status = [int]$r.StatusCode; Body = $r.Content; Json = $obj }
  } catch {
    $resp = $_.Exception.Response
    $text = ''; if ($resp) { try { $text = (New-Object IO.StreamReader($resp.GetResponseStream())).ReadToEnd() } catch {} }
    [pscustomobject]@{ Status = $(if ($resp) { [int]$resp.StatusCode } else { 0 }); Body = $text; Json = $null }
  }
}
function Items($r) { if ($null -eq $r.Json) { return @() }; if ($r.Json.items) { return @($r.Json.items) }; if ($r.Json.data.items) { return @($r.Json.data.items) }; return @() }
function Id($r) { if ($r.Json.data.id) { $r.Json.data.id } else { $r.Json.id } }
function Short($r) { $b = [string]$r.Body; "$($r.Status) $($b.Substring(0, [Math]::Min(220, $b.Length)))" }
function Sql($q) { ((sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; $q") | Select-Object -First 1) -as [string] }
function Get-RecordHistory($entity, $id) { @(Items (Call Post 'RecordHistories/v1/all' @{ entityName = $entity; recordId = $id })) }
$stamp = [DateTime]::UtcNow.Ticks

# Records to work on (created through the API)
$acc = Call Post 'Accounts/v1' @{ name = "P5 Account $stamp" }; $accId = Id $acc
$con = Call Post 'Contacts/v1' @{ accountId = $accId; firstName = 'Hana'; lastName = "P5 $stamp"; email = "p5.$stamp@example.com" }; $conId = Id $con
$lead = Call Post 'Leads/v1' @{ firstName = 'P5'; lastName = "Lead $stamp"; company = "P5 Co $stamp"; email = "p5.lead.$stamp@example.com" }; $leadId = Id $lead
$stages = @((Sql "SELECT STRING_AGG(CAST(Id AS varchar(36)), ',') WITHIN GROUP (ORDER BY Code) FROM CRM.OpportunityStage WHERE TenantId='$tenant'").Trim().Split(','))
$opp = Call Post 'Opportunitys/v1' @{ description = "P5 Deal $stamp"; accountId = $accId; opportunityStageId = $stages[0]; expectedCloseDate = (Get-Date).AddDays(30).ToUniversalTime().ToString('o') }; $oppId = Id $opp
Check 'test account, contact, lead and deal created' ($accId -and $conId -and $leadId -and $oppId) "$($acc.Status) $($con.Status) $($lead.Status) $($opp.Status)"

# A. Routes behind run-time-built URLs
$la = Call Post 'Leads/v1/all' @{}
Check 'Leads/v1/all (meeting invite picker) lists the new lead' ($la.Status -eq 200 -and @(@(Items $la) | Where-Object id -eq $leadId).Count -eq 1) (Short $la)
$se = Call Post 'Sectors/v1/lookup/all' @{}
Check 'Sectors/v1/lookup/all (account form sectors)' ($se.Status -eq 200 -and @(Items $se).Count -ge 1) (Short $se)
$ap = Call Post 'Accounts/v1/lookup/page' @{ pageIndex = 1; pageSize = 20; search = "P5 Account $stamp"; filters = @{} }
Check 'Accounts/v1/lookup/page (account picker search) finds it as { id, text }' ($ap.Status -eq 200 -and @(@(Items $ap) | Where-Object { $_.id -eq $accId -and $_.text -eq "P5 Account $stamp" }).Count -eq 1) (Short $ap)
$cp = Call Post 'Contacts/v1/lookup/page' @{ pageIndex = 1; pageSize = 20; search = "P5 $stamp"; filters = @{} }
Check 'Contacts/v1/lookup/page (contact picker search) finds it' ($cp.Status -eq 200 -and @(@(Items $cp) | Where-Object { $_.id -eq $conId }).Count -eq 1) (Short $cp)
$cb = Call Post 'Contacts/v1/lookup/getallbyids' @{ ids = @($conId) }
Check 'Contacts/v1/lookup/getallbyids names it' ($cb.Status -eq 200 -and @(@(Items $cb) | Where-Object { $_.id -eq $conId -and $_.text -match "P5 $stamp" }).Count -eq 1) (Short $cb)
$activityId = (Sql "SELECT TOP 1 CAST(Id AS varchar(36)) FROM CRM.Activity WHERE TenantId='$tenant'").Trim()
$at = Call Post 'ActivityLeadAttendees/v1' @{ activityId = $activityId; leadId = $leadId }
$atl = Call Post 'ActivityLeadAttendees/v1/all' @{ activityId = $activityId }
Check 'a lead invited to a meeting (ActivityLeadAttendees POST, all)' ($at.Status -eq 200 -and @(@(Items $atl) + @($atl.Json) | Where-Object { $_.leadId -eq $leadId }).Count -ge 1) "$(Short $at) | $(Short $atl)"
$atd = Call Delete "ActivityLeadAttendees/v1/$(Id $at)" $null
Check 'the invitation removed (DELETE)' ($atd.Status -eq 200 -and -not (Sql "SELECT Id FROM CRM.ActivityLeadAttendee WHERE Id='$(Id $at)'")) (Short $atd)
$states = @((Sql "SELECT STRING_AGG(CAST(Id AS varchar(36)), ',') FROM CRM.OpportunityState WHERE TenantId='$tenant'").Trim().Split(','))
$before = (Sql "SELECT ISNULL(CAST(OpportunityStateId AS varchar(36)),'') FROM CRM.Opportunity WHERE Id='$oppId'").Trim()
$target = $states | Where-Object { $_ -ne $before } | Select-Object -First 1
$st = Call Post 'Opportunitys/v1/ChangeOpportunityState' @{ id = $oppId; stateId = $target }
$after = (Sql "SELECT ISNULL(CAST(OpportunityStateId AS varchar(36)),'') FROM CRM.Opportunity WHERE Id='$oppId'").Trim()
Check 'Change state on a deal: POST ChangeOpportunityState { id, stateId } stored (DB)' ($st.Status -eq 200 -and $after -eq $target) "$(Short $st) | $before -> $after"

# B. History records real changes (field, old -> new, who)
$up = Call Put 'Opportunitys/v1' @{ id = $oppId; opportunityStageId = $stages[1] }
$h = Get-RecordHistory 'Opportunity' $oppId
$stage = $h | Where-Object { $_.field -eq 'Stage' -and $_.oldValue -and $_.newValue } | Select-Object -First 1
Check 'deal stage change is in its history (Stage: old -> new, by the manager)' ($up.Status -eq 200 -and $stage -and $stage.oldValue -ne $stage.newValue -and $stage.changedBy) "$(($h | ForEach-Object { "$($_.field): $($_.oldValue) -> $($_.newValue) by $($_.changedBy)" }) -join ' | ')"
$own = Call Put 'Opportunitys/v1' @{ id = $oppId; assignTo = $rep }
$h = Get-RecordHistory 'Opportunity' $oppId
Check 'deal owner change is in its history (Owner)' ($own.Status -eq 200 -and ($h | Where-Object { $_.field -eq 'Owner' -and $_.newValue -match 'rep|0002' })) "$(Short $own) | $(($h | Where-Object field -eq 'Owner' | ForEach-Object { "$($_.oldValue) -> $($_.newValue)" }) -join ' | ')"
$sa = Call Post 'Accounts/v1/SetActive' @{ id = $accId; active = $false; reason = 'P5 history check' }
$h = Get-RecordHistory 'Account' $accId
Check 'account deactivation is in its history (Active)' ($sa.Status -eq 200 -and ($h | Where-Object field -eq 'Active')) "$(($h | ForEach-Object { "$($_.field): $($_.oldValue) -> $($_.newValue)" }) -join ' | ')"
Call Post 'Accounts/v1/SetActive' @{ id = $accId; active = $true } | Out-Null
$cs = Call Post 'Contacts/v1/SetActive' @{ id = $conId; active = $false; reason = 'P5 history check'; leftCompany = $false }
$h = Get-RecordHistory 'Contact' $conId
Check 'contact status change is in its history (Status)' ($cs.Status -eq 200 -and ($h | Where-Object field -eq 'Status')) "$(($h | ForEach-Object { "$($_.field): $($_.oldValue) -> $($_.newValue)" }) -join ' | ')"
Call Post 'Contacts/v1/SetActive' @{ id = $conId; active = $true } | Out-Null

# The audit log (admins only): every saved change, here the account's creation and updates
$token = (Invoke-RestMethod -Method Post 'http://localhost:5041/api/dev/token' -ContentType 'application/json' -Body '{"user":"admin"}').accessToken
$audit = Call Get "AuditLog/v1?entityName=Account&entityId=$accId&pageSize=50" $null @{ Authorization = "Bearer $token" }
$rows = @(Items $audit)
Check "the audit log has the account's creation and its updates (admin)" ($audit.Status -eq 200 -and $rows.Count -ge 2) "$($audit.Status) $($rows.Count) rows: $(($rows | ForEach-Object { $_.action }) -join ', ')"
$denied = Call Get "AuditLog/v1?entityName=Account&entityId=$accId" $null
Check 'the audit log is refused to a non-admin (manager: 403)' ($denied.Status -eq 403) $denied.Status

# Clean up (deal, contact, account, lead)
$failed = @()
foreach ($x in @(@('Opportunitys/v1', $oppId), @('Contacts/v1', $conId), @('Accounts/v1', $accId), @('Leads/v1', $leadId))) {
  if ($x[1]) { $r = Call Delete "$($x[0])/$($x[1])" $null; if ($r.Status -ne 200) { $failed += "$($x[0]) $(Short $r)" } }
}
Check 'every test record deleted through the API' ($failed.Count -eq 0) ($failed -join ' || ')

$results
"{0} of {1} passed" -f @($results | Where-Object { $_ -like 'PASS*' }).Count, $results.Count
