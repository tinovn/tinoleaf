package feature_test

import (
	"slices"
	"strings"
	"testing"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/factory"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/database/factories"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func TestDatabaseSeederPopulatesFixedShopData(t *testing.T) {
	client := tests.New(t)
	seededAt := client.FreezeSecond().Now().UTC()

	started := time.Now()
	client.Seed("database")
	elapsed := time.Since(started)
	t.Logf("seeding took %v", elapsed)
	if elapsed >= 10*time.Second {
		t.Fatalf("seeding took %v, expected under 10s", elapsed)
	}

	// 1. Counts: 6 categories, 60 products on sale plus 2 in the trash, 150 customers, 300 orders, and
	// the test user.
	client.AssertDatabaseCount("users", 1)
	client.AssertDatabaseHas("users", db.Values{"name": "Test User", "email": "test@example.com"})
	client.AssertDatabaseCount("categories", 6)
	client.AssertDatabaseCount("tags", 4)
	client.AssertDatabaseCount("products", 62)
	client.AssertDatabaseCount("customers", 150)
	client.AssertDatabaseCount("orders", 300)

	// Anchor catalog values, including compare price, description, zero stock, and hidden items.
	client.AssertDatabaseHas("categories", db.Values{"name": "Bánh kem", "slug": "banh-kem"})
	client.AssertDatabaseHas("products", db.Values{
		"sku":           "BK-0142",
		"name":          "Bánh kem dâu 20 cm",
		"price":         int64(390_000),
		"compare_price": int64(450_000),
		"stock":         int32(32),
		"is_visible":    true,
		"description":   "Cốt bông lan vani, kem tươi và dâu Đà Lạt. Đặt trước 6 giờ.",
	})
	client.AssertDatabaseHas("products", db.Values{
		"sku":           "BK-0188",
		"name":          "Tiramisu hộp",
		"price":         int64(120_000),
		"compare_price": nil,
		"stock":         int32(0),
		"is_visible":    true,
		"description":   nil,
	})
	client.AssertDatabaseHas("products", db.Values{
		"sku":        "BT-0001",
		"name":       "Bánh trung thu 2026",
		"price":      int64(85_000),
		"stock":      int32(15),
		"is_visible": false,
	})

	ctx := client.Context()

	hiddenCount, err := model.Query[models.Product]().WhereEq("is_visible", false).WhereNull("deleted_at").Count(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if hiddenCount != 3 {
		t.Errorf("got %d hidden products, want 3", hiddenCount)
	}
	trashedCount, err := model.Query[models.Product]().WhereNotNull("deleted_at").Count(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if trashedCount != 2 {
		t.Errorf("got %d products in the trash, want 2", trashedCount)
	}

	cakes, err := model.Query[models.Category]().With("products").WhereEq("slug", "banh-kem").First(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(cakes.Products) != 10 {
		t.Errorf("category %q has %d products, want 10", cakes.Slug, len(cakes.Products))
	}

	// 2. Customer emails, masked phones, and distinct names.
	customers, err := model.Query[models.Customer]().Get(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(customers) != 150 {
		t.Fatalf("got %d customers, want 150", len(customers))
	}

	names := make(map[string]struct{}, len(customers))
	for _, customer := range customers {
		if _, exists := names[customer.Name]; exists {
			t.Errorf("duplicate customer name: %s", customer.Name)
		}
		names[customer.Name] = struct{}{}

		if !strings.HasSuffix(customer.Email, "@example.vn") {
			t.Errorf("unexpected email domain: %s", customer.Email)
		}
		if !isLowerASCII(customer.Email) {
			t.Errorf("email must be lowercase ASCII: %s", customer.Email)
		}
		switch customer.Tier {
		case "vip", "new", "regular":
		default:
			t.Errorf("unexpected tier: %s", customer.Tier)
		}

		if customer.Phone == nil {
			t.Fatalf("seeded customer %q must have phone", customer.Name)
		}
		phone := *customer.Phone
		if len(phone) != 10 || phone[0] != '0' || countASCIIDigits(phone) != 10 {
			t.Errorf("phone must be normalized 10-digit VN mobile: %s", phone)
		}
		if customer.TaxCode != nil {
			tc := *customer.TaxCode
			if len(tc) != 10 || countASCIIDigits(tc) != 10 {
				t.Errorf("tax_code must be normalized 10-digit MST: %s", tc)
			}
		}
		if customer.IDCard != nil {
			cccd := *customer.IDCard
			if len(cccd) != 12 || countASCIIDigits(cccd) != 12 {
				t.Errorf("id_card must be normalized 12-digit CCCD: %s", cccd)
			}
		}
	}

	// 3. Newest order 10482, stored as snake_case status, total 515 000, customer Lan Nguyễn,
	// placed 34 minutes before seeding.
	client.AssertDatabaseHas("orders", db.Values{
		"code":   "10482",
		"status": "new",
		"total":  int64(515_000),
	})

	newest, err := model.Query[models.Order]().
		With("customer").
		OrderByDesc("placed_at").
		First(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if newest.Code != "10482" {
		t.Errorf("newest order code = %q, want %q", newest.Code, "10482")
	}
	if newest.Status != models.OrderStatusNew {
		t.Errorf("newest order status = %q, want %q", newest.Status, models.OrderStatusNew)
	}
	if newest.Total != 515_000 {
		t.Errorf("newest order total = %d, want 515000", newest.Total)
	}
	if newest.Customer == nil || newest.Customer.Name != "Lan Nguyễn" {
		t.Errorf("newest order customer = %+v, want Lan Nguyễn", newest.Customer)
	}
	wantPlacedAt := seededAt.Add(-34 * time.Minute)
	if !newest.PlacedAt.Equal(wantPlacedAt) {
		t.Errorf("newest order placed_at = %v, want %v (34m before seeding)", newest.PlacedAt, wantPlacedAt)
	}

	// 4. New orders within last 48h, every status present, at least 10 guest orders.
	orders, err := model.Query[models.Order]().Get(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 300 {
		t.Fatalf("got %d orders, want 300", len(orders))
	}

	cutoff := seededAt.Add(-48 * time.Hour)
	var statusCounts [5]int
	guestCount := 0
	for _, order := range orders {
		if order.CustomerID == nil {
			guestCount++
		}
		switch order.Status {
		case models.OrderStatusNew:
			if order.PlacedAt.Before(cutoff) || order.PlacedAt.After(seededAt) {
				t.Errorf("new order %s placed_at %v outside last 48 hours [%v, %v]",
					order.Code, order.PlacedAt, cutoff, seededAt)
			}
			statusCounts[0]++
		case models.OrderStatusShip:
			statusCounts[1]++
		case models.OrderStatusPaid:
			statusCounts[2]++
		case models.OrderStatusCancel:
			statusCounts[3]++
		case models.OrderStatusRefund:
			statusCounts[4]++
		default:
			t.Errorf("unexpected order status %q on order %s", order.Status, order.Code)
		}
	}
	for idx, count := range statusCounts {
		if count < 1 {
			t.Errorf("expected at least one order for status index %d", idx)
		}
	}
	if guestCount < 10 {
		t.Errorf("expected at least 10 guest orders, got %d", guestCount)
	}

	// 5. At least one order placed in the previous calendar month.
	prevYear, prevMonth := seededAt.Year(), seededAt.Month()-1
	if seededAt.Month() == time.January {
		prevYear--
		prevMonth = time.December
	}
	hasPrevMonth := false
	for _, order := range orders {
		placed := order.PlacedAt.UTC()
		if placed.Year() == prevYear && placed.Month() == prevMonth {
			hasPrevMonth = true
			break
		}
	}
	if !hasPrevMonth {
		t.Errorf("expected at least one order in previous month %04d-%02d", prevYear, prevMonth)
	}
}

type orderSnapshot struct {
	code   string
	total  int64
	status models.OrderStatus
}

func seedAndCollectOrders(t *testing.T, seederNames ...string) []orderSnapshot {
	t.Helper()

	client := tests.New(t)
	client.Seed(seederNames...)

	orders, err := model.Query[models.Order]().OrderBy("code").Get(client.Context())
	if err != nil {
		t.Fatal(err)
	}
	snapshots := make([]orderSnapshot, len(orders))
	for i, order := range orders {
		snapshots[i] = orderSnapshot{
			code:   order.Code,
			total:  order.Total,
			status: order.Status,
		}
	}

	return snapshots
}

// 6. Determinism: seeding two fresh databases produces the same (code, total, status) list.
func TestDatabaseSeederIsDeterministicAcrossFreshDatabases(t *testing.T) {
	var first, second []orderSnapshot
	t.Run("first", func(t *testing.T) {
		first = seedAndCollectOrders(t, "database")
	})
	t.Run("second", func(t *testing.T) {
		second = seedAndCollectOrders(t)
	})

	if len(first) != 300 {
		t.Fatalf("got %d orders, want 300", len(first))
	}
	if !slices.Equal(first, second) {
		t.Fatalf("seeding two fresh databases produced different orders")
	}
}

func TestOrderFactorySupportsPaidAndGuestStates(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()

	defaultOrder := client.Create(factories.Order)
	if defaultOrder.CustomerID == nil {
		t.Error("default order must belong to a customer")
	}
	if defaultOrder.Status != models.OrderStatusNew {
		t.Errorf("default order status = %q, want %q", defaultOrder.Status, models.OrderStatusNew)
	}
	if defaultOrder.ItemsCount < 1 || defaultOrder.ItemsCount > 5 {
		t.Errorf("default order items_count = %d, want 1..5", defaultOrder.ItemsCount)
	}
	if defaultOrder.Total%1_000 != 0 {
		t.Errorf("default order total = %d, want multiple of 1000", defaultOrder.Total)
	}

	paidOrder := client.Create(factories.Order.State(factories.Paid))
	if paidOrder.Status != models.OrderStatusPaid {
		t.Errorf("paid order status = %q, want %q", paidOrder.Status, models.OrderStatusPaid)
	}
	client.AssertDatabaseHas("orders", db.Values{"id": paidOrder.ID, "status": "paid"})

	customersBefore, err := model.Query[models.Customer]().Count(ctx)
	if err != nil {
		t.Fatal(err)
	}
	guestOrder := client.Create(factories.GuestOrder)
	if guestOrder.CustomerID != nil {
		t.Errorf("guest order customer_id = %v, want nil", *guestOrder.CustomerID)
	}
	customersAfter, err := model.Query[models.Customer]().Count(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if customersAfter != customersBefore {
		t.Errorf("guest order factory must not create a customer: had %d, now %d", customersBefore, customersAfter)
	}

	paidGuest := client.Create(factories.GuestOrder.State(factories.Paid))
	if paidGuest.CustomerID != nil || paidGuest.Status != models.OrderStatusPaid {
		t.Errorf("paid guest order = %+v, want nil customer_id and status paid", paidGuest)
	}
	customersFinal, err := model.Query[models.Customer]().Count(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if customersFinal != customersBefore {
		t.Errorf("paid guest order factory must not create a customer: had %d, now %d", customersBefore, customersFinal)
	}
}

func TestShopSchemaConstraintsAndCatalogFactories(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()

	// Product factory creates its category, defaults stock to 0 and is_visible to true.
	product := client.Create(factories.Product)
	if product.CategoryID == 0 || product.Category == nil || product.Category.ID != product.CategoryID {
		t.Fatalf("product factory must create and associate a category: %+v", product)
	}
	if product.Stock != 0 || !product.IsVisible {
		t.Errorf("product defaults: stock=%d is_visible=%v, want 0 and true", product.Stock, product.IsVisible)
	}

	// OutOfStock state resets a positive stock count back to zero.
	withStock := func(_ *factory.Faker, p *models.Product) { p.Stock = 12 }
	outOfStock := client.Create(factories.Product.State(withStock, factories.OutOfStock))
	if outOfStock.Stock != 0 {
		t.Errorf("out-of-stock product has stock=%d, want 0", outOfStock.Stock)
	}

	// Deleting a category that still has products is refused by foreign key RESTRICT.
	if err := model.Delete(ctx, product.Category); err == nil {
		t.Errorf("deleting category %d with existing products succeeded, want foreign key error", product.Category.ID)
	}

	// Deleting a customer nulls customer_id on its orders (ON DELETE SET NULL).
	order := client.Create(factories.Order)
	if err := model.Delete(ctx, order.Customer); err != nil {
		t.Fatalf("deleting customer with orders failed: %v", err)
	}
	reloaded, err := model.Find[models.Order](ctx, order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.CustomerID != nil {
		t.Errorf("order customer_id after deleting customer = %v, want nil", *reloaded.CustomerID)
	}
}

func isLowerASCII(s string) bool {
	for i := range len(s) {
		c := s[i]
		if c >= 128 || (c >= 'A' && c <= 'Z') {
			return false
		}
	}
	return true
}

func countASCIIDigits(s string) int {
	n := 0
	for i := range len(s) {
		if s[i] >= '0' && s[i] <= '9' {
			n++
		}
	}
	return n
}
