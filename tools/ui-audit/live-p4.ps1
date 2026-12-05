# Live E2E check of UI-audit phase 4 (service) against the running API (5041, auto-signed-in manager) and MyCrmDev:
# queues + members, assignment rules -> queue, a case on an account and contact, knowledge articles (draft -> published)
# attached to the case, an escalation. Everything it creates is removed at the end.
$tenant = '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc'
$api = "http://localhost:5041/api/$tenant/CRM"
$manager = '0d5e7a01-0000-4000-8000-000000000001'
$rep = '0d5e7a01-0000-4000-8000-000000000002'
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
function Items($r) { if ($null -eq $r.Json) { return @() }; if ($r.Json.items) { return @($r.Json.items) }; return @() }
function Id($r) { if ($r.Json.data.id) { $r.Json.data.id } else { $r.Json.id } }
function Short($r) { $b = [string]$r.Body; "$($r.Status) $($b.Substring(0, [Math]::Min(220, $b.Length)))" }
function Sql($q) { ((sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; $q") | Select-Object -First 1) -as [string] }
# A page filter as the client sends it (server-paging.ts toPageRequestBody): eq 0, in 3, ne 6.
function F($value, $op = 0) { @{ value = [string]$value; conOp = $op } }
$stamp = [DateTime]::UtcNow.Ticks

# 1. Queue with record types, members from the users directory
$q = Call Post 'Queues/v1' @{ name = "P4 Queue $stamp"; description = 'p4'; isActive = $true; supportedObjects = @('case', 'Lead') }
$queueId = Id $q
Check 'queue created with its record types (list)' ($q.Status -eq 200 -and (@($q.Json.supportedObjects) -join ',') -eq 'case,lead') (Short $q)
$qu = Call Put 'Queues/v1' @{ id = $queueId; name = "P4 Queue $stamp v2"; description = 'p4 v2'; isActive = $true; supportedObjects = @('case') }
Check 'queue edited (name, types) in the DB' ($qu.Status -eq 200 -and (Sql "SELECT SupportedObjects FROM CRM.Queue WHERE Id='$queueId'").Trim() -eq 'case') (Short $qu)
$m1 = Call Post 'QueueMembers/v1' @{ queueId = $queueId; userId = $manager }
$m2 = Call Post 'QueueMembers/v1' @{ queueId = $queueId; userId = $rep }
$ml = Call Post 'QueueMembers/v1/GetAll' @{ queueId = $queueId }
Check 'two members added and listed (QueueMembers GetAll)' ($m1.Status -eq 200 -and $m2.Status -eq 200 -and @(Items $ml).Count -eq 2) "$(Short $m1) | $(Short $ml)"
$md = Call Delete "QueueMembers/v1/$(Id $m2)" $null
Check 'member removed' ($md.Status -eq 200 -and @(Items (Call Post 'QueueMembers/v1/GetAll' @{ queueId = $queueId })).Count -eq 1) (Short $md)
$ql = Call Post 'Queues/v1/all' @{}
Check 'queues listed with the new one' ($ql.Status -eq 200 -and @(Items $ql | Where-Object id -eq $queueId).Count -eq 1) (Short $ql)

# 2. Assignment rule to the queue
$ar = Call Post 'AssignmentRules/v1' @{ name = "P4 Rule $stamp"; entityType = 'Lead'; fieldName = 'Country'; operator = 'Equals'; fieldValue = 'Egypt'; targetQueueId = $queueId; priority = 5; isActive = $true }
$ruleId = Id $ar
Check 'assignment rule created, names its queue' ($ar.Status -eq 200 -and $ar.Json.targetQueueName -eq "P4 Queue $stamp v2") (Short $ar)
$aru = Call Put 'AssignmentRules/v1' @{ id = $ruleId; name = "P4 Rule $stamp v2"; fieldName = 'City'; operator = 'Equals'; fieldValue = 'Cairo'; targetQueueId = $queueId; priority = 3; isActive = $false }
$arl = Call Post 'AssignmentRules/v1/all' @{}
$row = Items $arl | Where-Object id -eq $ruleId
Check 'rule edited and listed (City = Cairo, inactive)' ($aru.Status -eq 200 -and $row.fieldName -eq 'City' -and $row.isActive -eq $false -and $row.targetQueueName) (Short $aru)

# 3. Case on an account and contact
$acc = Call Post 'Accounts/v1' @{ name = "P4 Account $stamp" }; $accId = Id $acc
$con = Call Post 'Contacts/v1' @{ accountId = $accId; firstName = 'Mona'; lastName = "P4 $stamp"; fullName = "Mona P4 $stamp"; email = "p4.$stamp@example.com" }; $conId = Id $con
Check 'account and contact created' ($acc.Status -eq 200 -and $con.Status -eq 200 -and $conId) "$(Short $acc) | $(Short $con)"
$c = Call Post 'Cases/v1' @{ subject = "P4 Case $stamp printer jam"; description = 'The printer jams on every page'; priority = 'High'; status = 'New'; origin = 'Phone'; accountId = $accId; contactId = $conId; ownerId = $manager; queueId = $queueId }
$caseId = Id $c
Check 'case created in its queue, names its account, contact and queue' ($c.Status -eq 200 -and $c.Json.accountDescription -eq "P4 Account $stamp" -and $c.Json.contactLastName -eq "P4 $stamp" -and $c.Json.queueName -eq "P4 Queue $stamp v2" -and (Sql "SELECT QueueId FROM CRM.[Case] WHERE Id='$caseId'").Trim() -eq $queueId) (Short $c)
$cg = Call Get "Cases/v1/$caseId" $null
Check 'case read by id (GET)' ($cg.Status -eq 200 -and $cg.Json.subject -eq "P4 Case $stamp printer jam" -and $cg.Json.ownerId -eq $manager) (Short $cg)
$cu = Call Put 'Cases/v1' @{ id = $caseId; subject = "P4 Case $stamp printer jam"; description = 'Still jams'; priority = 'High'; status = 'Working'; origin = 'Phone' }
Check 'case edited; an edit without ownerId keeps the owner (DB)' ($cu.Status -eq 200 -and (Sql "SELECT Status FROM CRM.[Case] WHERE Id='$caseId'").Trim() -eq 'Working' -and (Sql "SELECT OwnerId FROM CRM.[Case] WHERE Id='$caseId'").Trim() -eq $manager) (Short $cu)
$cp = Call Post 'Cases/v1/page' @{ pageIndex = 1; pageSize = 6; filters = @{ AccountId = (F $accId); Status = (F 'Closed' 6); Priority = (F 'High') } }
Check "account's open high-priority cases (page filters)" ($cp.Status -eq 200 -and @(Items $cp | Where-Object id -eq $caseId).Count -eq 1) (Short $cp)
$cc = Call Post 'Cases/v1/page' @{ pageIndex = 1; pageSize = 6; filters = @{ ContactId = (F $conId) } }
$ca = Call Post 'Cases/v1/GetAll' @{ contactId = $conId }
Check "contact's cases (page and GetAll)" (@(Items $cc).Count -eq 1 -and @(Items $ca).Count -eq 1) "$(Short $cc) | $(Short $ca)"

# Case <-> Queue: a queue that does not take cases is refused; a queue holding cases cannot be deleted; filter by queue
$leadQ = Call Post 'Queues/v1' @{ name = "P4 Leads Only $stamp"; isActive = $true; supportedObjects = @('lead') }
$wrong = Call Put 'Cases/v1' @{ id = $caseId; queueId = (Id $leadQ) }
Check 'a queue that does not take cases is refused (400, says why)' ($wrong.Status -eq 400 -and $wrong.Body -match 'does not take cases') (Short $wrong)
# (The rule pointing at the queue is removed first: it would block the delete for its own reason.)
$rd = Call Delete "AssignmentRules/v1/$ruleId" $null; $ruleId = $null
$busy = Call Delete "Queues/v1/$queueId" $null
Check 'a queue still holding a case cannot be deleted (says cases wait in it)' ($rd.Status -eq 200 -and $busy.Status -eq 400 -and $busy.Body -match 'Cases still wait in this queue') (Short $busy)
$byQueue = Call Post 'Cases/v1/page' @{ pageIndex = 1; pageSize = 6; filters = @{ QueueId = (F $queueId) } }
Check "the queue's cases (page, QueueId)" ($byQueue.Status -eq 200 -and @(Items $byQueue | Where-Object id -eq $caseId).Count -eq 1) (Short $byQueue)
$keep = Call Put 'Cases/v1' @{ id = $caseId; status = 'Working' }
$out = Call Put 'Cases/v1' @{ id = $caseId; queueId = '' }
Check 'an edit without queueId keeps the queue; queueId "" takes the case out (DB)' ($keep.Json.queueId -eq $queueId -and $out.Status -eq 200 -and -not $out.Json.queueId -and (Sql "SELECT ISNULL(CAST(QueueId AS varchar(36)), 'none') FROM CRM.[Case] WHERE Id='$caseId'").Trim() -eq 'none') "$(Short $keep) | $(Short $out)"
$back = Call Put 'Cases/v1' @{ id = $caseId; queueId = $queueId }
Check 'case moved back into the queue' ($back.Status -eq 200 -and $back.Json.queueName -eq "P4 Queue $stamp v2") (Short $back)
Call Delete "Queues/v1/$(Id $leadQ)" $null | Out-Null

# 4. Knowledge article: draft -> published -> found -> attached to the case
$ka = Call Post 'KnowledgeArticles/v1' @{ title = "P4 Printer jams $stamp"; body = 'Open tray 2 and remove the paper.'; articleNumber = "KA-P4-$stamp"; urlName = "p4-printer-$stamp"; summary = 'printer jam fix'; publicationStatus = 'Draft'; isPublished = $false; validationStatus = 'Not Validated'; visibleInternal = $true; visibleCustomer = $false; owner = 'manager' }
$articleId = Id $ka
Check 'knowledge article created as Draft' ($ka.Status -eq 200 -and $ka.Json.publicationStatus -eq 'Draft') (Short $ka)
$kp = Call Put 'KnowledgeArticles/v1' @{ id = $articleId; title = "P4 Printer jams $stamp"; body = 'Open tray 2 and remove the paper.'; category = 'Hardware'; urlName = "p4-printer-$stamp"; summary = 'printer jam fix'; publicationStatus = 'Published'; validationStatus = 'Validated'; visibleInternal = $true; visibleCustomer = $true; owner = 'manager'; viewCount = 0; modifiedBy = 'manager' }
Check 'article published (DB IsPublished = 1)' ($kp.Status -eq 200 -and (Sql "SELECT CAST(IsPublished AS int) FROM CRM.KnowledgeArticle WHERE Id='$articleId'").Trim() -eq '1') (Short $kp)
$ks = Call Post 'KnowledgeArticles/v1/page' @{ pageIndex = 1; pageSize = 10; search = "P4 Printer jams $stamp"; filters = @{ PublicationStatus = (F 'Published') } }
$kid = Call Post 'KnowledgeArticles/v1/page' @{ pageIndex = 1; pageSize = 6; filters = @{ Id = (F $articleId 3) } }
Check 'published article found by search and by id (page)' (@(Items $ks | Where-Object id -eq $articleId).Count -eq 1 -and @(Items $kid).Count -eq 1) "$(Short $ks) | $(Short $kid)"
$att = Call Post 'CaseArticles/v1' @{ caseId = $caseId; knowledgeArticleId = $articleId }
$attl = Call Post 'CaseArticles/v1/GetAll' @{ caseId = $caseId }
Check 'article attached to the case, listed with its title' ($att.Status -eq 200 -and @(Items $attl | Where-Object { $_.articleTitle -eq "P4 Printer jams $stamp" }).Count -eq 1) "$(Short $att) | $(Short $attl)"
$det = Call Delete "CaseArticles/v1/$(Id $att)" $null
Check 'article detached' ($det.Status -eq 200 -and @(Items (Call Post 'CaseArticles/v1/GetAll' @{ caseId = $caseId })).Count -eq 0) (Short $det)

# 5. Escalation
$es = Call Post 'CaseEscalations/v1' @{ caseId = $caseId; escalatedTo = $rep; reason = 'Customer is waiting for 3 days' }
$el = Call Post 'CaseEscalations/v1/GetAll' @{ caseId = $caseId }
$escalated = Sql "SELECT CAST(IsEscalated AS int) FROM CRM.[Case] WHERE Id='$caseId'"
Check 'case escalated: listed, case marked escalated (DB)' ($es.Status -eq 200 -and @(Items $el).Count -eq 1 -and $escalated.Trim() -eq '1') "$(Short $es) | escalated=$escalated"

# Clean up, children first (each delete goes through the API; what the API refuses is reported)
$cleanup = @(@('Cases/v1', $caseId), @('KnowledgeArticles/v1', $articleId), @('Contacts/v1', $conId), @('Accounts/v1', $accId),
  @('AssignmentRules/v1', $ruleId), @('QueueMembers/v1', (Id $m1)), @('Queues/v1', $queueId))
$failed = @()
foreach ($x in $cleanup) { if ($x[1]) { $r = Call Delete "$($x[0])/$($x[1])" $null; if ($r.Status -ne 200) { $failed += "$($x[0]) $(Short $r)" } } }
Check 'every test record deleted through the API' ($failed.Count -eq 0) ($failed -join ' || ')

$results
"{0} of {1} passed" -f @($results | Where-Object { $_ -like 'PASS*' }).Count, $results.Count
