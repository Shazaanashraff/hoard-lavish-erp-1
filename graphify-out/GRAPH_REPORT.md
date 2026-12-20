# Graph Report - hoard-lavish-erp-main  (2026-12-20)

## Corpus Check
- 215 files · ~1,846,233 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1106 nodes · 1915 edges · 30 communities detected
- Extraction: 63% EXTRACTED · 37% INFERRED · 0% AMBIGUOUS · INFERRED: 708 edges (avg confidence: 0.8)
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
- [[_COMMUNITY_Community 23|Community 23]]
- [[_COMMUNITY_Community 24|Community 24]]
- [[_COMMUNITY_Community 25|Community 25]]
- [[_COMMUNITY_Community 26|Community 26]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Community 33|Community 33]]

## God Nodes (most connected - your core abstractions)
1. `select()` - 72 edges
2. `loadAll()` - 32 edges
3. `set()` - 29 edges
4. `db()` - 26 edges
5. `render()` - 25 edges
6. `icon()` - 24 edges
7. `pane()` - 24 edges
8. `isUuid()` - 20 edges
9. `$()` - 18 edges
10. `extractDbErrorMessage()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `parse()` --calls--> `readSession()`  [INFERRED]
  companion\js\app.js → companion\js\auth.js
- `readCodes()` --calls--> `parse()`  [INFERRED]
  web\app\bag\bag-view.tsx → companion\js\app.js
- `read()` --calls--> `parse()`  [INFERRED]
  web\components\cart.tsx → companion\js\app.js
- `refresh()` --calls--> `isSignedIn()`  [INFERRED]
  companion\js\app.js → companion\js\auth.js
- `refresh()` --calls--> `plan()`  [INFERRED]
  companion\js\app.js → companion\js\data.js

## Communities

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (101): userEmail(), monthHtml(), money(), registerChart(), accentFor(), addDays(), allocate(), applyRaw() (+93 more)

### Community 1 - "Community 1"
Cohesion: 0.03
Nodes (77): handleSaveExpense(), isInPeriod(), load(), handleSave(), calculateCartTotals(), extractDbErrorMessage(), isLikelyConnectivityIssue(), fetchExpenses() (+69 more)

### Community 2 - "Community 2"
Cohesion: 0.04
Nodes (78): clientIp(), lookupOrderAction(), requestCodeAction(), signOutAction(), verifyCodeAction(), select(), quoteAction(), getCollections() (+70 more)

### Community 3 - "Community 3"
Cohesion: 0.03
Nodes (66): loadLocalBranches(), saveLocalBranches(), upsertLocalBranch(), activeBrandNames(), findActiveBrandByName(), loadLocalBrands(), mergeBrandsLWW(), pruneBrandTombstones() (+58 more)

### Community 4 - "Community 4"
Cohesion: 0.05
Nodes (48): parseBusinessDate(), fmtCurrency(), describeOffer(), generateDayEndReport(), getMountLaviniaDefaultPrinter(), getThermalPrinterName(), handleAddToCart(), handleApplyOffer() (+40 more)

### Community 5 - "Community 5"
Cohesion: 0.05
Nodes (54): begin(), mount(), openBranches(), paintBranch(), parse(), refresh(), route(), setNav() (+46 more)

### Community 6 - "Community 6"
Cohesion: 0.06
Nodes (24): clearSnapshot(), loadSnapshot(), open(), run(), saveSnapshot(), async(), generateTransferPDF(), handleConfirmVariationPrint() (+16 more)

### Community 7 - "Community 7"
Cohesion: 0.06
Nodes (26): getThermalPrinterForBranch(), isMountLaviniaBranch(), normalizeBranchName(), fetchBranches(), getDefaultThermalPrinter(), insertBranch(), resolveThermalPrinterName(), updateBranch() (+18 more)

### Community 8 - "Community 8"
Cohesion: 0.1
Nodes (22): applyOfferShares(), allocate(), computeExchangeOfferAdjustment(), localDateString(), evaluateOffers(), fromCents(), getOfferStatus(), isOfferLive() (+14 more)

### Community 9 - "Community 9"
Cohesion: 0.09
Nodes (22): async(), deleteCustomer(), fetchCustomers(), handleDeleteConfirm(), handleSaveCustomer(), insertCustomer(), mapCustomer(), openProfile() (+14 more)

### Community 10 - "Community 10"
Cohesion: 0.1
Nodes (21): doSignOut(), AuthError, isSignedIn(), readSession(), refresh(), signIn(), signOut(), store() (+13 more)

### Community 11 - "Community 11"
Cohesion: 0.08
Nodes (16): classifyTouch(), host(), BagLink(), readCodes(), saveCodes(), read(), useCart(), CheckoutForm() (+8 more)

### Community 12 - "Community 12"
Cohesion: 0.1
Nodes (15): addSupplier(), deleteSupplier(), deleteSupplierTransaction(), fetchSuppliers(), fetchSupplierTransactions(), handleDeleteConfirm(), handleDeleteTransaction(), handleSaveEditTransaction() (+7 more)

### Community 13 - "Community 13"
Cohesion: 0.13
Nodes (15): cents(), pickShippingRate(), priceOrder(), toLocalPhone(), allocate(), computeExchangeOfferAdjustment(), describeOffer(), evaluateOffers() (+7 more)

### Community 14 - "Community 14"
Cohesion: 0.11
Nodes (15): loadResults(), completeSaleRPC(), fetchExchanges(), fetchSales(), fetchSalesForTopPerformers(), fetchSalesSummary(), insertExchange(), isMissingOfferColumn() (+7 more)

### Community 15 - "Community 15"
Cohesion: 0.17
Nodes (12): amountString(), isPayhereConfigured(), md5(), payhereFields(), payhereNotifyValid(), payhereOutgoingHash(), POST(), aggregate() (+4 more)

### Community 16 - "Community 16"
Cohesion: 0.15
Nodes (12): isForeignKeyViolation(), loadMoreMovements(), deleteDamagedGood(), deleteDamagedGoodByRecord(), fetchDamagedGoods(), insertDamagedGood(), fetchBranchStock(), fetchStockMovements() (+4 more)

### Community 17 - "Community 17"
Cohesion: 0.18
Nodes (7): createBuyXGetYViaUI(), getDeviceToken(), insertOffer(), openView(), resetOfferFixtures(), sandboxRest(), todayLocal()

### Community 18 - "Community 18"
Cohesion: 0.18
Nodes (9): cell(), clean(), dec(), int(), num(), pdfBlob(), pdfStr(), safe() (+1 more)

### Community 19 - "Community 19"
Cohesion: 0.28
Nodes (4): onChange(), selectAllShown(), setGroup(), toggleOne()

### Community 20 - "Community 20"
Cohesion: 0.38
Nodes (4): connectDevice(), getDeviceStatus(), signInSandboxDevice(), submit()

### Community 21 - "Community 21"
Cohesion: 0.67
Nodes (6): describe(), findProductByCode(), handleKeyDown(), handlePick(), handleScan(), show()

### Community 22 - "Community 22"
Cohesion: 0.33
Nodes (4): norm(), normalize(), buildBootstrap(), transformMigration()

### Community 23 - "Community 23"
Cohesion: 0.4
Nodes (2): buildProduct(), num()

### Community 24 - "Community 24"
Cohesion: 0.5
Nodes (3): fetchOffers(), toRow(), upsertOffer()

### Community 25 - "Community 25"
Cohesion: 0.83
Nodes (3): allocateDiscountByUnits(), getEffectiveLineTotal(), round2()

### Community 26 - "Community 26"
Cohesion: 0.5
Nodes (2): availableActions(), ids()

### Community 28 - "Community 28"
Cohesion: 0.83
Nodes (3): iso(), makeBrand(), makeCategory()

### Community 29 - "Community 29"
Cohesion: 0.67
Nodes (2): buildProductRevenueStats(), getTopRevenueAndQuantityProducts()

### Community 33 - "Community 33"
Cohesion: 1.0
Nodes (2): at(), raw()

## Knowledge Gaps
- **Thin community `Community 23`** (6 nodes): `buildProduct()`, `compareSizes()`, `num()`, `resolvePrice()`, `stockLabel()`, `catalog-core.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 26`** (4 nodes): `orderActions.ts`, `availableActions()`, `website-order-actions.test.ts`, `ids()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 29`** (4 nodes): `buildProductRevenueStats()`, `getTopRevenueAndQuantityProducts()`, `netLineValue()`, `revenue.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 33`** (3 nodes): `at()`, `raw()`, `data.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `select()` connect `Community 2` to `Community 1`, `Community 3`, `Community 6`, `Community 7`, `Community 9`, `Community 10`, `Community 12`, `Community 14`, `Community 15`, `Community 16`, `Community 24`?**
  _High betweenness centrality (0.183) - this node is a cross-community bridge._
- **Why does `set()` connect `Community 3` to `Community 0`, `Community 2`, `Community 8`, `Community 9`, `Community 15`?**
  _High betweenness centrality (0.121) - this node is a cross-community bridge._
- **Why does `loadAll()` connect `Community 3` to `Community 1`, `Community 5`, `Community 6`, `Community 7`, `Community 9`, `Community 12`, `Community 14`, `Community 16`?**
  _High betweenness centrality (0.096) - this node is a cross-community bridge._
- **Are the 69 inferred relationships involving `select()` (e.g. with `json()` and `fetchBranches()`) actually correct?**
  _`select()` has 69 INFERRED edges - model-reasoned connections that need verification._
- **Are the 30 inferred relationships involving `loadAll()` (e.g. with `loadCachedProducts()` and `fetchProductsWithStock()`) actually correct?**
  _`loadAll()` has 30 INFERRED edges - model-reasoned connections that need verification._
- **Are the 28 inferred relationships involving `set()` (e.g. with `registerChart()` and `applyRaw()`) actually correct?**
  _`set()` has 28 INFERRED edges - model-reasoned connections that need verification._
- **Are the 25 inferred relationships involving `db()` (e.g. with `requestCodeAction()` and `verifyCodeAction()`) actually correct?**
  _`db()` has 25 INFERRED edges - model-reasoned connections that need verification._