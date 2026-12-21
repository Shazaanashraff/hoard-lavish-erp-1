# Graph Report - hoard-lavish-erp-main  (2026-12-22)

## Corpus Check
- 249 files · ~1,917,833 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1231 nodes · 2135 edges · 29 communities detected
- Extraction: 62% EXTRACTED · 38% INFERRED · 0% AMBIGUOUS · INFERRED: 802 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 3|Community 3]]
- [[_COMMUNITY_Community 4|Community 4]]
- [[_COMMUNITY_Community 5|Community 5]]
- [[_COMMUNITY_Community 6|Community 6]]
- [[_COMMUNITY_Community 7|Community 7]]
- [[_COMMUNITY_Community 8|Community 8]]
- [[_COMMUNITY_Community 9|Community 9]]
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Community 11|Community 11]]
- [[_COMMUNITY_Community 12|Community 12]]
- [[_COMMUNITY_Community 13|Community 13]]
- [[_COMMUNITY_Community 14|Community 14]]
- [[_COMMUNITY_Community 15|Community 15]]
- [[_COMMUNITY_Community 16|Community 16]]
- [[_COMMUNITY_Community 17|Community 17]]
- [[_COMMUNITY_Community 18|Community 18]]
- [[_COMMUNITY_Community 19|Community 19]]
- [[_COMMUNITY_Community 20|Community 20]]
- [[_COMMUNITY_Community 21|Community 21]]
- [[_COMMUNITY_Community 22|Community 22]]
- [[_COMMUNITY_Community 24|Community 24]]
- [[_COMMUNITY_Community 25|Community 25]]
- [[_COMMUNITY_Community 27|Community 27]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Community 36|Community 36]]

## God Nodes (most connected - your core abstractions)
1. `select()` - 81 edges
2. `loadAll()` - 32 edges
3. `set()` - 29 edges
4. `db()` - 29 edges
5. `render()` - 27 edges
6. `pane()` - 25 edges
7. `icon()` - 24 edges
8. `Icon()` - 22 edges
9. `isUuid()` - 20 edges
10. `extractDbErrorMessage()` - 19 edges

## Surprising Connections (you probably didn't know these)
- `parse()` --calls--> `readCodes()`  [INFERRED]
  companion\js\app.js → web\app\bag\bag-view.tsx
- `parse()` --calls--> `read()`  [INFERRED]
  companion\js\app.js → web\components\cart.tsx
- `startData()` --calls--> `skeletons()`  [INFERRED]
  companion\js\app.js → companion\js\ui.js
- `select()` --calls--> `countRemaining()`  [INFERRED]
  companion\js\auth.js → supabase\functions\send-sms\index.ts
- `openSheet()` --calls--> `indexChildren()`  [INFERRED]
  companion\js\core.js → companion\js\motion.js

## Communities

### Community 0 - "Community 0"
Cohesion: 0.04
Nodes (128): openBranches(), paintBranch(), showApp(), syncOffline(), userEmail(), grid(), monthHtml(), monthIndex() (+120 more)

### Community 1 - "Community 1"
Cohesion: 0.03
Nodes (92): clientIp(), lookupOrderAction(), requestCodeAction(), signOutAction(), verifyCodeAction(), select(), demoQuote(), quoteAction() (+84 more)

### Community 2 - "Community 2"
Cohesion: 0.03
Nodes (80): handleSaveExpense(), handleSave(), calculateCartTotals(), extractDbErrorMessage(), isLikelyConnectivityIssue(), generateInvoiceNumber(), generateTransferNumber(), on() (+72 more)

### Community 3 - "Community 3"
Cohesion: 0.04
Nodes (55): isInPeriod(), load(), parseBusinessDate(), fetchExpenses(), insertExpense(), fmtCurrency(), describeOffer(), generateDayEndReport() (+47 more)

### Community 4 - "Community 4"
Cohesion: 0.04
Nodes (41): async(), deleteCustomer(), fetchCustomers(), handleDeleteConfirm(), handleSaveCustomer(), insertCustomer(), mapCustomer(), openProfile() (+33 more)

### Community 5 - "Community 5"
Cohesion: 0.05
Nodes (45): activeBrandNames(), findActiveBrandByName(), loadLocalBrands(), mergeBrandsLWW(), pruneBrandTombstones(), saveLocalBrands(), activeCategoryNames(), findActiveCategoryByName() (+37 more)

### Community 6 - "Community 6"
Cohesion: 0.05
Nodes (37): cell(), clean(), dec(), int(), num(), pdfBlob(), pdfStr(), safe() (+29 more)

### Community 7 - "Community 7"
Cohesion: 0.06
Nodes (37): begin(), doSignOut(), mount(), parse(), refresh(), route(), setNav(), showLogin() (+29 more)

### Community 8 - "Community 8"
Cohesion: 0.07
Nodes (34): interpretGatewayResponse(), postToGateway(), senderIdFormatError(), countRemaining(), handleVerifySender(), json(), maskMsisdn(), rejectUnlessShopDevice() (+26 more)

### Community 9 - "Community 9"
Cohesion: 0.06
Nodes (23): clearSnapshot(), loadSnapshot(), open(), run(), saveSnapshot(), async(), generateTransferPDF(), handleConfirmVariationPrint() (+15 more)

### Community 10 - "Community 10"
Cohesion: 0.06
Nodes (28): getThermalPrinterForBranch(), isMountLaviniaBranch(), normalizeBranchName(), fetchBranches(), getDefaultThermalPrinter(), insertBranch(), resolveThermalPrinterName(), updateBranch() (+20 more)

### Community 11 - "Community 11"
Cohesion: 0.09
Nodes (22): applyOfferShares(), allocate(), computeExchangeOfferAdjustment(), localDateString(), evaluateOffers(), fromCents(), getOfferStatus(), isOfferLive() (+14 more)

### Community 12 - "Community 12"
Cohesion: 0.09
Nodes (16): classifyTouch(), host(), BagLink(), readCodes(), saveCodes(), read(), useCart(), CheckoutForm() (+8 more)

### Community 13 - "Community 13"
Cohesion: 0.1
Nodes (15): addSupplier(), deleteSupplier(), deleteSupplierTransaction(), fetchSuppliers(), fetchSupplierTransactions(), handleDeleteConfirm(), handleDeleteTransaction(), handleSaveEditTransaction() (+7 more)

### Community 14 - "Community 14"
Cohesion: 0.09
Nodes (14): run(), completeSaleRPC(), fetchExchanges(), fetchSales(), fetchSalesForTopPerformers(), fetchSalesSummary(), insertExchange(), isMissingOfferColumn() (+6 more)

### Community 15 - "Community 15"
Cohesion: 0.14
Nodes (14): cents(), pickShippingRate(), priceOrder(), toLocalPhone(), allocate(), computeExchangeOfferAdjustment(), evaluateOffers(), fromCents() (+6 more)

### Community 16 - "Community 16"
Cohesion: 0.15
Nodes (12): isForeignKeyViolation(), loadMoreMovements(), deleteDamagedGood(), deleteDamagedGoodByRecord(), fetchDamagedGoods(), insertDamagedGood(), fetchBranchStock(), fetchStockMovements() (+4 more)

### Community 17 - "Community 17"
Cohesion: 0.22
Nodes (6): availabilityLabel(), buildProduct(), num(), stockLabel(), formatLKR(), ProductCard()

### Community 18 - "Community 18"
Cohesion: 0.28
Nodes (4): onChange(), selectAllShown(), setGroup(), toggleOne()

### Community 19 - "Community 19"
Cohesion: 0.67
Nodes (6): describe(), findProductByCode(), handleKeyDown(), handlePick(), handleScan(), show()

### Community 20 - "Community 20"
Cohesion: 0.38
Nodes (4): connectDevice(), getDeviceStatus(), signInSandboxDevice(), submit()

### Community 21 - "Community 21"
Cohesion: 0.33
Nodes (4): norm(), normalize(), buildBootstrap(), transformMigration()

### Community 22 - "Community 22"
Cohesion: 0.67
Nodes (5): findProduct(), item(), norm(), pickColor(), resolveOutfits()

### Community 24 - "Community 24"
Cohesion: 0.83
Nodes (3): allocateDiscountByUnits(), getEffectiveLineTotal(), round2()

### Community 25 - "Community 25"
Cohesion: 0.5
Nodes (2): availableActions(), ids()

### Community 27 - "Community 27"
Cohesion: 0.83
Nodes (3): iso(), makeBrand(), makeCategory()

### Community 28 - "Community 28"
Cohesion: 0.67
Nodes (2): buildProductRevenueStats(), getTopRevenueAndQuantityProducts()

### Community 29 - "Community 29"
Cohesion: 0.67
Nodes (2): Garment(), shapeFor()

### Community 36 - "Community 36"
Cohesion: 1.0
Nodes (2): at(), raw()

## Knowledge Gaps
- **Thin community `Community 25`** (4 nodes): `orderActions.ts`, `availableActions()`, `website-order-actions.test.ts`, `ids()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 28`** (4 nodes): `buildProductRevenueStats()`, `getTopRevenueAndQuantityProducts()`, `netLineValue()`, `revenue.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 29`** (4 nodes): `Garment()`, `shapeFor()`, `swatchFor()`, `garment.tsx`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 36`** (3 nodes): `at()`, `raw()`, `data.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `select()` connect `Community 1` to `Community 2`, `Community 3`, `Community 4`, `Community 5`, `Community 7`, `Community 8`, `Community 9`, `Community 10`, `Community 13`, `Community 14`, `Community 16`?**
  _High betweenness centrality (0.184) - this node is a cross-community bridge._
- **Why does `set()` connect `Community 4` to `Community 0`, `Community 1`, `Community 2`, `Community 5`, `Community 8`, `Community 11`?**
  _High betweenness centrality (0.115) - this node is a cross-community bridge._
- **Why does `loadAll()` connect `Community 5` to `Community 2`, `Community 3`, `Community 4`, `Community 7`, `Community 9`, `Community 10`, `Community 13`, `Community 14`, `Community 16`?**
  _High betweenness centrality (0.086) - this node is a cross-community bridge._
- **Are the 78 inferred relationships involving `select()` (e.g. with `json()` and `fetchBranches()`) actually correct?**
  _`select()` has 78 INFERRED edges - model-reasoned connections that need verification._
- **Are the 30 inferred relationships involving `loadAll()` (e.g. with `loadCachedProducts()` and `fetchProductsWithStock()`) actually correct?**
  _`loadAll()` has 30 INFERRED edges - model-reasoned connections that need verification._
- **Are the 28 inferred relationships involving `set()` (e.g. with `registerChart()` and `applyRaw()`) actually correct?**
  _`set()` has 28 INFERRED edges - model-reasoned connections that need verification._
- **Are the 28 inferred relationships involving `db()` (e.g. with `requestCodeAction()` and `verifyCodeAction()`) actually correct?**
  _`db()` has 28 INFERRED edges - model-reasoned connections that need verification._