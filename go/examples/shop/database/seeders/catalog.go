package seeders

import (
	"context"
	_ "embed"
	stdjson "encoding/json"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/storage"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

const (
	strawberryCakePath = "products/ShopSeedStrawberryCake000000000000000001.webp"
	chocolateCakePath  = "products/ShopSeedChocolateCake0000000000000000002.webp"
)

//go:embed images/strawberry-cake.webp
var strawberryCakeBytes []byte

//go:embed images/chocolate-cake.webp
var chocolateCakeBytes []byte

type categorySeed struct {
	name string
	slug string
}

// Categories: (name, slug).
var categorySeeds = [6]categorySeed{
	{"Bánh kem", "banh-kem"},
	{"Bánh ngọt", "banh-ngot"},
	{"Bánh mì", "banh-mi"},
	{"Theo mùa", "theo-mua"},
	{"Đồ uống", "do-uong"},
	{"Quà tặng", "qua-tang"},
}

type productSeed struct {
	category     int
	name         string
	sku          string
	price        int64 // Thousands of dong.
	comparePrice int64 // Thousands of dong; 0 means NULL.
	stock        int32
	isVisible    bool
}

// tagNames label products through the product_tag join table.
var tagNames = [4]string{"Bán chạy", "Mới", "Ít đường", "Đặt trước"}

// Products: (category index, name, SKU, price in thousands of dong, compare price, stock, visible).
var productSeeds = [60]productSeed{
	{0, "Bánh kem dâu 20 cm", "BK-0142", 390, 450, 32, true},
	{0, "Bánh kem socola 20 cm", "BK-0023", 285, 335, 7, true},
	{0, "Bánh kem trà xanh 18 cm", "BK-0036", 320, 0, 14, true},
	{0, "Bánh kem bắp 16 cm", "BK-0049", 360, 0, 21, true},
	{0, "Bánh kem chanh dây 20 cm", "BK-0062", 395, 0, 28, true},
	{0, "Tiramisu hộp", "BK-0188", 120, 0, 0, true},
	{0, "Bánh kem sầu riêng 20 cm", "BK-0088", 470, 0, 42, true},
	{0, "Bánh kem cà phê 18 cm", "BK-0101", 275, 0, 3, true},
	{0, "Bánh kem việt quất 16 cm", "BK-0114", 315, 0, 10, true},
	{0, "Bánh kem phô mai 20 cm", "BK-0127", 350, 400, 17, true},
	{1, "Croissant bơ", "BN-0007", 35, 0, 6, true},
	{1, "Bánh su kem", "BN-0028", 25, 0, 10, true},
	{1, "Bánh bông lan trứng muối", "BN-0041", 20, 0, 17, true},
	{1, "Bánh tart trứng", "BN-0054", 60, 0, 24, true},
	{1, "Bánh flan", "BN-0067", 55, 0, 31, true},
	{1, "Bánh cuộn lá dứa", "BN-0080", 50, 0, 38, true},
	{1, "Bánh quy bơ hộp", "BN-0093", 45, 0, 45, true},
	{1, "Bánh muffin việt quất", "BN-0106", 40, 0, 6, true},
	{1, "Bánh mousse xoài", "BN-0119", 40, 0, 13, true},
	{1, "Bánh chuối nướng", "BN-0132", 35, 0, 20, true},
	{2, "Bánh mì bơ tỏi", "BM-0031", 45, 0, 40, true},
	{2, "Bánh mì hoa cúc", "BM-0033", 30, 0, 13, true},
	{2, "Bánh mì nguyên cám", "BM-0046", 25, 0, 20, true},
	{2, "Bánh mì sữa", "BM-0059", 25, 0, 27, true},
	{2, "Bánh mì xúc xích", "BM-0072", 20, 0, 34, true},
	{2, "Bánh mì nho khô", "BM-0085", 15, 0, 41, true},
	{2, "Bánh mì gối", "BM-0098", 50, 0, 2, true},
	{2, "Bánh mì đen lúa mạch", "BM-0111", 50, 0, 9, true},
	{2, "Bánh mì phô mai", "BM-0124", 45, 0, 16, true},
	{2, "Bánh mì chà bông", "BM-0137", 40, 0, 23, true},
	{3, "Bánh trung thu 2026", "BT-0001", 85, 0, 15, false},
	{3, "Bánh trung thu thập cẩm", "BT-0038", 110, 160, 16, true},
	{3, "Bánh trung thu đậu xanh", "BT-0051", 65, 0, 23, true},
	{3, "Bánh khúc cây Giáng sinh", "BT-0064", 100, 0, 30, true},
	{3, "Bánh gừng Giáng sinh", "BT-0077", 55, 0, 37, true},
	{3, "Bánh chưng nhỏ", "BT-0090", 95, 0, 44, false},
	{3, "Bánh tét lá cẩm", "BT-0103", 50, 0, 5, false},
	{3, "Bánh dẻo sen", "BT-0116", 85, 0, 12, true},
	{3, "Bánh pía", "BT-0129", 45, 0, 19, true},
	{3, "Bánh in", "BT-0142", 80, 0, 26, true},
	{4, "Cà phê sữa đá", "DU-0030", 25, 0, 12, true},
	{4, "Trà đào cam sả", "DU-0043", 65, 0, 19, true},
	{4, "Trà sữa trân châu", "DU-0056", 60, 0, 26, true},
	{4, "Nước cam ép", "DU-0069", 55, 0, 33, true},
	{4, "Sinh tố bơ", "DU-0082", 50, 0, 40, true},
	{4, "Cacao nóng", "DU-0095", 45, 0, 1, true},
	{4, "Trà chanh", "DU-0108", 45, 0, 8, true},
	{4, "Bạc xỉu", "DU-0121", 40, 0, 15, true},
	{4, "Matcha latte", "DU-0134", 35, 0, 22, true},
	{4, "Nước ép dưa hấu", "DU-0147", 30, 0, 29, true},
	{5, "Hộp quà Tết", "QT-0035", 115, 0, 15, true},
	{5, "Giỏ bánh sinh nhật", "QT-0048", 150, 200, 22, true},
	{5, "Hộp bánh quy 500 g", "QT-0061", 185, 0, 29, true},
	{5, "Hộp quà trung thu 4 bánh", "QT-0074", 225, 0, 36, true},
	{5, "Thiệp chúc mừng", "QT-0087", 260, 0, 43, true},
	{5, "Nến sinh nhật", "QT-0100", 300, 350, 4, true},
	{5, "Hộp quà cưới", "QT-0113", 335, 0, 11, true},
	{5, "Bộ trà chiều", "QT-0126", 370, 0, 18, true},
	{5, "Hộp socola", "QT-0139", 410, 0, 25, true},
	{5, "Bộ dao cắt bánh", "QT-0152", 445, 495, 32, true},
}

// catalog seeds the fixed 6 categories, 60 products and 4 tags deterministically.
func catalog(ctx context.Context) error {
	categories := make([]models.Category, len(categorySeeds))
	for i, row := range categorySeeds {
		categories[i] = models.Category{
			Name:     row.name,
			Slug:     row.slug,
			Position: int32(i + 1),
		}
	}
	if err := model.CreateMany(ctx, categories); err != nil {
		return err
	}

	disk := storage.From(ctx).Disk("local")
	if err := disk.Put(ctx, strawberryCakePath, strawberryCakeBytes); err != nil {
		return err
	}
	if err := disk.Put(ctx, chocolateCakePath, chocolateCakeBytes); err != nil {
		return err
	}

	// Assign positions 1..n per category with visible products first, hidden products after.
	var visibleCounts [len(categorySeeds)]int32
	for _, row := range productSeeds {
		if row.isVisible {
			visibleCounts[row.category]++
		}
	}
	var visiblePos [len(categorySeeds)]int32
	var hiddenPos [len(categorySeeds)]int32
	products := make([]models.Product, len(productSeeds))
	for i, row := range productSeeds {
		var position int32
		if row.isVisible {
			visiblePos[row.category]++
			position = visiblePos[row.category]
		} else {
			hiddenPos[row.category]++
			position = visibleCounts[row.category] + hiddenPos[row.category]
		}
		var comparePrice *int64
		if row.comparePrice > 0 {
			comparePrice = new(row.comparePrice * 1_000)
		}
		var description *string
		if row.sku == "BK-0142" {
			description = new("Cốt bông lan vani, kem tươi và dâu Đà Lạt. Đặt trước 6 giờ.")
		}
		var hiddenReason *string
		if !row.isVisible {
			hiddenReason = new("Hết mùa bán hàng, tạm ẩn khỏi cửa hàng.")
		}
		options := []string{}
		switch row.category {
		case 0:
			options = []string{"Ghi chữ", "Nến"}
		case 1, 2:
			options = []string{"Hộp quà"}
		case 5:
			options = []string{"Hộp quà", "Giao nhanh"}
		}
		allergens := []string{}
		switch {
		case row.category == 0 && row.sku == "BK-0142":
			allergens = []string{"milk", "egg", "gluten"}
		case row.category == 0:
			allergens = []string{"milk", "egg"}
		case row.category == 1 || row.category == 2:
			allergens = []string{"milk", "gluten"}
		}
		channels := []string{"web", "pos"}
		if row.category == 4 {
			channels = []string{"pos"}
		}
		var imagePath *string
		switch row.sku {
		case "BK-0142":
			imagePath = new(strawberryCakePath)
		case "BK-0023":
			imagePath = new(chocolateCakePath)
		}
		onSale := row.comparePrice > 0
		var salePrice *int64
		if onSale {
			salePrice = new((row.price - 20) * 1_000)
		}
		var specs *db.JSON[stdjson.RawMessage]
		switch {
		case row.category == 0 && row.sku == "BK-0142":
			v := db.NewJSON(stdjson.RawMessage(`{"bao_quan":"Ngăn mát 2–6°C","duong_kinh_cm":20,"han_dung_ngay":3,"khoi_luong_g":850}`))
			specs = &v
		case row.category == 0:
			v := db.NewJSON(stdjson.RawMessage(`{"bao_quan":"Ngăn mát 2–6°C","han_dung_ngay":3,"khoi_luong_g":750}`))
			specs = &v
		case row.category == 1:
			v := db.NewJSON(stdjson.RawMessage(`{"bao_quan":"Nhiệt độ phòng","han_dung_ngay":2}`))
			specs = &v
		}
		var optionGroups *db.JSON[stdjson.RawMessage]
		switch row.sku {
		case "BK-0142":
			v := db.NewJSON(stdjson.RawMessage(`[{"code":"g_1","locked":true,"name":"Kích cỡ","display":"buttons","values":[{"code":"v_1","locked":true,"label":"S (16 cm)"},{"code":"v_2","locked":false,"label":"M (20 cm)"},{"code":"v_3","locked":false,"label":"L (24 cm)"}]},{"code":"g_2","locked":false,"name":"Màu kem phủ","display":"swatch","show_if_group":"g_1","show_if_value":"v_2","swatch_note":"Màu thực phẩm tự nhiên — nhóm Kích cỡ đã có đơn hàng dùng nên được khoá."},{"code":"g_3","locked":false,"name":"Màu sắc hộp","display":"dropdown","values":[{"code":"v_4","locked":false,"label":"Đỏ"},{"code":"v_5","locked":false,"label":"Xanh rêu"},{"code":"v_6","locked":false,"label":"Kem sữa"}]}]`))
			optionGroups = &v
		case "BK-0023":
			v := db.NewJSON(stdjson.RawMessage(`[{"code":"g_1","locked":true,"name":"Kích cỡ","display":"buttons","values":[{"code":"v_1","locked":true,"label":"S"},{"code":"v_2","locked":false,"label":"M"},{"code":"v_3","locked":false,"label":"L"}]},{"code":"g_2","locked":false,"name":"Màu sắc","display":"swatch","swatch_note":"Socola đen và socola trắng (giá trị S đã có đơn hàng dùng)."}]`))
			optionGroups = &v
		case "QT-0035":
			v := db.NewJSON(stdjson.RawMessage(`[{"code":"g_1","locked":false,"name":"Màu sắc","display":"buttons","values":[{"code":"v_1","locked":false,"label":"Đỏ"},{"code":"v_2","locked":false,"label":"Xanh rêu"},{"code":"v_3","locked":false,"label":"Vàng đồng"}]}]`))
			optionGroups = &v
		}
		products[i] = models.Product{
			CategoryID:   categories[row.category].ID,
			Name:         row.name,
			SKU:          row.sku,
			Price:        row.price * 1_000,
			ComparePrice: comparePrice,
			OnSale:       onSale,
			SalePrice:    salePrice,
			Stock:        row.stock,
			Position:     position,
			IsVisible:    row.isVisible,
			HiddenReason: hiddenReason,
			ImagePath:    imagePath,
			Description:  description,
			Specs:        specs,
			OptionGroups: optionGroups,
			Options:      db.NewJSON(options),
			Allergens:    db.NewJSON(allergens),
			Channels:     db.NewJSON(channels),
		}
	}

	// Two mooncakes from last season already in the trash, to try restore and force delete.
	trashedAt := time.Now()
	for _, row := range []struct {
		name, sku string
		price     int64
	}{
		{"Bánh trung thu thập cẩm 2025", "BT-2025-TC", 85},
		{"Bánh dẻo hạt sen 2025", "BT-2025-HS", 75},
	} {
		products = append(products, models.Product{
			CategoryID: categories[3].ID,
			Name:       row.name,
			SKU:        row.sku,
			Price:      row.price * 1_000,
			Options:    db.NewJSON([]string{}),
			Allergens:  db.NewJSON([]string{}),
			Channels:   db.NewJSON([]string{"web", "pos"}),
			DeletedAt:  &trashedAt,
		})
	}

	if err := model.InsertMany(ctx, products); err != nil {
		return err
	}
	return tagProducts(ctx)
}

// tagProducts seeds the 4 tags and joins them to fixed products.
func tagProducts(ctx context.Context) error {
	tags := make([]models.Tag, len(tagNames))
	for i, name := range tagNames {
		tags[i] = models.Tag{Name: name}
	}
	if err := model.CreateMany(ctx, tags); err != nil {
		return err
	}
	for _, row := range productSeeds {
		var keys []any
		switch row.sku {
		case "BK-0142", "BK-0023", "QT-0139":
			keys = append(keys, tags[0].ID)
		}
		if row.category == 3 {
			keys = append(keys, tags[1].ID)
		}
		switch row.sku {
		case "BK-0036", "BK-0114":
			keys = append(keys, tags[2].ID)
		}
		if row.category == 0 {
			keys = append(keys, tags[3].ID)
		}
		if len(keys) == 0 {
			continue
		}
		product, err := model.Query[models.Product]().WhereEq("sku", row.sku).First(ctx)
		if err != nil {
			return err
		}
		if err := model.Attach(ctx, &product, "tags", keys...); err != nil {
			return err
		}
	}
	return nil
}
