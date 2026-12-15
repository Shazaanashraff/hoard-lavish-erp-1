# Graph Report - hoard-lavish-erp-main  (2026-12-13)

## Corpus Check
- 153 files · ~1,802,828 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 875 nodes · 1508 edges · 30 communities detected
- Extraction: 65% EXTRACTED · 35% INFERRED · 0% AMBIGUOUS · INFERRED: 522 edges (avg confidence: 0.8)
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
- [[_COMMUNITY_Community 27|Community 27]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Community 32|Community 32]]

## God Nodes (most connected - your core abstractions)
1. `select()` - 45 edges
2. `loadAll()` - 32 edges
3. `set()` - 26 edges
4. `render()` - 24 edges
5. `icon()` - 23 edges
6. `pane()` - 23 edges
7. `$()` - 18 edges
8. `money()` - 17 edges
9. `isUuid()` - 17 edges
10. `refresh()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `readSession()` --calls--> `parse()`  [INFERRED]
  companion\js\auth.js → companion\js\app.js
- `startData()` --calls--> `skeletons()`  [INFERRED]
  companion\js\app.js → companion\js\ui.js
- `refresh()` --calls--> `isSignedIn()`  [INFERRED]
  companion\js\app.js → companion\js\auth.js
- `refresh()` --calls--> `plan()`  [INFERRED]
  companion\js\app.js → companion\js\data.js
- `countRemaining()` --calls--> `select()`  [INFERRED]
  supabase\functions\send-sms\index.ts → companion\js\auth.js

## Communities

### Community 0 - "Community 0"
Cohesion: 0.03
Nodes (63): handleSaveExpense(), handleSave(), calculateCartTotals(), extractDbErrorMessage(), isLikelyConnectivityIssue(), generateInvoiceNumber(), generateTransferNumber(), isUuid() (+55 more)

### Community 1 - "Community 1"
Cohesion: 0.07
Nodes (69): openBranches(), userEmail(), openSheet(), billsFor(), branchName(), daySummary(), expenseSummary(), heatmap() (+61 more)

### Community 2 - "Community 2"
Cohesion: 0.07
Nodes (43): begin(), doSignOut(), mount(), paintBranch(), parse(), refresh(), route(), setNav() (+35 more)

### Community 3 - "Community 3"
Cohesion: 0.06
Nodes (42): parseBusinessDate(), fmtCurrency(), describeOffer(), generateTransferPDF(), getMountLaviniaDefaultPrinter(), getThermalPrinterName(), handleAddToCart(), handleApplyOffer() (+34 more)

### Community 4 - "Community 4"
Cohesion: 0.05
Nodes (42): activeBrandNames(), findActiveBrandByName(), loadLocalBrands(), mergeBrandsLWW(), pruneBrandTombstones(), saveLocalBrands(), activeCategoryNames(), findActiveCategoryByName() (+34 more)

### Community 5 - "Community 5"
Cohesion: 0.06
Nodes (35): select(), fetchBranches(), getDefaultThermalPrinter(), insertBranch(), resolveThermalPrinterName(), getCollections(), getProductBySlug(), getProducts() (+27 more)

### Community 6 - "Community 6"
Cohesion: 0.06
Nodes (31): async(), fetchCustomers(), loadLocalBranches(), saveLocalBranches(), upsertLocalBranch(), isCacheFresh(), loadCachedCustomers(), removeCachedCustomer() (+23 more)

### Community 7 - "Community 7"
Cohesion: 0.07
Nodes (32): AuthError, isSignedIn(), readSession(), refresh(), signIn(), signOut(), store(), token() (+24 more)

### Community 8 - "Community 8"
Cohesion: 0.07
Nodes (24): getThermalPrinterForBranch(), isMountLaviniaBranch(), normalizeBranchName(), updateBranch(), attemptLogin(), handleBackspace(), handlePinInput(), onKeyDown() (+16 more)

### Community 9 - "Community 9"
Cohesion: 0.08
Nodes (22): localDateString(), addDays(), avg(), blankOffer(), dealPreview(), fmtDate(), loadResults(), openNew() (+14 more)

### Community 10 - "Community 10"
Cohesion: 0.08
Nodes (17): async(), handleConfirmVariationPrint(), handleDeleteConfirm(), handleDeleteKeepSales(), handleDeleteRequest(), handleDeleteWithSales(), handlePrintBarcode(), handleSubmitAdjustment() (+9 more)

### Community 11 - "Community 11"
Cohesion: 0.13
Nodes (28): accentFor(), addDays(), allocate(), applyRaw(), baseName(), cents(), datedQueries(), dateRange() (+20 more)

### Community 12 - "Community 12"
Cohesion: 0.1
Nodes (15): addSupplier(), recordSupplierExpense(), deleteSupplier(), deleteSupplierTransaction(), fetchSuppliers(), fetchSupplierTransactions(), handleDeleteConfirm(), handleDeleteTransaction() (+7 more)

### Community 13 - "Community 13"
Cohesion: 0.09
Nodes (10): isInPeriod(), load(), fetchExpenses(), insertExpense(), generateDayEndReport(), handleGenerateDayReport(), load(), timeAgo() (+2 more)

### Community 14 - "Community 14"
Cohesion: 0.16
Nodes (12): applyOfferShares(), allocate(), computeExchangeOfferAdjustment(), evaluateOffers(), fromCents(), getOfferProgress(), getOfferStatus(), isOfferLive() (+4 more)

### Community 15 - "Community 15"
Cohesion: 0.16
Nodes (9): deleteCustomer(), handleDeleteConfirm(), handleSaveCustomer(), insertCustomer(), mapCustomer(), openProfile(), openSms(), updateCustomer() (+1 more)

### Community 16 - "Community 16"
Cohesion: 0.18
Nodes (7): createBuyXGetYViaUI(), getDeviceToken(), insertOffer(), openView(), resetOfferFixtures(), sandboxRest(), todayLocal()

### Community 17 - "Community 17"
Cohesion: 0.18
Nodes (9): cell(), clean(), dec(), int(), num(), pdfBlob(), pdfStr(), safe() (+1 more)

### Community 18 - "Community 18"
Cohesion: 0.28
Nodes (4): onChange(), selectAllShown(), setGroup(), toggleOne()

### Community 19 - "Community 19"
Cohesion: 0.36
Nodes (6): POST(), aggregate(), clampSec(), isEmpty(), normalisePath(), short()

### Community 20 - "Community 20"
Cohesion: 0.43
Nodes (6): grid(), monthHtml(), monthIndex(), openCalendar(), parts(), monthGrid()

### Community 21 - "Community 21"
Cohesion: 0.38
Nodes (4): connectDevice(), getDeviceStatus(), signInSandboxDevice(), submit()

### Community 22 - "Community 22"
Cohesion: 0.67
Nodes (6): describe(), findProductByCode(), handleKeyDown(), handlePick(), handleScan(), show()

### Community 23 - "Community 23"
Cohesion: 0.4
Nodes (2): buildProduct(), num()

### Community 24 - "Community 24"
Cohesion: 0.5
Nodes (2): buildBootstrap(), transformMigration()

### Community 25 - "Community 25"
Cohesion: 0.83
Nodes (3): allocateDiscountByUnits(), getEffectiveLineTotal(), round2()

### Community 27 - "Community 27"
Cohesion: 0.83
Nodes (3): iso(), makeBrand(), makeCategory()

### Community 28 - "Community 28"
Cohesion: 0.67
Nodes (2): buildProductRevenueStats(), getTopRevenueAndQuantityProducts()

### Community 29 - "Community 29"
Cohesion: 0.67
Nodes (2): classifyTouch(), host()

### Community 32 - "Community 32"
Cohesion: 1.0
Nodes (2): at(), raw()

## Knowledge Gaps
- **Thin community `Community 23`** (6 nodes): `buildProduct()`, `compareSizes()`, `num()`, `resolvePrice()`, `stockLabel()`, `catalog-core.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 24`** (5 nodes): `normalize()`, `buildBootstrap()`, `transformMigration()`, `sandbox-build.mjs`, `sandbox-bootstrap.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 28`** (4 nodes): `buildProductRevenueStats()`, `getTopRevenueAndQuantityProducts()`, `netLineValue()`, `revenue.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 29`** (4 nodes): `chooseLastTouch()`, `classifyTouch()`, `host()`, `attribution.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 32`** (3 nodes): `at()`, `raw()`, `data.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `set()` connect `Community 6` to `Community 0`, `Community 1`, `Community 2`, `Community 4`, `Community 5`, `Community 9`, `Community 11`, `Community 19`?**
  _High betweenness centrality (0.172) - this node is a cross-community bridge._
- **Why does `select()` connect `Community 5` to `Community 0`, `Community 4`, `Community 6`, `Community 7`, `Community 8`, `Community 9`, `Community 10`, `Community 12`, `Community 13`, `Community 15`?**
  _High betweenness centrality (0.143) - this node is a cross-community bridge._
- **Why does `loadAll()` connect `Community 4` to `Community 0`, `Community 2`, `Community 5`, `Community 6`, `Community 8`, `Community 9`, `Community 10`, `Community 12`, `Community 13`?**
  _High betweenness centrality (0.130) - this node is a cross-community bridge._
- **Are the 42 inferred relationships involving `select()` (e.g. with `json()` and `fetchBranches()`) actually correct?**
  _`select()` has 42 INFERRED edges - model-reasoned connections that need verification._
- **Are the 30 inferred relationships involving `loadAll()` (e.g. with `loadCachedProducts()` and `fetchProductsWithStock()`) actually correct?**
  _`loadAll()` has 30 INFERRED edges - model-reasoned connections that need verification._
- **Are the 25 inferred relationships involving `set()` (e.g. with `registerChart()` and `applyRaw()`) actually correct?**
  _`set()` has 25 INFERRED edges - model-reasoned connections that need verification._
- **Are the 22 inferred relationships involving `render()` (e.g. with `mount()` and `daySummary()`) actually correct?**
  _`render()` has 22 INFERRED edges - model-reasoned connections that need verification._