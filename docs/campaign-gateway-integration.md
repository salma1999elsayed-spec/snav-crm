# Campaign & CampaignMember — gateway integration

**For:** the gnav-api-gateway / integration team
**Status:** CRM service side is done, built and pushed. The gateway still has to pick up
the protos and be redeployed before the browser can reach Campaign.

---

## 1. What already shipped (nothing to do)

The CRM service already had the entities, REST endpoints and the DB migration
`20260809015915_AddCampaignAndCampaignMember`, on master, staging and every feature branch
(commit `1fe71ae`). The tables exist in every environment.

## 2. What was just added on the CRM side

| Repo | Branch | Commit | Contents |
|------|--------|--------|----------|
| `gnav-protos` | `feat/lead-created-at-crm-pin` | `b216677e` | the 4 protos below |
| `CRM` | `feat/campaign-grpc` | `a088fe8` | gRPC servers, paging/by-id handlers, Mapster, registration, csproj |

The CRM service builds clean (`dotnet build Services/CRM/CRM.csproj` → 0 errors) and registers
both gRPC servers in `Services/CRM/Constants.cs` (`UseGRPC_Services`).

## 3. The protos the gateway must add

Pull these from `gnav-protos` commit `b216677e` and wire them into the gateway exactly like
any other CRM entity (e.g. `leadsource` / `contact`):

```
api/crm/campaign/v1/campaign-v1.proto
api/crm/campaign/v1/campaign-v1-dto.proto
api/crm/campaignmember/v1/campaignmember-v1.proto
api/crm/campaignmember/v1/campaignmember-v1-dto.proto
```

- `campaign-v1.proto` → `package api.crm.campaign.v1`, `csharp_namespace App.Grpc.Protobuf.CRM.Campaign.v1`, service **`CRMCampaigns`**.
- `campaignmember-v1.proto` → `package api.crm.campaignmember.v1`, service **`CRMCampaignMembers`**.

Both reuse `api/common/v1/common-dtos.proto` for the request/response envelopes, same as every
other CRM service — no new common messages.

## 4. RPC surface → the routes to expose

### `CRMCampaigns` (full CRUD, like Contacts)

| RPC | Request | Expected BFF route |
|-----|---------|--------------------|
| `Add` | `CreateCampaignRequest` | `POST   CRM/Campaigns/v1` |
| `Update` | `UpdateCampaignRequest` | `PUT    CRM/Campaigns/v1` |
| `GetById` | `CommonActionByIdReqDto` | `GET    CRM/Campaigns/v1/{id}` |
| `Delete` | `CommonActionByIdReqDto` | `DELETE CRM/Campaigns/v1/{id}` |
| `GetPage` | `CommonGetPageReqDto` | `POST   CRM/Campaigns/v1/page` |
| `GetAll` | `CommonGetAllReqDto` | `POST   CRM/Campaigns/v1/all` |
| `GetAllByIds` | `CommonActionByIdsReqDto` | `POST   CRM/Campaigns/v1/getallbyids` |
| `LookupGetAll` | `CommonGetAllReqDto` | `POST   CRM/Campaigns/v1/lookup/all` |
| `LookupGetPage` | `CommonGetPageReqDto` | `POST   CRM/Campaigns/v1/lookup/page` |
| `LookupGetAllByIds` | `CommonActionByIdsReqDto` | `POST   CRM/Campaigns/v1/lookup/getallbyids` |
| `LookupGetById` | `CommonActionByIdReqDto` | `GET    CRM/Campaigns/v1/lookup/{id}` |

### `CRMCampaignMembers` (minimal: list, add, remove)

| RPC | Request | Expected BFF route |
|-----|---------|--------------------|
| `GetAll` | `CommonGetAllReqDto` | `POST   CRM/CampaignMembers/v1/all` |
| `Add` | `CreateCampaignMemberRequest` | `POST   CRM/CampaignMembers/v1` |
| `Delete` | `CommonActionByIdReqDto` | `DELETE CRM/CampaignMembers/v1/{id}` |

> Member lists are small, so `GetAll` returns every member for the tenant (Lead/Contact
> included) and the client filters by campaign. No paged member endpoint on purpose.

## 5. Request/response field notes

- **Dates** (`StartDate`, `EndDate`) are `google.protobuf.Timestamp`.
- **Money** (`BudgetedCost`, `ActualCost`, `ExpectedRevenue`) is `google.protobuf.DoubleValue`
  (the C# entity is `decimal?`; the service converts).
- `NumSent` is `Int32Value`; `IsActive` is a plain `bool` on the request, `BoolValue` on the
  response.
- Optional guids (`ParentCampaignId`, member `LeadId` / `ContactId`) are plain `string`; the
  service maps `""` → null, so send an empty string, never `"00000000-..."`.
- Responses follow the usual envelope: `{ status, title, data, errors }`, record at `data`,
  list at `data.items`, page at `data.items` + `data.pageInfo`. Failures come back 200 with a
  non-200 `status` — same as every other CRM entity.

## 6. Deploy order

1. Merge the `gnav-protos` protos.
2. Merge `CRM` `feat/campaign-grpc` → staging and let CI (`CI-V5-crm` → `CD-V4`) deploy the service.
3. Add the 4 protos to the gateway + the routes above, then **redeploy the gateway** — it compiles
   its own proto copy, so until it does the browser sees nothing.

## 7. After the gateway is live (frontend, separate)

Add `Campaigns` and `CampaignMembers` to the generated contract
(`crm-api.contract.generated.ts` / `CrmRecordEntity`) and move the Campaign page off
`LocalOverlayService` onto the API, same pattern as Leads/Contacts/Accounts/Opportunities.

## 7b. Same release: Task gains its lead link

Ship this with the Campaign protos so the gateway is rebuilt once.

`api/crm/task/v1/task-v1-dto.proto` gained fields — **additive only**, existing field numbers
untouched, so older clients keep working:

| Message | New fields |
|---------|-----------|
| `CreateTaskRequest` | `status`, `call_disposition`, `lead_id`, `contact_id`, `account_id`, `opportunity_id` |
| `UpdateTaskRequest` | the same + `completed_date_time` (unset = keep the stored value) |
| `TaskResponse` | `status`, `call_disposition`, `completed_date_time`, `lead_id`, `contact_id`, `account_id`, `opportunity_id` |

The Task table and `CreateTask` already had these columns; they were simply never exposed, so
no activity could be stored against a lead. No new routes — `CRM/Tasks/v1/*` already exists.
To list one lead's tasks: `POST CRM/Tasks/v1/all` with
`{ "filters": { "LeadId": { "value": "<lead guid>" } } }`.

Also fixed on the CRM side: creating or updating a task with no delivery date used to answer
with an error even though it had saved (`DeliveryDate!.Value` on a null).

## 7c. Same release: Catalogs, Categories and "Add to Category"

New on the CRM side (branch `feat/product-categories`): three tables (`Catalog`, `Category`,
`ProductCategory`, migration `AddCatalogsAndCategories`) and three gRPC services. Add these protos
to the gateway with the Campaign ones:

```
api/crm/catalog/v1/catalog-v1.proto                  service CRMCatalogs
api/crm/catalog/v1/catalog-v1-dto.proto
api/crm/category/v1/category-v1.proto                service CRMCategories
api/crm/category/v1/category-v1-dto.proto
api/crm/productcategory/v1/productcategory-v1.proto  service CRMProductCategories
api/crm/productcategory/v1/productcategory-v1-dto.proto
```

| Service | RPCs | Expected BFF routes |
|---------|------|---------------------|
| `CRMCatalogs` | same 11 as `CRMCampaigns` | `CRM/Catalogs/v1/...` |
| `CRMCategories` | same 11 as `CRMCampaigns` | `CRM/Categories/v1/...` |
| `CRMProductCategories` | `GetAll`, `Add`, `Delete` | `POST CRM/ProductCategories/v1/all`, `POST CRM/ProductCategories/v1`, `DELETE CRM/ProductCategories/v1/{id}` |

Rules the service enforces (errors come back in the usual envelope):

- A category must have a `CatalogId`; its `ParentCategoryId` (optional, `""` = top level) must be
  in the same catalog and may not be the category itself or one of its subcategories.
- Catalog names are unique per tenant; category names are unique among siblings.
- A catalog with categories, or a category with subcategories, cannot be deleted. Deleting a
  category removes its product links, never the products.
- `IsActive` is a `BoolValue`: unset means active on create and "keep" on update.
- Filters: `CRM/Categories/v1/all` takes `{ "filters": { "CatalogId": { "value": "<guid>" } } }`;
  `CRM/ProductCategories/v1/all` takes `ProductId` and/or `CategoryId` the same way.

## 7d. Same release: Products, Price Books and Price Book Entries

The tables and REST endpoints already existed; branch `feat/products-pricebooks-grpc` adds the
gRPC layer plus the spec's missing fields (migration `AddProductSkuAndPriceBookValidity`:
`Product.Sku`, `PriceBook.Description/ValidFrom/ValidTo`, `PricebookEntry.UseStandardPrice`).

```
api/crm/product/v1/product-v1.proto                  service CRMProducts
api/crm/product/v1/product-v1-dto.proto
api/crm/pricebook/v1/pricebook-v1.proto              service CRMPriceBooks
api/crm/pricebook/v1/pricebook-v1-dto.proto
api/crm/pricebookentry/v1/pricebookentry-v1.proto    service CRMPricebookEntries
api/crm/pricebookentry/v1/pricebookentry-v1-dto.proto
```

| Service | RPCs | Expected BFF routes |
|---------|------|---------------------|
| `CRMProducts` | same 11 as `CRMCampaigns` | `CRM/Products/v1/...` |
| `CRMPriceBooks` | same 11 as `CRMCampaigns` | `CRM/PriceBooks/v1/...` |
| `CRMPricebookEntries` | `GetById`, `GetAll`, `Add`, `Update`, `Delete` | `GET CRM/PricebookEntries/v1/{id}`, `POST .../all`, `POST`, `PUT`, `DELETE .../{id}` |

Rules the service enforces:

- One Standard Price Book per tenant: always active, cannot be deleted, cannot stop being the
  standard one. A second one is refused.
- `ValidTo` may not be before `ValidFrom`. On update both dates are always written (unset clears).
- Product `Code` is unique when set. A product listed in any price book cannot be deleted
  (deactivate it instead).
- An entry with `UseStandardPrice` takes its price from the product's Standard Price Book entry;
  changing a standard price moves every entry that uses it.
- Filters: `CRM/PricebookEntries/v1/all` takes `PriceBookId` and/or `ProductId`.

## 8. How to verify end to end

- Service only: `grpcurl` (or the dev reflection endpoint) against the CRM service for
  `CRMCampaigns/GetAll` returns `status: 200`.
- Through the gateway: `POST CRM/Campaigns/v1` with `{ "name": "Test" }` returns the created
  record, and `POST CRM/Campaigns/v1/page` lists it — then a browser refresh keeps it.
