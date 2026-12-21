<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\Tag;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;

final class CatalogSeeder extends Seeder
{
    use WithoutModelEvents;

    public const string STRAWBERRY_CAKE_PATH = 'products/ShopSeedStrawberryCake000000000000000001.webp';

    public const string CHOCOLATE_CAKE_PATH = 'products/ShopSeedChocolateCake0000000000000000002.webp';

    /**
     * @var list<array{name: string, slug: string}>
     */
    private const array CATEGORY_SEEDS = [
        ['name' => 'Bánh kem', 'slug' => 'banh-kem'],
        ['name' => 'Bánh ngọt', 'slug' => 'banh-ngot'],
        ['name' => 'Bánh mì', 'slug' => 'banh-mi'],
        ['name' => 'Theo mùa', 'slug' => 'theo-mua'],
        ['name' => 'Đồ uống', 'slug' => 'do-uong'],
        ['name' => 'Quà tặng', 'slug' => 'qua-tang'],
    ];

    /**
     * @var list<string>
     */
    private const array TAG_NAMES = ['Bán chạy', 'Mới', 'Ít đường', 'Đặt trước'];

    /**
     * Products: [categoryIndex, name, sku, priceThousands, comparePriceThousands, stock, isVisible].
     *
     * @var list<array{0: int, 1: string, 2: string, 3: int, 4: int, 5: int, 6: bool}>
     */
    private const array PRODUCT_SEEDS = [
        [0, 'Bánh kem dâu 20 cm', 'BK-0142', 390, 450, 32, true],
        [0, 'Bánh kem socola 20 cm', 'BK-0023', 285, 335, 7, true],
        [0, 'Bánh kem trà xanh 18 cm', 'BK-0036', 320, 0, 14, true],
        [0, 'Bánh kem bắp 16 cm', 'BK-0049', 360, 0, 21, true],
        [0, 'Bánh kem chanh dây 20 cm', 'BK-0062', 395, 0, 28, true],
        [0, 'Tiramisu hộp', 'BK-0188', 120, 0, 0, true],
        [0, 'Bánh kem sầu riêng 20 cm', 'BK-0088', 470, 0, 42, true],
        [0, 'Bánh kem cà phê 18 cm', 'BK-0101', 275, 0, 3, true],
        [0, 'Bánh kem việt quất 16 cm', 'BK-0114', 315, 0, 10, true],
        [0, 'Bánh kem phô mai 20 cm', 'BK-0127', 350, 400, 17, true],
        [1, 'Croissant bơ', 'BN-0007', 35, 0, 6, true],
        [1, 'Bánh su kem', 'BN-0028', 25, 0, 10, true],
        [1, 'Bánh bông lan trứng muối', 'BN-0041', 20, 0, 17, true],
        [1, 'Bánh tart trứng', 'BN-0054', 60, 0, 24, true],
        [1, 'Bánh flan', 'BN-0067', 55, 0, 31, true],
        [1, 'Bánh cuộn lá dứa', 'BN-0080', 50, 0, 38, true],
        [1, 'Bánh quy bơ hộp', 'BN-0093', 45, 0, 45, true],
        [1, 'Bánh muffin việt quất', 'BN-0106', 40, 0, 6, true],
        [1, 'Bánh mousse xoài', 'BN-0119', 40, 0, 13, true],
        [1, 'Bánh chuối nướng', 'BN-0132', 35, 0, 20, true],
        [2, 'Bánh mì bơ tỏi', 'BM-0031', 45, 0, 40, true],
        [2, 'Bánh mì hoa cúc', 'BM-0033', 30, 0, 13, true],
        [2, 'Bánh mì nguyên cám', 'BM-0046', 25, 0, 20, true],
        [2, 'Bánh mì sữa', 'BM-0059', 25, 0, 27, true],
        [2, 'Bánh mì xúc xích', 'BM-0072', 20, 0, 34, true],
        [2, 'Bánh mì nho khô', 'BM-0085', 15, 0, 41, true],
        [2, 'Bánh mì gối', 'BM-0098', 50, 0, 2, true],
        [2, 'Bánh mì đen lúa mạch', 'BM-0111', 50, 0, 9, true],
        [2, 'Bánh mì phô mai', 'BM-0124', 45, 0, 16, true],
        [2, 'Bánh mì chà bông', 'BM-0137', 40, 0, 23, true],
        [3, 'Bánh trung thu 2026', 'BT-0001', 85, 0, 15, false],
        [3, 'Bánh trung thu thập cẩm', 'BT-0038', 110, 160, 16, true],
        [3, 'Bánh trung thu đậu xanh', 'BT-0051', 65, 0, 23, true],
        [3, 'Bánh khúc cây Giáng sinh', 'BT-0064', 100, 0, 30, true],
        [3, 'Bánh gừng Giáng sinh', 'BT-0077', 55, 0, 37, true],
        [3, 'Bánh chưng nhỏ', 'BT-0090', 95, 0, 44, false],
        [3, 'Bánh tét lá cẩm', 'BT-0103', 50, 0, 5, false],
        [3, 'Bánh dẻo sen', 'BT-0116', 85, 0, 12, true],
        [3, 'Bánh pía', 'BT-0129', 45, 0, 19, true],
        [3, 'Bánh in', 'BT-0142', 80, 0, 26, true],
        [4, 'Cà phê sữa đá', 'DU-0030', 25, 0, 12, true],
        [4, 'Trà đào cam sả', 'DU-0043', 65, 0, 19, true],
        [4, 'Trà sữa trân châu', 'DU-0056', 60, 0, 26, true],
        [4, 'Nước cam ép', 'DU-0069', 55, 0, 33, true],
        [4, 'Sinh tố bơ', 'DU-0082', 50, 0, 40, true],
        [4, 'Cacao nóng', 'DU-0095', 45, 0, 1, true],
        [4, 'Trà chanh', 'DU-0108', 45, 0, 8, true],
        [4, 'Bạc xỉu', 'DU-0121', 40, 0, 15, true],
        [4, 'Matcha latte', 'DU-0134', 35, 0, 22, true],
        [4, 'Nước ép dưa hấu', 'DU-0147', 30, 0, 29, true],
        [5, 'Hộp quà Tết', 'QT-0035', 115, 0, 15, true],
        [5, 'Giỏ bánh sinh nhật', 'QT-0048', 150, 200, 22, true],
        [5, 'Hộp bánh quy 500 g', 'QT-0061', 185, 0, 29, true],
        [5, 'Hộp quà trung thu 4 bánh', 'QT-0074', 225, 0, 36, true],
        [5, 'Thiệp chúc mừng', 'QT-0087', 260, 0, 43, true],
        [5, 'Nến sinh nhật', 'QT-0100', 300, 350, 4, true],
        [5, 'Hộp quà cưới', 'QT-0113', 335, 0, 11, true],
        [5, 'Bộ trà chiều', 'QT-0126', 370, 0, 18, true],
        [5, 'Hộp socola', 'QT-0139', 410, 0, 25, true],
        [5, 'Bộ dao cắt bánh', 'QT-0152', 445, 495, 32, true],
    ];

    /**
     * Two mooncakes from last season already in the trash, to try restore and force delete.
     *
     * @var list<array{name: string, sku: string, price: int}>
     */
    private const array TRASHED_SEEDS = [
        ['name' => 'Bánh trung thu thập cẩm 2025', 'sku' => 'BT-2025-TC', 'price' => 85],
        ['name' => 'Bánh dẻo hạt sen 2025', 'sku' => 'BT-2025-HS', 'price' => 75],
    ];

    public function run(): void
    {
        $now = Carbon::now('UTC');

        $categoryRows = [];
        foreach (self::CATEGORY_SEEDS as $i => $row) {
            $categoryRows[] = [
                'name' => $row['name'],
                'slug' => $row['slug'],
                'position' => $i + 1,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }
        Category::query()->upsert($categoryRows, ['slug'], ['name', 'position', 'updated_at']);

        $categoryBySlug = Category::query()->pluck('id', 'slug');
        $categoryIds = array_map(
            static fn (array $row): int => (int) $categoryBySlug[$row['slug']],
            self::CATEGORY_SEEDS,
        );

        $disk = Storage::disk('local');
        $disk->put(self::STRAWBERRY_CAKE_PATH, (string) file_get_contents(__DIR__.'/images/strawberry-cake.webp'));
        $disk->put(self::CHOCOLATE_CAKE_PATH, (string) file_get_contents(__DIR__.'/images/chocolate-cake.webp'));

        // Assign positions 1..n per category with visible products first, hidden products after.
        $visibleCounts = array_fill(0, count(self::CATEGORY_SEEDS), 0);
        foreach (self::PRODUCT_SEEDS as $row) {
            if ($row[6]) {
                $visibleCounts[$row[0]]++;
            }
        }
        $visiblePos = array_fill(0, count(self::CATEGORY_SEEDS), 0);
        $hiddenPos = array_fill(0, count(self::CATEGORY_SEEDS), 0);

        $productRows = [];
        foreach (self::PRODUCT_SEEDS as [$categoryIndex, $name, $sku, $price, $comparePrice, $stock, $isVisible]) {
            if ($isVisible) {
                $visiblePos[$categoryIndex]++;
                $position = $visiblePos[$categoryIndex];
            } else {
                $hiddenPos[$categoryIndex]++;
                $position = $visibleCounts[$categoryIndex] + $hiddenPos[$categoryIndex];
            }

            $onSale = $comparePrice > 0;
            $options = match ($categoryIndex) {
                0 => ['Ghi chữ', 'Nến'],
                1, 2 => ['Hộp quà'],
                5 => ['Hộp quà', 'Giao nhanh'],
                default => [],
            };
            $allergens = match (true) {
                $categoryIndex === 0 && $sku === 'BK-0142' => ['milk', 'egg', 'gluten'],
                $categoryIndex === 0 => ['milk', 'egg'],
                $categoryIndex === 1 || $categoryIndex === 2 => ['milk', 'gluten'],
                default => [],
            };
            $channels = $categoryIndex === 4 ? ['pos'] : ['web', 'pos'];
            $imagePath = match ($sku) {
                'BK-0142' => self::STRAWBERRY_CAKE_PATH,
                'BK-0023' => self::CHOCOLATE_CAKE_PATH,
                default => null,
            };
            $specs = match (true) {
                $categoryIndex === 0 && $sku === 'BK-0142' => '{"bao_quan":"Ngăn mát 2–6°C","duong_kinh_cm":20,"han_dung_ngay":3,"khoi_luong_g":850}',
                $categoryIndex === 0 => '{"bao_quan":"Ngăn mát 2–6°C","han_dung_ngay":3,"khoi_luong_g":750}',
                $categoryIndex === 1 => '{"bao_quan":"Nhiệt độ phòng","han_dung_ngay":2}',
                default => null,
            };
            $optionGroups = match ($sku) {
                'BK-0142' => '[{"code":"g_1","locked":true,"name":"Kích cỡ","display":"buttons","values":[{"code":"v_1","locked":true,"label":"S (16 cm)"},{"code":"v_2","locked":false,"label":"M (20 cm)"},{"code":"v_3","locked":false,"label":"L (24 cm)"}]},{"code":"g_2","locked":false,"name":"Màu kem phủ","display":"swatch","show_if_group":"g_1","show_if_value":"v_2","swatch_note":"Màu thực phẩm tự nhiên — nhóm Kích cỡ đã có đơn hàng dùng nên được khoá."},{"code":"g_3","locked":false,"name":"Màu sắc hộp","display":"dropdown","values":[{"code":"v_4","locked":false,"label":"Đỏ"},{"code":"v_5","locked":false,"label":"Xanh rêu"},{"code":"v_6","locked":false,"label":"Kem sữa"}]}]',
                'BK-0023' => '[{"code":"g_1","locked":true,"name":"Kích cỡ","display":"buttons","values":[{"code":"v_1","locked":true,"label":"S"},{"code":"v_2","locked":false,"label":"M"},{"code":"v_3","locked":false,"label":"L"}]},{"code":"g_2","locked":false,"name":"Màu sắc","display":"swatch","swatch_note":"Socola đen và socola trắng (giá trị S đã có đơn hàng dùng)."}]',
                'QT-0035' => '[{"code":"g_1","locked":false,"name":"Màu sắc","display":"buttons","values":[{"code":"v_1","locked":false,"label":"Đỏ"},{"code":"v_2","locked":false,"label":"Xanh rêu"},{"code":"v_3","locked":false,"label":"Vàng đồng"}]}]',
                default => null,
            };

            $productRows[] = [
                'category_id' => $categoryIds[$categoryIndex],
                'name' => $name,
                'sku' => $sku,
                'price' => $price * 1_000,
                'compare_price' => $onSale ? $comparePrice * 1_000 : null,
                'on_sale' => $onSale,
                'sale_price' => $onSale ? ($price - 20) * 1_000 : null,
                'stock' => $stock,
                'position' => $position,
                'is_visible' => $isVisible,
                'hidden_reason' => $isVisible ? null : 'Hết mùa bán hàng, tạm ẩn khỏi cửa hàng.',
                'image_path' => $imagePath,
                'description' => $sku === 'BK-0142' ? 'Cốt bông lan vani, kem tươi và dâu Đà Lạt. Đặt trước 6 giờ.' : null,
                'specs' => $specs,
                'option_groups' => $optionGroups,
                'options' => json_encode($options, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
                'allergens' => json_encode($allergens, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
                'channels' => json_encode($channels, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
                'deleted_at' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        foreach (self::TRASHED_SEEDS as $row) {
            $productRows[] = [
                'category_id' => $categoryIds[3],
                'name' => $row['name'],
                'sku' => $row['sku'],
                'price' => $row['price'] * 1_000,
                'compare_price' => null,
                'on_sale' => false,
                'sale_price' => null,
                'stock' => 0,
                'position' => 0,
                'is_visible' => false,
                'hidden_reason' => null,
                'image_path' => null,
                'description' => null,
                'specs' => null,
                'option_groups' => null,
                'options' => '[]',
                'allergens' => '[]',
                'channels' => '["web","pos"]',
                'deleted_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        Product::query()->upsert($productRows, ['sku'], [
            'category_id',
            'name',
            'price',
            'compare_price',
            'on_sale',
            'sale_price',
            'stock',
            'position',
            'is_visible',
            'hidden_reason',
            'image_path',
            'description',
            'specs',
            'option_groups',
            'options',
            'allergens',
            'channels',
            'deleted_at',
            'updated_at',
        ]);

        $this->tagProducts($now);
    }

    private function tagProducts(Carbon $now): void
    {
        $tagRows = array_map(
            static fn (string $name): array => [
                'name' => $name,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            self::TAG_NAMES,
        );
        Tag::query()->upsert($tagRows, ['name'], ['updated_at']);

        $tagByName = Tag::query()->pluck('id', 'name');
        $tagIds = array_map(
            static fn (string $name): int => (int) $tagByName[$name],
            self::TAG_NAMES,
        );

        $productsBySku = Product::query()->get()->keyBy('sku');

        foreach (self::PRODUCT_SEEDS as [$categoryIndex, , $sku]) {
            $keys = [];
            if (in_array($sku, ['BK-0142', 'BK-0023', 'QT-0139'], true)) {
                $keys[] = $tagIds[0];
            }
            if ($categoryIndex === 3) {
                $keys[] = $tagIds[1];
            }
            if (in_array($sku, ['BK-0036', 'BK-0114'], true)) {
                $keys[] = $tagIds[2];
            }
            if ($categoryIndex === 0) {
                $keys[] = $tagIds[3];
            }

            if ($keys === []) {
                continue;
            }

            /** @var Product $product */
            $product = $productsBySku[$sku];
            $product->tags()->syncWithoutDetaching($keys);
        }
    }
}
