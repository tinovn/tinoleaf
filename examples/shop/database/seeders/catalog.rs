use laravel::db::{Json, seeder};
use laravel::model::create;
use laravel::storage;
use laravel::time::Timestamp;
use serde_json::json;

use crate::models::{Category, Product, Tag};

/// Khoá lưu trữ cố định (đúng dạng `products/` + 40 ký tự chữ/số + `.webp`) cho 2 sản phẩm đầu.
const STRAWBERRY_CAKE_PATH: &str = "products/ShopSeedStrawberryCake000000000000000001.webp";
const CHOCOLATE_CAKE_PATH: &str = "products/ShopSeedChocolateCake0000000000000000002.webp";

const STRAWBERRY_CAKE_BYTES: &[u8] = include_bytes!("images/strawberry-cake.webp");
const CHOCOLATE_CAKE_BYTES: &[u8] = include_bytes!("images/chocolate-cake.webp");

/// Danh mục: (tên, slug).
const CATEGORIES: [(&str, &str); 6] = [
    ("Bánh kem", "banh-kem"),
    ("Bánh ngọt", "banh-ngot"),
    ("Bánh mì", "banh-mi"),
    ("Theo mùa", "theo-mua"),
    ("Đồ uống", "do-uong"),
    ("Quà tặng", "qua-tang"),
];

/// Nhãn gắn cho sản phẩm qua bảng nối `product_tag`.
const TAGS: [&str; 4] = ["Bán chạy", "Mới", "Ít đường", "Đặt trước"];

/// Sản phẩm: (danh mục, tên, SKU, giá nghìn đồng, giá so sánh, tồn kho, đang hiện).
type ProductRow = (usize, &'static str, &'static str, i64, Option<i64>, i32, bool);

#[rustfmt::skip]
const PRODUCTS: [ProductRow; 60] = [
    (0, "Bánh kem dâu 20 cm", "BK-0142", 390, Some(450), 32, true),
    (0, "Bánh kem socola 20 cm", "BK-0023", 285, Some(335), 7, true),
    (0, "Bánh kem trà xanh 18 cm", "BK-0036", 320, None, 14, true),
    (0, "Bánh kem bắp 16 cm", "BK-0049", 360, None, 21, true),
    (0, "Bánh kem chanh dây 20 cm", "BK-0062", 395, None, 28, true),
    (0, "Tiramisu hộp", "BK-0188", 120, None, 0, true),
    (0, "Bánh kem sầu riêng 20 cm", "BK-0088", 470, None, 42, true),
    (0, "Bánh kem cà phê 18 cm", "BK-0101", 275, None, 3, true),
    (0, "Bánh kem việt quất 16 cm", "BK-0114", 315, None, 10, true),
    (0, "Bánh kem phô mai 20 cm", "BK-0127", 350, Some(400), 17, true),
    (1, "Croissant bơ", "BN-0007", 35, None, 6, true),
    (1, "Bánh su kem", "BN-0028", 25, None, 10, true),
    (1, "Bánh bông lan trứng muối", "BN-0041", 20, None, 17, true),
    (1, "Bánh tart trứng", "BN-0054", 60, None, 24, true),
    (1, "Bánh flan", "BN-0067", 55, None, 31, true),
    (1, "Bánh cuộn lá dứa", "BN-0080", 50, None, 38, true),
    (1, "Bánh quy bơ hộp", "BN-0093", 45, None, 45, true),
    (1, "Bánh muffin việt quất", "BN-0106", 40, None, 6, true),
    (1, "Bánh mousse xoài", "BN-0119", 40, None, 13, true),
    (1, "Bánh chuối nướng", "BN-0132", 35, None, 20, true),
    (2, "Bánh mì bơ tỏi", "BM-0031", 45, None, 40, true),
    (2, "Bánh mì hoa cúc", "BM-0033", 30, None, 13, true),
    (2, "Bánh mì nguyên cám", "BM-0046", 25, None, 20, true),
    (2, "Bánh mì sữa", "BM-0059", 25, None, 27, true),
    (2, "Bánh mì xúc xích", "BM-0072", 20, None, 34, true),
    (2, "Bánh mì nho khô", "BM-0085", 15, None, 41, true),
    (2, "Bánh mì gối", "BM-0098", 50, None, 2, true),
    (2, "Bánh mì đen lúa mạch", "BM-0111", 50, None, 9, true),
    (2, "Bánh mì phô mai", "BM-0124", 45, None, 16, true),
    (2, "Bánh mì chà bông", "BM-0137", 40, None, 23, true),
    (3, "Bánh trung thu 2026", "BT-0001", 85, None, 15, false),
    (3, "Bánh trung thu thập cẩm", "BT-0038", 110, Some(160), 16, true),
    (3, "Bánh trung thu đậu xanh", "BT-0051", 65, None, 23, true),
    (3, "Bánh khúc cây Giáng sinh", "BT-0064", 100, None, 30, true),
    (3, "Bánh gừng Giáng sinh", "BT-0077", 55, None, 37, true),
    (3, "Bánh chưng nhỏ", "BT-0090", 95, None, 44, false),
    (3, "Bánh tét lá cẩm", "BT-0103", 50, None, 5, false),
    (3, "Bánh dẻo sen", "BT-0116", 85, None, 12, true),
    (3, "Bánh pía", "BT-0129", 45, None, 19, true),
    (3, "Bánh in", "BT-0142", 80, None, 26, true),
    (4, "Cà phê sữa đá", "DU-0030", 25, None, 12, true),
    (4, "Trà đào cam sả", "DU-0043", 65, None, 19, true),
    (4, "Trà sữa trân châu", "DU-0056", 60, None, 26, true),
    (4, "Nước cam ép", "DU-0069", 55, None, 33, true),
    (4, "Sinh tố bơ", "DU-0082", 50, None, 40, true),
    (4, "Cacao nóng", "DU-0095", 45, None, 1, true),
    (4, "Trà chanh", "DU-0108", 45, None, 8, true),
    (4, "Bạc xỉu", "DU-0121", 40, None, 15, true),
    (4, "Matcha latte", "DU-0134", 35, None, 22, true),
    (4, "Nước ép dưa hấu", "DU-0147", 30, None, 29, true),
    (5, "Hộp quà Tết", "QT-0035", 115, None, 15, true),
    (5, "Giỏ bánh sinh nhật", "QT-0048", 150, Some(200), 22, true),
    (5, "Hộp bánh quy 500 g", "QT-0061", 185, None, 29, true),
    (5, "Hộp quà trung thu 4 bánh", "QT-0074", 225, None, 36, true),
    (5, "Thiệp chúc mừng", "QT-0087", 260, None, 43, true),
    (5, "Nến sinh nhật", "QT-0100", 300, Some(350), 4, true),
    (5, "Hộp quà cưới", "QT-0113", 335, None, 11, true),
    (5, "Bộ trà chiều", "QT-0126", 370, None, 18, true),
    (5, "Hộp socola", "QT-0139", 410, None, 25, true),
    (5, "Bộ dao cắt bánh", "QT-0152", 445, Some(495), 32, true),
];

/// 6 danh mục, 4 nhãn, 60 sản phẩm, lần nào chạy cũng như nhau.
#[seeder]
pub async fn catalog() -> laravel::Result<()> {
    let mut categories = Vec::with_capacity(CATEGORIES.len());
    for (index, (name, slug)) in CATEGORIES.into_iter().enumerate() {
        let position = i32::try_from(index + 1).expect("category position fits in i32");
        categories.push(create!(Category { name, slug, position }).await?);
    }
    let mut tags = Vec::with_capacity(TAGS.len());
    for name in TAGS {
        tags.push(create!(Tag { name }).await?);
    }

    let disk = storage::disk("local")?;
    disk.put(STRAWBERRY_CAKE_PATH, STRAWBERRY_CAKE_BYTES).await?;
    disk.put(CHOCOLATE_CAKE_PATH, CHOCOLATE_CAKE_BYTES).await?;

    // Đặt position 1..=n trong từng danh mục: sản phẩm đang hiện trước, đang ẩn sau.
    let mut visible_counts = [0_i32; CATEGORIES.len()];
    for &(category, _, _, _, _, _, is_visible) in &PRODUCTS {
        if is_visible {
            visible_counts[category] += 1;
        }
    }
    let mut next_visible = [0_i32; CATEGORIES.len()];
    let mut next_hidden = visible_counts;

    for (category, name, sku, price, compare_price, stock, is_visible) in PRODUCTS {
        let position = if is_visible {
            next_visible[category] += 1;
            next_visible[category]
        } else {
            next_hidden[category] += 1;
            next_hidden[category]
        };
        let hidden_reason = (!is_visible).then_some("Hết mùa bán hàng, tạm ẩn khỏi cửa hàng.");
        let option_groups = match sku {
            "BK-0142" => Some(json!([
                {
                    "code": "g_1",
                    "locked": true,
                    "name": "Kích cỡ",
                    "display": "buttons",
                    "values": [
                        { "code": "v_1", "locked": true, "label": "S (16 cm)" },
                        { "code": "v_2", "locked": false, "label": "M (20 cm)" },
                        { "code": "v_3", "locked": false, "label": "L (24 cm)" },
                    ],
                },
                {
                    "code": "g_2",
                    "locked": false,
                    "name": "Màu kem phủ",
                    "display": "swatch",
                    "show_if_group": "g_1",
                    "show_if_value": "v_2",
                    "swatch_note": "Màu thực phẩm tự nhiên — nhóm Kích cỡ đã có đơn hàng dùng nên được khoá.",
                },
                {
                    "code": "g_3",
                    "locked": false,
                    "name": "Màu sắc hộp",
                    "display": "dropdown",
                    "values": [
                        { "code": "v_4", "locked": false, "label": "Đỏ" },
                        { "code": "v_5", "locked": false, "label": "Xanh rêu" },
                        { "code": "v_6", "locked": false, "label": "Kem sữa" },
                    ],
                },
            ])),
            "BK-0023" => Some(json!([
                {
                    "code": "g_1",
                    "locked": true,
                    "name": "Kích cỡ",
                    "display": "buttons",
                    "values": [
                        { "code": "v_1", "locked": true, "label": "S" },
                        { "code": "v_2", "locked": false, "label": "M" },
                        { "code": "v_3", "locked": false, "label": "L" },
                    ],
                },
                {
                    "code": "g_2",
                    "locked": false,
                    "name": "Màu sắc",
                    "display": "swatch",
                    "swatch_note": "Socola đen và socola trắng (giá trị S đã có đơn hàng dùng).",
                },
            ])),
            "QT-0035" => Some(json!([
                {
                    "code": "g_1",
                    "locked": false,
                    "name": "Màu sắc",
                    "display": "buttons",
                    "values": [
                        { "code": "v_1", "locked": false, "label": "Đỏ" },
                        { "code": "v_2", "locked": false, "label": "Xanh rêu" },
                        { "code": "v_3", "locked": false, "label": "Vàng đồng" },
                    ],
                },
            ])),
            _ => None,
        };
        let options: Vec<String> = match category {
            0 => vec!["Ghi chữ".into(), "Nến".into()],
            1 | 2 => vec!["Hộp quà".into()],
            5 => vec!["Hộp quà".into(), "Giao nhanh".into()],
            _ => Vec::new(),
        };
        let allergens: Vec<String> = match category {
            0 if sku == "BK-0142" => vec!["milk".into(), "egg".into(), "gluten".into()],
            0 => vec!["milk".into(), "egg".into()],
            1 | 2 => vec!["milk".into(), "gluten".into()],
            _ => Vec::new(),
        };
        let channels: Vec<String> = match category {
            4 => vec!["pos".into()],
            _ => vec!["web".into(), "pos".into()],
        };
        let image_path = match sku {
            "BK-0142" => Some(STRAWBERRY_CAKE_PATH),
            "BK-0023" => Some(CHOCOLATE_CAKE_PATH),
            _ => None,
        };
        let on_sale = compare_price.is_some();
        let sale_price = on_sale.then_some((price - 20) * 1_000);
        let specs = match (category, sku) {
            (0, "BK-0142") => Some(json!({
                "khoi_luong_g": 850,
                "duong_kinh_cm": 20,
                "bao_quan": "Ngăn mát 2–6°C",
                "han_dung_ngay": 3,
            })),
            (0, _) => Some(json!({
                "khoi_luong_g": 750,
                "bao_quan": "Ngăn mát 2–6°C",
                "han_dung_ngay": 3,
            })),
            (1, _) => Some(json!({
                "bao_quan": "Nhiệt độ phòng",
                "han_dung_ngay": 2,
            })),
            _ => None,
        };
        let product = create!(Product {
            category: &categories[category],
            name,
            sku,
            price: price * 1_000,
            compare_price: compare_price.map(|price| price * 1_000),
            on_sale,
            sale_price,
            stock,
            is_visible,
            hidden_reason,
            image_path,
            description: (sku == "BK-0142").then_some("Cốt bông lan vani, kem tươi và dâu Đà Lạt. Đặt trước 6 giờ."),
            specs,
            option_groups,
            position,
            options: Json(options),
            allergens: Json(allergens),
            channels: Json(channels),
        })
        .await?;
        let mut keys = Vec::new();
        if matches!(sku, "BK-0142" | "BK-0023" | "QT-0139") {
            keys.push(tags[0].id);
        }
        if category == 3 {
            keys.push(tags[1].id);
        }
        if matches!(sku, "BK-0036" | "BK-0114") {
            keys.push(tags[2].id);
        }
        if category == 0 {
            keys.push(tags[3].id);
        }
        if !keys.is_empty() {
            product.tags().attach(keys).await?;
        }
    }
    // Hai bánh trung thu mùa trước đã vào thùng rác, để thử khôi phục và xoá vĩnh viễn.
    for (name, sku, price) in [
        ("Bánh trung thu thập cẩm 2025", "BT-2025-TC", 85),
        ("Bánh dẻo hạt sen 2025", "BT-2025-HS", 75),
    ] {
        create!(Product {
            category: &categories[3],
            name,
            sku,
            price: price * 1_000,
            stock: 0,
            is_visible: false,
            deleted_at: Timestamp::now(),
        })
        .await?;
    }

    Ok(())
}
