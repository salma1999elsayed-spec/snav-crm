# Live E2E check of UI-audit phase 2 against the running API (5041, auto-signed-in user) and MyCrmDev.
$tenant = '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc'
$api = "http://localhost:5041/api/$tenant/CRM"
$results = @()
function Check($name, $ok, $detail = '') { $script:results += ('{0} {1}{2}' -f ($(if ($ok) { 'PASS' } else { 'FAIL' })), $name, $(if ($detail) { " - $detail" } else { '' })) }
function Call($method, $path, $body) {
  try {
    $json = $(if ($null -ne $body) { $body | ConvertTo-Json -Depth 6 -Compress } else { $null })
    $r = Invoke-WebRequest -Method $method "$api/$path" -ContentType 'application/json; charset=utf-8' -Body $json -UseBasicParsing
    $obj = $null; try { $obj = $r.Content | ConvertFrom-Json } catch {}
    [pscustomobject]@{ Status = [int]$r.StatusCode; Body = $r.Content; Json = $obj }
  } catch {
    $resp = $_.Exception.Response
    $text = ''; if ($resp) { try { $text = (New-Object IO.StreamReader($resp.GetResponseStream())).ReadToEnd() } catch {} }
    [pscustomobject]@{ Status = $(if ($resp) { [int]$resp.StatusCode } else { 0 }); Body = $text; Json = $null }
  }
}
function Items($r) { if ($null -eq $r.Json) { return @() }; if ($r.Json.items) { return @($r.Json.items) }; if ($r.Json.data.items) { return @($r.Json.data.items) }; if ($r.Json -is [array]) { return @($r.Json) }; return @() }
function Sql($q) { ((sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; $q") | Select-Object -First 1) -as [string] }
$stamp = [DateTime]::UtcNow.Ticks

# A lead to hang everything on (created through the API, removed at the end).
$lead = Call Post 'Leads/v1' @{ firstName = 'P2'; lastName = "Live $stamp"; company = "P2 Co $stamp"; email = "p2.$stamp@example.com" }
$leadId = $(if ($lead.Json.data.id) { $lead.Json.data.id } else { $lead.Json.id })
Check 'test lead created' ($lead.Status -eq 200 -and $leadId) "$($lead.Status) $($lead.Body.Substring(0, [Math]::Min(200, $lead.Body.Length)))"

# 1. Users directory (Assigned To / Owner pickers)
$users = Call Post 'Users/v1/all' @{}
$u = Items $users
Check 'Users/v1/all lists the workspace users' ($users.Status -eq 200 -and $u.Count -ge 2) "$($users.Status) $($u.Count) users: $(($u | ForEach-Object name) -join ', ')"
$rep = $u | Where-Object { $_.name -match 'rep' -or $_.email -match 'rep' } | Select-Object -First 1
Check 'users carry id, name, email, isActive' ($u[0].id -and $u[0].name -and $null -ne $u[0].isActive)
Check 'no portal customers in the directory' (-not ($u | Where-Object { $_.email -match 'portal' })) (($u | ForEach-Object email) -join ', ')
$lk = Call Post 'Users/v1/lookup/all' @{}; Check 'Users/v1/lookup/all (inbox assignees)' ($lk.Status -eq 200 -and @(Items $lk).Count -eq $u.Count)

# Log a Call assigned to another user from the directory -> persisted AssignTo
if ($rep) {
  # As the Log a Call modal saves it: a completed task with a disposition, assigned to the picked user.
  $call = Call Post 'Tasks/v1' @{ code = ''; description = "P2 call $stamp"; arabicDescription = ''; assignedTo = $rep.id; taskPriorityId = ''; activityId = ''; attachedFile = ''; attachedFileName = ''; leadId = $leadId; contactId = ''; accountId = ''; opportunityId = ''; caseId = ''; deliveryDate = (Get-Date).ToUniversalTime().ToString('o'); status = 'Completed'; callDisposition = 'Connected' }
  $assigned = Sql "SELECT TOP 1 AssignedTo FROM CRM.Task WHERE Description='P2 call $stamp'"
  Check 'call logged and assigned to a directory user' ($assigned -and $assigned.Trim() -eq $rep.id) "$($call.Status) assignTo=$assigned rep=$($rep.id)"
}

# 2. Notes: create, list, edit, reload, delete
$n = Call Post 'Notes/v1' @{ title = 'P2 note'; body = "first $stamp"; leadId = $leadId }
$noteId = $n.Json.id
Check 'note created on Notes/v1' ($n.Status -eq 200 -and $noteId) "$($n.Status) $($n.Body)"
$list = Call Post 'Notes/v1/GetAll' @{ leadId = $leadId }; Check 'note listed on the lead (GetAll)' (@(Items $list | Where-Object id -eq $noteId).Count -eq 1)
$e = Call Put 'Notes/v1' @{ id = $noteId; title = 'P2 note edited'; body = "second $stamp" }
$list = Call Post 'Notes/v1/all' @{ leadId = $leadId }; $row = Items $list | Where-Object id -eq $noteId
Check 'note edited and read back (all)' ($e.Status -eq 200 -and $row.title -eq 'P2 note edited' -and $row.body -eq "second $stamp") "$($e.Status) $($row.title)"
Check 'note stored in SQL' ((Sql "SELECT Title FROM CRM.Note WHERE Id='$noteId'").Trim() -eq 'P2 note edited')
$bad = Call Post 'Notes/v1' @{ title = ''; body = ''; leadId = $leadId }; Check 'empty note refused with 400' ($bad.Status -eq 400) $bad.Status
$d = Call Delete "Notes/v1/$noteId" $null
Check 'note deleted' ($d.Status -eq 200 -and -not (Sql "SELECT Id FROM CRM.Note WHERE Id='$noteId'")) $d.Status

# 3. Files: upload (data: URL), list, download, delete
$bytes = [Text.Encoding]::UTF8.GetBytes("%PDF-1.4 p2 live $stamp")
$b64 = [Convert]::ToBase64String($bytes)
$f = Call Post 'Attachments/v1' @{ fileName = 'downloaded_document.pdf'; fileUrl = "data:application/pdf;base64,$b64"; fileSize = $bytes.Length; contentType = 'application/pdf'; description = ''; leadId = $leadId }
$fileId = $f.Json.id
Check 'file uploaded on Attachments/v1' ($f.Status -eq 200 -and $fileId -and $f.Json.hasContent) "$($f.Status) $($f.Body.Substring(0, [Math]::Min(200, $f.Body.Length)))"
$fl = Call Post 'Attachments/v1/GetAll' @{ leadId = $leadId }; $frow = Items $fl | Where-Object id -eq $fileId
Check 'file listed on the lead without its bytes' ($frow -and $frow.fileName -eq 'downloaded_document.pdf' -and -not $frow.content)
$c = Call Post 'Attachments/v1/GetContent' @{ id = $fileId }
$back = $(try { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($c.Json.content)) } catch { '' })
Check 'file downloads with the same bytes' ($c.Status -eq 200 -and $back -eq "%PDF-1.4 p2 live $stamp" -and $c.Json.contentType -eq 'application/pdf') $c.Status
Check 'file bytes stored in SQL' ([int](Sql "SELECT DATALENGTH(Content) FROM CRM.Attachment WHERE Id='$fileId'") -eq $bytes.Length)
$big = Call Post 'Attachments/v1' @{ fileName = 'bad.pdf'; fileUrl = 'data:application/pdf;base64,@@@'; leadId = $leadId }; Check 'malformed file refused with 400' ($big.Status -eq 400) $big.Status
$fd = Call Delete "Attachments/v1/$fileId" $null
Check 'file deleted' ($fd.Status -eq 200 -and -not (Sql "SELECT Id FROM CRM.Attachment WHERE Id='$fileId'")) $fd.Status

# 4. Campaigns: create, list, page, by id, edit, members (Add to Campaign), status, remove, delete
$cg = Call Post 'Campaigns/v1' @{ name = "P2 Campaign $stamp"; campaignType = 'Email'; status = 'Planned'; startDate = (Get-Date).ToString('o'); endDate = (Get-Date).AddDays(30).ToString('o'); description = 'p2'; parentCampaignId = ''; budgetedCost = 1000; actualCost = $null; expectedRevenue = 5000; numSent = $null; isActive = $true }
$cid = $cg.Json.id
Check 'campaign created on Campaigns/v1' ($cg.Status -eq 200 -and $cid) "$($cg.Status) $($cg.Body.Substring(0, [Math]::Min(200, $cg.Body.Length)))"
$all = Call Post 'Campaigns/v1/all' @{}; Check 'campaign in Campaigns/v1/all' (@(Items $all | Where-Object id -eq $cid).Count -eq 1)
$pg = Call Post 'Campaigns/v1/page' @{ pageIndex = 1; pageSize = 10; search = "P2 Campaign $stamp"; filters = @{}; orders = @{} }
Check 'campaign found on Campaigns/v1/page' ($pg.Status -eq 200 -and @(Items $pg | Where-Object id -eq $cid).Count -eq 1 -and $pg.Json.pageInfo) $pg.Status
$ed = Call Put 'Campaigns/v1' @{ id = $cid; name = "P2 Campaign $stamp edited"; campaignType = 'Email'; status = 'In Progress'; parentCampaignId = '00000000-0000-0000-0000-000000000000'; budgetedCost = 1500; isActive = $true }
$byId = Call Get "Campaigns/v1/$cid" $null
Check 'campaign edited and read back by id' ($ed.Status -eq 200 -and $byId.Json.name -eq "P2 Campaign $stamp edited" -and $byId.Json.status -eq 'In Progress' -and [decimal]$byId.Json.budgetedCost -eq 1500) "$($ed.Status) $($byId.Json.status)"
$m = Call Post 'CampaignMembers/v1' @{ campaignId = $cid; leadId = $leadId; contactId = ''; status = 'Sent' }
$mid = $m.Json.id
Check 'lead added to the campaign (Add to Campaign)' ($m.Status -eq 200 -and $mid) "$($m.Status) $($m.Body.Substring(0, [Math]::Min(200, $m.Body.Length)))"
$dup = Call Post 'CampaignMembers/v1' @{ campaignId = $cid; leadId = $leadId; contactId = ''; status = 'Sent' }; Check 'adding it twice is a 409' ($dup.Status -eq 409) $dup.Status
$mp = Call Post 'CampaignMembers/v1/page' @{ pageIndex = 1; pageSize = 50; filters = @{ CampaignId = @{ value = $cid; conOp = 0 } } }
Check 'member listed on CampaignMembers/v1/page (by campaign)' (@(Items $mp | Where-Object id -eq $mid).Count -eq 1 -and @(Items $mp).Count -eq 1) "$($mp.Status) $(@(Items $mp).Count)"
$mpl = Call Post 'CampaignMembers/v1/page' @{ pageIndex = 1; pageSize = 50; filters = @{ LeadId = @{ value = $leadId; conOp = 0 } } }
Check "lead's campaign history (by lead)" (@(Items $mpl | Where-Object id -eq $mid).Count -eq 1)
$ms = Call Put 'CampaignMembers/v1' @{ id = $mid; status = 'Responded' }
$roll = Call Get "Campaigns/v1/$cid" $null
Check 'member status saved and rolled up on the campaign' ($ms.Status -eq 200 -and (Sql "SELECT Status FROM CRM.CampaignMember WHERE Id='$mid'").Trim() -eq 'Responded' -and $roll.Json.numberOfLeads -eq 1 -and $roll.Json.numberOfResponses -eq 1) "leads=$($roll.Json.numberOfLeads) responses=$($roll.Json.numberOfResponses)"
$byIds = Call Post 'Campaigns/v1/getallbyids' @{ ids = @($cid) }; Check 'campaign by ids' (@(Items $byIds).Count -eq 1)
$md = Call Delete "CampaignMembers/v1/$mid" $null; Check 'member removed' ($md.Status -eq 200 -and -not (Sql "SELECT Id FROM CRM.CampaignMember WHERE Id='$mid'")) $md.Status
$cd = Call Delete "Campaigns/v1/$cid" $null; Check 'campaign deleted' ($cd.Status -eq 200 -and -not (Sql "SELECT Id FROM CRM.Campaign WHERE Id='$cid'")) $cd.Status

# 5. Other record panels
$hist = Call Post 'RecordHistories/v1/GetAll' @{ entityName = 'Lead'; recordId = $leadId }; Check 'history panel (RecordHistories GetAll)' ($hist.Status -eq 200) "$($hist.Status) rows=$(@(Items $hist).Count)"
$em = Call Post 'EmailMessages/v1' @{ subject = "P2 mail $stamp"; body = 'hi'; toAddress = 'x@example.com'; ccAddress = ''; leadId = $leadId; contactId = ''; accountId = ''; opportunityId = ''; parentTaskId = '' }
$eml = Call Post 'EmailMessages/v1/GetAll' @{ leadId = $leadId }
Check 'email logged and listed on the lead' ($em.Status -eq 200 -and @(Items $eml | Where-Object subject -eq "P2 mail $stamp")) "$($em.Status) $($em.Body.Substring(0, [Math]::Min(150, $em.Body.Length)))"
$lb = Call Post 'Labels/v1' @{ name = "P2 label $stamp"; color = '#0176d3'; isActive = $true }; $lid = $lb.Json.id
$la = Call Post 'LabelAssignments/v1' @{ labelId = $lid; leadId = $leadId }; $laid = $la.Json.id
$lap = Call Post 'LabelAssignments/v1/page' @{ pageIndex = 1; pageSize = 50; filters = @{ LeadId = @{ value = $leadId; conOp = 0 } } }
Check 'label created, assigned and listed on the lead' ($lb.Status -eq 200 -and $la.Status -eq 200 -and @(Items $lap | Where-Object id -eq $laid)) "$($lb.Status) $($la.Status) $($lap.Status)"
$labs = Call Post 'Labels/v1/all' @{}; Check 'label in Labels/v1/all' (@(Items $labs | Where-Object id -eq $lid).Count -eq 1)
$lad = Call Delete "LabelAssignments/v1/$laid" $null; $ldl = Call Delete "Labels/v1/$lid" $null; Check 'label taken off and deleted' ($lad.Status -eq 200 -and $ldl.Status -eq 200) "$($lad.Status) $($ldl.Status)"
$task = Call Post 'Tasks/v1' @{ code = ''; description = "P2 task $stamp"; arabicDescription = ''; assignedTo = ''; taskPriorityId = ''; activityId = ''; attachedFile = ''; attachedFileName = ''; leadId = $leadId; contactId = ''; accountId = ''; opportunityId = ''; caseId = ''; status = 'Not Started' }
$taskId = $(if ($task.Json.data.id) { $task.Json.data.id } else { $task.Json.id })
if (-not $taskId) { $taskId = Sql "SELECT TOP 1 Id FROM CRM.Task WHERE TenantId='$tenant' ORDER BY CreatedAt DESC" }
$tc = Call Post 'TaskComments/v1' @{ taskId = $taskId; comment = "p2 comment $stamp" }
$tcl = Call Post 'TaskComments/v1/GetAll' @{ taskId = $taskId }
Check 'task comment added and listed' ($tc.Status -eq 200 -and @(Items $tcl | Where-Object comment -eq "p2 comment $stamp")) "$($task.Status) $($tc.Status) $($tcl.Status)"
if ($tc.Json.id) { $tcd = Call Delete "TaskComments/v1/$($tc.Json.id)" $null; Check 'task comment deleted' ($tcd.Status -eq 200) $tcd.Status }
$ap = Call Post 'Tasks/v1/GetActivityPage' @{ pageIndex = 1; pageSize = 10; filters = @{}; orders = @{} }; Check 'Tasks/v1/GetActivityPage (activities, dashboard, inbox)' ($ap.Status -eq 200 -and $ap.Json.pageInfo) $ap.Status
$roles = Call Post 'Roles/v1/all' @{}; Check 'Roles/v1/all' ($roles.Status -eq 200) $roles.Status
$rc = Call Post 'Roles/v1' @{ name = "P2 role $stamp"; parentRoleId = '' }
$rl = Call Post 'Roles/v1/all' @{}
Check 'role created and listed' ($rc.Status -eq 200 -and @(Items $rl | Where-Object name -eq "P2 role $stamp")) "$($rc.Status) $($rc.Body.Substring(0, [Math]::Min(150, $rc.Body.Length)))"
if ($rc.Json.id) { $rd = Call Delete "Roles/v1/$($rc.Json.id)" $null; Check 'role deleted' ($rd.Status -eq 200) $rd.Status }

# SetActive on an account and a contact (with history), names by ids
$acc = Call Post 'Accounts/v1' @{ name = "P2 Account $stamp" }; $accId = $(if ($acc.Json.data.id) { $acc.Json.data.id } else { $acc.Json.id })
$sa = Call Post 'Accounts/v1/SetActive' @{ id = $accId; active = $false; reason = 'p2 check' }
Check 'account deactivated (SetActive) and stored' ($sa.Status -eq 200 -and (Sql "SELECT CAST(IsActive AS int) FROM CRM.Account WHERE Id='$accId'").Trim() -eq '0') "$($sa.Status) $($sa.Body.Substring(0, [Math]::Min(150, $sa.Body.Length)))"
$sa2 = Call Post 'Accounts/v1/SetActive' @{ id = $accId; active = $true }; Check 'account reactivated' ((Sql "SELECT CAST(IsActive AS int) FROM CRM.Account WHERE Id='$accId'").Trim() -eq '1') $sa2.Status
$nb = Call Post 'Accounts/v1/lookup/getallbyids' @{ ids = @($accId) }; Check 'account names by ids' (@(Items $nb | Where-Object text -eq "P2 Account $stamp").Count -eq 1)
$con = Call Post 'Contacts/v1' @{ firstName = 'P2'; lastName = "Contact $stamp"; accountId = $accId; email = "p2c.$stamp@example.com" }; $conId = $(if ($con.Json.data.id) { $con.Json.data.id } else { $con.Json.id })
$sc = Call Post 'Contacts/v1/SetActive' @{ id = $conId; active = $false; reason = 'Left Company'; leftCompany = $true }
Check 'contact deactivated (SetActive) and stored' ($sc.Status -eq 200 -and (Sql "SELECT Status FROM CRM.Contact WHERE Id='$conId'").Trim() -ne 'Active') "$($sc.Status) $($sc.Body.Substring(0, [Math]::Min(150, $sc.Body.Length)))"

$blocked = Call Delete "Leads/v1/$leadId" $null
Check 'deleting a lead that still has an email is a clear 409, not a 500' ($blocked.Status -eq 409 -and $blocked.Body -match 'email message') "$($blocked.Status) $($blocked.Body.Substring(0, [Math]::Min(200, $blocked.Body.Length)))"

# Clean up (contact, account, task, lead)
Call Delete "Contacts/v1/$conId" $null | Out-Null
Call Delete "Accounts/v1/$accId" $null | Out-Null
if ($taskId) { Call Delete "Tasks/v1/$taskId" $null | Out-Null }
$callId = Sql "SELECT TOP 1 Id FROM CRM.Task WHERE Description='P2 call $stamp'"
if ($callId) { Call Delete "Tasks/v1/$($callId.Trim())" $null | Out-Null }
Sql "DELETE FROM CRM.EmailMessage WHERE Subject='P2 mail $stamp'" | Out-Null
$ld = Call Delete "Leads/v1/$leadId" $null; Check 'test lead removed' ($ld.Status -eq 200) $ld.Status

$results
"{0} of {1} passed" -f @($results | Where-Object { $_ -like 'PASS*' }).Count, $results.Count
