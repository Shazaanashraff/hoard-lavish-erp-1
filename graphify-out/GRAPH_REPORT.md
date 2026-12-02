# Graph Report - hoard-lavish-erp-main  (2026-12-02)

## Corpus Check
- 100 files · ~1,746,574 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 578 nodes · 840 edges · 23 communities detected
- Extraction: 70% EXTRACTED · 30% INFERRED · 0% AMBIGUOUS · INFERRED: 250 edges (avg confidence: 0.8)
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
- [[_COMMUNITY_Community 23|Community 23]]
- [[_COMMUNITY_Community 24|Community 24]]

## God Nodes (most connected - your core abstractions)
1. `loadAll()` - 31 edges
2. `set()` - 17 edges
3. `isUuid()` - 17 edges
4. `extractDbErrorMessage()` - 13 edges
5. `parseBusinessDate()` - 11 edges
6. `makeUuid()` - 11 edges
7. `fmtCurrency()` - 8 edges
8. `buildSaleReceiptHtml()` - 8 edges
9. `buildExchangeReceiptHtml()` - 8 edges
10. `handleAddToCart()` - 7 edges

## Surprising Connections (you probably didn't know these)
- `isInPeriod()` --calls--> `parseBusinessDate()`  [INFERRED]
  components\Accounting.tsx → C:\Users\moham\Desktop\HoardLavish\hoard-lavish-erp-main\utils\dateTime.ts
- `timeAgo()` --calls--> `parseBusinessDate()`  [INFERRED]
  components\Dashboard\index.tsx → C:\Users\moham\Desktop\HoardLavish\hoard-lavish-erp-main\utils\dateTime.ts
- `mergeOffersLWW()` --calls--> `set()`  [INFERRED]
  services\localOffers.ts → components\Offers\OffersManager.tsx
- `loadAll()` --calls--> `fetchProductsWithStock()`  [INFERRED]
  context\StoreContext.tsx → C:\Users\moham\Desktop\HoardLavish\hoard-lavish-erp-main\services\db\products.ts
- `loadAll()` --calls--> `fetchExchanges()`  [INFERRED]
  context\StoreContext.tsx → services\db\sales.ts

## Communities

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (39): handleSaveExpense(), handleSave(), calculateCartTotals(), generateInvoiceNumber(), generateTransferNumber(), isUuid(), makeUuid(), handleCreateCustomer() (+31 more)

### Community 1 - "Community 1"
Cohesion: 0.05
Nodes (35): loadLocalBranches(), saveLocalBranches(), upsertLocalBranch(), exchangeKey(), loadCachedExchanges(), mergeExchangesById(), saveCachedExchanges(), twoWeeksAgoDate() (+27 more)

### Community 2 - "Community 2"
Cohesion: 0.06
Nodes (42): parseBusinessDate(), fmtCurrency(), describeOffer(), generateTransferPDF(), getMountLaviniaDefaultPrinter(), getThermalPrinterName(), handleAddToCart(), handleApplyOffer() (+34 more)

### Community 3 - "Community 3"
Cohesion: 0.06
Nodes (37): extractDbErrorMessage(), isLikelyConnectivityIssue(), json(), offlineDecision(), runVerify(), buildRecipients(), cancelSmsCampaign(), fetchSmsCampaign() (+29 more)

### Community 4 - "Community 4"
Cohesion: 0.08
Nodes (17): async(), handleConfirmVariationPrint(), handleDeleteConfirm(), handleDeleteKeepSales(), handleDeleteRequest(), handleDeleteWithSales(), handlePrintBarcode(), handleSubmitAdjustment() (+9 more)

### Community 5 - "Community 5"
Cohesion: 0.09
Nodes (22): async(), deleteCustomer(), fetchCustomers(), handleDeleteConfirm(), handleSaveCustomer(), insertCustomer(), mapCustomer(), openProfile() (+14 more)

### Community 6 - "Community 6"
Cohesion: 0.08
Nodes (18): fmtDate(), addSupplier(), recordSupplierExpense(), deleteSupplier(), deleteSupplierTransaction(), fetchSuppliers(), fetchSupplierTransactions(), handleDeleteConfirm() (+10 more)

### Community 7 - "Community 7"
Cohesion: 0.11
Nodes (24): activeBrandNames(), findActiveBrandByName(), loadLocalBrands(), mergeBrandsLWW(), pruneBrandTombstones(), saveLocalBrands(), activeCategoryNames(), findActiveCategoryByName() (+16 more)

### Community 8 - "Community 8"
Cohesion: 0.11
Nodes (16): getThermalPrinterForBranch(), isMountLaviniaBranch(), normalizeBranchName(), fetchBranches(), getDefaultThermalPrinter(), insertBranch(), resolveThermalPrinterName(), updateBranch() (+8 more)

### Community 9 - "Community 9"
Cohesion: 0.11
Nodes (8): isInPeriod(), load(), fetchExpenses(), insertExpense(), generateDayEndReport(), handleGenerateDayReport(), load(), timeAgo()

### Community 10 - "Community 10"
Cohesion: 0.12
Nodes (13): loadResults(), completeSaleRPC(), fetchExchanges(), fetchSales(), fetchSalesForTopPerformers(), fetchSalesSummary(), insertExchange(), isMissingOfferColumn() (+5 more)

### Community 11 - "Community 11"
Cohesion: 0.18
Nodes (11): applyOfferShares(), allocate(), computeExchangeOfferAdjustment(), evaluateOffers(), fromCents(), getOfferStatus(), isOfferLive(), pctOf() (+3 more)

### Community 12 - "Community 12"
Cohesion: 0.15
Nodes (10): attemptLogin(), handleBackspace(), handlePinInput(), onKeyDown(), handleSaveUser(), addUser(), login(), insertUser() (+2 more)

### Community 13 - "Community 13"
Cohesion: 0.2
Nodes (10): loadMoreMovements(), deleteDamagedGood(), deleteDamagedGoodByRecord(), fetchDamagedGoods(), insertDamagedGood(), fetchBranchStock(), fetchStockMovements(), insertStockMovement() (+2 more)

### Community 14 - "Community 14"
Cohesion: 0.21
Nodes (7): mergeOffersLWW(), saveLocalOffers(), getLocalNamespace(), hasElectronLocalStore(), hasIndexedDb(), setLocalNamespace(), saveAssignedBranchId()

### Community 15 - "Community 15"
Cohesion: 0.26
Nodes (9): localDateString(), addDays(), avg(), blankOffer(), dealPreview(), duplicate(), openNew(), submit() (+1 more)

### Community 16 - "Community 16"
Cohesion: 0.31
Nodes (6): interpretGatewayResponse(), postToGateway(), senderIdFormatError(), handleVerifySender(), maskMsisdn(), sendOne()

### Community 17 - "Community 17"
Cohesion: 0.32
Nodes (4): onChange(), selectAllShown(), setGroup(), toggleOne()

### Community 18 - "Community 18"
Cohesion: 0.67
Nodes (6): describe(), findProductByCode(), handleKeyDown(), handlePick(), handleScan(), show()

### Community 19 - "Community 19"
Cohesion: 0.5
Nodes (2): toRow(), upsertOffer()

### Community 20 - "Community 20"
Cohesion: 0.83
Nodes (3): allocateDiscountByUnits(), getEffectiveLineTotal(), round2()

### Community 23 - "Community 23"
Cohesion: 0.83
Nodes (3): iso(), makeBrand(), makeCategory()

### Community 24 - "Community 24"
Cohesion: 0.67
Nodes (2): buildProductRevenueStats(), getTopRevenueAndQuantityProducts()

## Knowledge Gaps
- **Thin community `Community 19`** (5 nodes): `fetchOffers()`, `mapOffer()`, `toRow()`, `upsertOffer()`, `offers.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 24`** (4 nodes): `buildProductRevenueStats()`, `getTopRevenueAndQuantityProducts()`, `netLineValue()`, `revenue.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `loadAll()` connect `Community 1` to `Community 0`, `Community 3`, `Community 4`, `Community 5`, `Community 6`, `Community 7`, `Community 8`, `Community 9`, `Community 10`, `Community 13`?**
  _High betweenness centrality (0.221) - this node is a cross-community bridge._
- **Why does `set()` connect `Community 1` to `Community 3`, `Community 5`, `Community 7`, `Community 14`, `Community 15`?**
  _High betweenness centrality (0.079) - this node is a cross-community bridge._
- **Why does `addCustomer()` connect `Community 0` to `Community 5`?**
  _High betweenness centrality (0.041) - this node is a cross-community bridge._
- **Are the 29 inferred relationships involving `loadAll()` (e.g. with `loadCachedProducts()` and `fetchProductsWithStock()`) actually correct?**
  _`loadAll()` has 29 INFERRED edges - model-reasoned connections that need verification._
- **Are the 16 inferred relationships involving `set()` (e.g. with `saveLocalBranches()` and `saveCachedCustomers()`) actually correct?**
  _`set()` has 16 INFERRED edges - model-reasoned connections that need verification._
- **Are the 16 inferred relationships involving `isUuid()` (e.g. with `addBranch()` and `addProduct()`) actually correct?**
  _`isUuid()` has 16 INFERRED edges - model-reasoned connections that need verification._
- **Are the 11 inferred relationships involving `extractDbErrorMessage()` (e.g. with `loadAll()` and `getProductSalesUsage()`) actually correct?**
  _`extractDbErrorMessage()` has 11 INFERRED edges - model-reasoned connections that need verification._