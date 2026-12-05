# Live E2E check of UI-audit phase 3 (sales) against the running API (5041, auto-signed-in manager) and MyCrmDev:
# product -> price book entry -> deal product -> quote + line -> SyncQuote -> order + line -> activate -> invoice ->
# payment, plus catalogs/categories and contracts. Everything it creates is removed at the end.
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
function Items($r) { if ($null -eq $r.Json) { return @() }; if ($r.Json.items) { return @($r.Json.items) }; return @() }
function Id($r) { if ($r.Json.data.id) { $r.Json.data.id } else { $r.Json.id } }
function Short($r) { $b = [string]$r.Body; "$($r.Status) $($b.Substring(0, [Math]::Min(220, $b.Length)))" }
function Sql($q) { ((sqlcmd -S "(localdb)\mssqllocaldb" -d MyCrmDev -I -h -1 -W -Q "SET NOCOUNT ON; $q") | Select-Object -First 1) -as [string] }
$stamp = [DateTime]::UtcNow.Ticks
$code = "P3-$stamp".Substring(0, 20)
# A page filter as the client sends it (server-paging.ts toPageRequestBody): eq 0, in 3.
function F($value, $op = 0) { @{ value = [string]$value; conOp = $op } }

# 1. Products
$p = Call Post 'Products/v1' @{ name = "P3 Widget $stamp"; code = $code; sku = ''; productFamily = 'Hardware'; description = 'p3'; isActive = $true }
$productId = Id $p
Check 'product created (POST Products/v1)' ($p.Status -eq 200 -and $productId) (Short $p)
$dup = Call Post 'Products/v1' @{ name = "P3 Dup $stamp"; code = $code; isActive = $true }
Check 'same code again in the workspace is a 409' ($dup.Status -eq 409) (Short $dup)
$b1 = Call Post 'Products/v1' @{ name = "P3 Blank A $stamp"; code = ''; isActive = $true }
$b2 = Call Post 'Products/v1' @{ name = "P3 Blank B $stamp"; code = ' '; isActive = $true }
Check 'two products without a code both save (blank = none)' ($b1.Status -eq 200 -and $b2.Status -eq 200) "$($b1.Status) $($b2.Status)"
$pu = Call Put 'Products/v1' @{ id = $productId; name = "P3 Widget $stamp v2"; code = $code; sku = 'SKU-1'; productFamily = 'Hardware'; description = 'p3'; isActive = $true }
$pg = Call Get "Products/v1/$productId" $null
Check 'product edited and read back (PUT, GET {id})' ($pu.Status -eq 200 -and $pg.Json.name -eq "P3 Widget $stamp v2" -and $pg.Json.sku -eq 'SKU-1' -and $pg.Json.code -eq $code) (Short $pg)
$pp = Call Post 'Products/v1/page' @{ pageIndex = 1; pageSize = 10; search = "P3 Widget $stamp" }
Check 'products page finds it by name' ($pp.Status -eq 200 -and @(Items $pp | Where-Object id -eq $productId).Count -eq 1) (Short $pp)

# 2. Price book entry in the Standard Price Book
$books = Call Post 'PriceBooks/v1/all' @{}
$std = Items $books | Where-Object isStandard | Select-Object -First 1
Check 'price books listed (PriceBooks/v1/all), standard found' ($books.Status -eq 200 -and $std) (Short $books)
$bk = Call Get "PriceBooks/v1/$($std.id)" $null; Check 'price book by id' ($bk.Status -eq 200 -and $bk.Json.id -eq $std.id) (Short $bk)
$e = Call Post 'PricebookEntries/v1' @{ priceBookId = $std.id; productId = $productId; listPrice = 100; isActive = $true; useStandardPrice = $false }
$entryId = Id $e
Check 'price book entry created at 100' ($e.Status -eq 200 -and $entryId -and $e.Json.productName -eq "P3 Widget $stamp v2") (Short $e)
$eu = Call Put 'PricebookEntries/v1' @{ id = $entryId; listPrice = 125; isActive = $true; useStandardPrice = $false }
Check 'entry price changed to 125' ($eu.Status -eq 200 -and [decimal]$eu.Json.listPrice -eq 125) (Short $eu)
$ep = Call Post 'PricebookEntries/v1/page' @{ pageIndex = 1; pageSize = 10; search = "P3 Widget $stamp"; filters = @{ PriceBookId = (F $std.id) } }
Check 'entries page of the book names the product' ($ep.Status -eq 200 -and @(Items $ep | Where-Object { $_.id -eq $entryId -and $_.productCode -eq $code }).Count -eq 1) (Short $ep)
$ea = Call Post 'PricebookEntries/v1/all' @{ filters = @{ ProductId = @{ value = $productId } } }
Check 'entries of the product (all, filter ProductId)' ($ea.Status -eq 200 -and @(Items $ea).Count -eq 1) (Short $ea)

# 3. Catalog, category, product in category
$cat = Call Post 'Catalogs/v1' @{ name = "P3 Catalog $stamp"; description = ''; isActive = $true; sortOrder = 0 }
$catalogId = Id $cat
$ct = Call Post 'Categories/v1' @{ name = "P3 Category $stamp"; description = ''; catalogId = $catalogId; parentCategoryId = ''; isActive = $true; sortOrder = 0 }
$categoryId = Id $ct
Check 'catalog and top-level category created' ($cat.Status -eq 200 -and $ct.Status -eq 200 -and $categoryId) "$(Short $cat) | $(Short $ct)"
$link = Call Post 'ProductCategories/v1' @{ productId = $productId; categoryId = $categoryId }
$linkId = Id $link
$cg = Call Get "Categories/v1/$categoryId" $null
$cgc = Call Get "Catalogs/v1/$catalogId" $null
Check 'product added to category; counts read back' ($link.Status -eq 200 -and $cg.Json.productCount -eq 1 -and $cgc.Json.categoryCount -eq 1) "$(Short $link) | products=$($cg.Json.productCount) categories=$($cgc.Json.categoryCount)"
$pcl = Call Post 'ProductCategories/v1/all' @{ filters = @{ ProductId = @{ value = $productId } } }
Check "product's categories (ProductCategories/v1/all)" ($pcl.Status -eq 200 -and @(Items $pcl).Count -eq 1) (Short $pcl)
$cu = Call Put 'Catalogs/v1' @{ id = $catalogId; name = "P3 Catalog $stamp v2"; description = 'x'; isActive = $true; sortOrder = 1; clearEffectiveDates = $true }
$cau = Call Put 'Categories/v1' @{ id = $categoryId; name = "P3 Category $stamp v2"; description = ''; catalogId = $catalogId; parentCategoryId = ''; isActive = $true; sortOrder = 1 }
Check 'catalog and category edited' ($cu.Status -eq 200 -and $cau.Status -eq 200 -and (Call Post 'Catalogs/v1/all' @{}).Body -match "P3 Catalog $stamp v2") "$(Short $cu) | $(Short $cau)"

# 4. Account, deal, deal product
$acc = Call Post 'Accounts/v1' @{ name = "P3 Account $stamp" }; $accId = Id $acc
$stage = (Sql "SELECT TOP 1 Id FROM CRM.OpportunityStage WHERE TenantId='$tenant' ORDER BY Code").Trim()
$opp = Call Post 'Opportunitys/v1' @{ description = "P3 Deal $stamp"; accountId = $accId; opportunityStageId = $stage; amount = 0; expectedCloseDate = (Get-Date).AddDays(30).ToUniversalTime().ToString('o') }
$oppId = Id $opp
Check 'account and deal created' ($acc.Status -eq 200 -and $opp.Status -eq 200 -and $oppId) "$(Short $acc) | $(Short $opp)"
$op = Call Post 'OpportunityProducts/v1' @{ opportunityId = $oppId; pricebookEntryId = $entryId; quantity = 2; unitPrice = 125; discount = 0; description = '' }
$opId = Id $op
$amount = Sql "SELECT CAST(Amount AS decimal(18,2)) FROM CRM.Opportunity WHERE Id='$oppId'"
Check 'deal product added; deal amount = 250 in the DB' ($op.Status -eq 200 -and [decimal]$amount -eq 250) "$(Short $op) | amount=$amount"
$opu = Call Put 'OpportunityProducts/v1' @{ id = $opId; quantity = 3; unitPrice = 125; discount = 0; description = 'three' }
$amount = Sql "SELECT CAST(Amount AS decimal(18,2)) FROM CRM.Opportunity WHERE Id='$oppId'"
$opl = Call Post 'OpportunityProducts/v1/GetAll' @{ opportunityId = $oppId }
Check 'deal product edited to 3; amount 375; listed' ($opu.Status -eq 200 -and [decimal]$amount -eq 375 -and @(Items $opl).Count -eq 1) "$(Short $opu) | amount=$amount"
$opp2 = Call Post 'OpportunityProducts/v1/page' @{ pageIndex = 1; pageSize = 10; filters = @{ PricebookEntryId = (F $entryId 3) } }
Check "deal lines of the entry (page, PricebookEntryId in)" ($opp2.Status -eq 200 -and @(Items $opp2).Count -eq 1) (Short $opp2)

# 5. Quote, line, sync
$q = Call Post 'Quotes/v1' @{ name = "P3 Quote $stamp"; opportunityId = $oppId; status = 'Draft'; expirationDate = (Get-Date).AddDays(14).ToUniversalTime().ToString('o'); description = '' }
$quoteId = Id $q
Check 'quote created on the deal' ($q.Status -eq 200 -and $quoteId) (Short $q)
$ql = Call Post 'QuoteLineItems/v1' @{ quoteId = $quoteId; pricebookEntryId = $entryId; quantity = 1; unitPrice = 125; discount = 0 }
$qlId = Id $ql
$qlu = Call Put 'QuoteLineItems/v1' @{ id = $qlId; quantity = 4; unitPrice = 120; discount = 0 }
$qls = Call Post 'QuoteLineItems/v1/GetAll' @{ quoteId = $quoteId }
Check 'quote line added, edited, listed' ($ql.Status -eq 200 -and $qlu.Status -eq 200 -and @(Items $qls).Count -eq 1 -and [decimal](Items $qls)[0].quantity -eq 4) "$(Short $ql) | $(Short $qlu)"
$qe = Call Put 'Quotes/v1' @{ id = $quoteId; name = "P3 Quote $stamp v2"; status = 'Draft'; expirationDate = $null; description = 'edited' }
Check 'quote edited' ($qe.Status -eq 200 -and (Sql "SELECT Name FROM CRM.Quote WHERE Id='$quoteId'").Trim() -eq "P3 Quote $stamp v2") (Short $qe)
$sy = Call Post 'Quotes/v1/SyncQuote' @{ id = $quoteId }
$synced = Sql "SELECT CAST(IsSynced AS int) FROM CRM.Quote WHERE Id='$quoteId'"
Check 'SyncQuote: the quote is the deal''s synced quote (DB)' ($sy.Status -eq 200 -and $synced.Trim() -eq '1') "$(Short $sy) | synced=$synced"
$qa = Call Post 'Quotes/v1/GetAll' @{ opportunityId = $oppId }
$qp = Call Post 'Quotes/v1/page' @{ pageIndex = 1; pageSize = 6; filters = @{ Id = (F $quoteId 3) } }
Check "deal's quotes (GetAll) and quote by page filter" ($qa.Status -eq 200 -and @(Items $qa).Count -eq 1 -and $qp.Status -eq 200 -and @(Items $qp).Count -eq 1) "$(Short $qa) | $(Short $qp)"

# 6. Order, line, activate, invoice, payment
$o = Call Post 'Orders/v1' @{ orderNumber = "P3-O-$stamp"; accountId = $accId; opportunityId = $oppId; contractId = ''; quoteId = $quoteId; status = 'Draft'; orderDate = (Get-Date).ToUniversalTime().ToString('o') }
$orderId = Id $o
Check 'order created from the quote' ($o.Status -eq 200 -and $orderId) (Short $o)
$ol = Call Post 'OrderLineItems/v1' @{ orderId = $orderId; pricebookEntryId = $entryId; quantity = 2; unitPrice = 125; discount = 0 }
$olId = Id $ol
$olu = Call Put 'OrderLineItems/v1' @{ id = $olId; quantity = 2; unitPrice = 100; discount = 0 }
$ols = Call Post 'OrderLineItems/v1/GetAll' @{ orderId = $orderId }
$total = Sql "SELECT CAST(TotalAmount AS decimal(18,2)) FROM CRM.[Order] WHERE Id='$orderId'"
# The order starts with the quote's line (4 x 120 = 480); the added line ends at 2 x 100.
Check 'order copies the quote line; line added and edited; order total 680 (DB)' ($ol.Status -eq 200 -and $olu.Status -eq 200 -and @(Items $ols).Count -eq 2 -and [decimal]$total -eq 680) "$(Short $ol) | $(Short $olu) | total=$total"
$act = Call Put 'Orders/v1' @{ id = $orderId; status = 'Activated'; orderDate = (Get-Date).ToUniversalTime().ToString('o') }
Check 'order activated (PUT status)' ($act.Status -eq 200 -and (Sql "SELECT Status FROM CRM.[Order] WHERE Id='$orderId'").Trim() -eq 'Activated') (Short $act)
$opg = Call Post 'Orders/v1/page' @{ pageIndex = 1; pageSize = 6; filters = @{ OpportunityId = (F $oppId) } }
Check "deal's orders (page, OpportunityId)" ($opg.Status -eq 200 -and @(Items $opg).Count -eq 1) (Short $opg)
$inv = Call Post 'Invoices/v1/GenerateInvoice' @{ orderId = $orderId }
$invoiceId = Id $inv
Check 'invoice generated from the order' ($inv.Status -eq 200 -and $invoiceId) (Short $inv)
$ig = Call Get "Invoices/v1/$invoiceId" $null
$due = (Sql "SELECT CAST(TotalAmount AS decimal(18,2)) FROM CRM.Invoice WHERE Id='$invoiceId'")
Check 'invoice read by id; total = order total' ($ig.Status -eq 200 -and [decimal]$due -eq [decimal]$total) "$(Short $ig) | total=$due"
$again = Call Post 'Invoices/v1/GenerateInvoice' @{ orderId = $orderId }
Check 'second invoice for the same order refused (4xx)' ($again.Status -ge 400 -and $again.Status -lt 500) (Short $again)
$pay = Call Post 'Payments/v1/RecordPayment' @{ invoiceId = $invoiceId; amount = [decimal]$due; paymentDate = (Get-Date).ToUniversalTime().ToString('o'); method = 'Bank Transfer'; reference = "P3 $stamp" }
$ps = (Call Get "Invoices/v1/$invoiceId" $null).Json.paymentStatus
Check 'payment recorded; invoice reads Paid' ($pay.Status -eq 200 -and $ps -eq 'Paid') "$(Short $pay) | status=$ps"
$io = Call Post 'Invoices/v1/GetAll' @{ orderId = $orderId }
$ip = Call Post 'Invoices/v1/page' @{ pageIndex = 1; pageSize = 6; filters = @{ AccountId = (F $accId) } }
$pl = Call Post 'Payments/v1/GetAll' @{ invoiceId = $invoiceId }
Check "order's invoices, account's invoices, invoice's payments" ($io.Status -eq 200 -and @(Items $io).Count -eq 1 -and @(Items $ip).Count -eq 1 -and @(Items $pl).Count -eq 1) "$(Short $io) | $(Short $ip) | $(Short $pl)"

# 7. Contract
$c = Call Post 'Contracts/v1' @{ accountId = $accId; opportunityId = $oppId; startDate = (Get-Date).ToUniversalTime().ToString('o'); endDate = (Get-Date).AddMonths(12).ToUniversalTime().ToString('o'); status = 'Draft'; renewalTerms = 'Annual'; contractValue = 1200; description = 'p3' }
$contractId = Id $c
Check 'contract created with a CT- number' ($c.Status -eq 200 -and $c.Json.contractNumber -like 'CT-*') (Short $c)
$cu2 = Call Put 'Contracts/v1' @{ id = $contractId; startDate = (Get-Date).ToUniversalTime().ToString('o'); endDate = (Get-Date).AddMonths(24).ToUniversalTime().ToString('o'); status = 'Draft'; renewalTerms = 'Biennial'; contractValue = 2400; description = 'p3 v2' }
Check 'contract edited (value 2400 in the DB)' ($cu2.Status -eq 200 -and [decimal](Sql "SELECT CAST(ContractValue AS decimal(18,2)) FROM CRM.Contract WHERE Id='$contractId'") -eq 2400) (Short $cu2)
$cl = Call Post 'Contracts/v1/GetAll' @{ accountId = $accId }
$cp = Call Post 'Contracts/v1/page' @{ pageIndex = 1; pageSize = 6; filters = @{ Id = (F $contractId 3) } }
Check "account's contracts (GetAll) and page by id" ($cl.Status -eq 200 -and @(Items $cl).Count -eq 1 -and @(Items $cp).Count -eq 1) "$(Short $cl) | $(Short $cp)"
$cd = Call Delete "Contracts/v1/$contractId" $null
Check 'draft contract deleted' ($cd.Status -eq 200 -and -not (Sql "SELECT Id FROM CRM.Contract WHERE Id='$contractId'")) (Short $cd)

# Clean up, children first (each delete goes through the API; what the API refuses is reported)
$paymentIds = @(Items (Call Post 'Payments/v1/GetAll' @{ invoiceId = $invoiceId }) | ForEach-Object id)
$cleanup = @($paymentIds | ForEach-Object { ,@('Payments/v1', $_) }) + @(
  @('Invoices/v1', $invoiceId), @('Orders/v1', $orderId), @('QuoteLineItems/v1', $qlId), @('Quotes/v1', $quoteId),
  @('OpportunityProducts/v1', $opId), @('Opportunitys/v1', $oppId), @('Accounts/v1', $accId), @('ProductCategories/v1', $linkId),
  @('Categories/v1', $categoryId), @('Catalogs/v1', $catalogId), @('PricebookEntries/v1', $entryId),
  @('Products/v1', $productId), @('Products/v1', (Id $b1)), @('Products/v1', (Id $b2)))
$failed = @()
foreach ($c in $cleanup) { if ($c[1]) { $r = Call Delete "$($c[0])/$($c[1])" $null; if ($r.Status -ne 200 -and -not ($r.Status -eq 404 -and $c[0] -eq 'OpportunityProducts/v1')) { $failed += "$($c[0]) $(Short $r)" } } }
Check 'every test record deleted through the API' ($failed.Count -eq 0) ($failed -join ' || ')

$results
"{0} of {1} passed" -f @($results | Where-Object { $_ -like 'PASS*' }).Count, $results.Count
