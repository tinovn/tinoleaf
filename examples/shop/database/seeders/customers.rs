use laravel::db::seeder;
use laravel::model::create;
use laravel::time::{Dates, ToSpan};

use crate::models::Customer;

const CUSTOMER_COUNT: usize = 150;

const FAMILIES: [&str; 10] = [
    "Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Phan", "Vũ", "Đặng", "Bùi", "Đỗ",
];

const GIVENS: [&str; 15] = [
    "Lan",
    "Anh Tú",
    "Khanh",
    "Bảo",
    "Thảo",
    "Vinh",
    "Minh Anh",
    "Quốc Bảo",
    "Thu Hương",
    "Gia Huy",
    "Ngọc Hân",
    "Đức Anh",
    "Mai Chi",
    "Thanh Tâm",
    "Hải Yến",
];

const DESIGN_CUSTOMERS: [(&str, &str); 4] = [
    ("Lan Nguyễn", "lan@example.vn"),
    ("Hoàng Tú", "tu.hoang@example.vn"),
    ("Mai Khanh", "khanh@example.vn"),
    ("Phương Thảo", "thao.p@example.vn"),
];

fn ascii(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    for ch in name.chars() {
        let mapped =
            match ch {
                'á' | 'à' | 'ả' | 'ã' | 'ạ' | 'ă' | 'ắ' | 'ằ' | 'ẳ' | 'ẵ' | 'ặ' | 'â' | 'ấ' | 'ầ' | 'ẩ' | 'ẫ' | 'ậ'
                | 'Á' | 'À' | 'Ả' | 'Ã' | 'Ạ' | 'Ă' | 'Ắ' | 'Ằ' | 'Ẳ' | 'Ẵ' | 'Ặ' | 'Â' | 'Ấ' | 'Ầ' | 'Ẩ' | 'Ẫ'
                | 'Ậ' => 'a',
                'é' | 'è' | 'ẻ' | 'ẽ' | 'ẹ' | 'ê' | 'ế' | 'ề' | 'ể' | 'ễ' | 'ệ' | 'É' | 'È' | 'Ẻ' | 'Ẽ' | 'Ẹ' | 'Ê'
                | 'Ế' | 'Ề' | 'Ể' | 'Ễ' | 'Ệ' => 'e',
                'í' | 'ì' | 'ỉ' | 'ĩ' | 'ị' | 'Í' | 'Ì' | 'Ỉ' | 'Ĩ' | 'Ị' => 'i',
                'ó' | 'ò' | 'ỏ' | 'õ' | 'ọ' | 'ô' | 'ố' | 'ồ' | 'ổ' | 'ỗ' | 'ộ' | 'ơ' | 'ớ' | 'ờ' | 'ở' | 'ỡ' | 'ợ'
                | 'Ó' | 'Ò' | 'Ỏ' | 'Õ' | 'Ọ' | 'Ô' | 'Ố' | 'Ồ' | 'Ổ' | 'Ỗ' | 'Ộ' | 'Ơ' | 'Ớ' | 'Ờ' | 'Ở' | 'Ỡ'
                | 'Ợ' => 'o',
                'ú' | 'ù' | 'ủ' | 'ũ' | 'ụ' | 'ư' | 'ứ' | 'ừ' | 'ử' | 'ữ' | 'ự' | 'Ú' | 'Ù' | 'Ủ' | 'Ũ' | 'Ụ' | 'Ư'
                | 'Ứ' | 'Ừ' | 'Ử' | 'Ữ' | 'Ự' => 'u',
                'ý' | 'ỳ' | 'ỷ' | 'ỹ' | 'ỵ' | 'Ý' | 'Ỳ' | 'Ỷ' | 'Ỹ' | 'Ỵ' => 'y',
                'đ' | 'Đ' => 'd',
                ch if ch.is_ascii_alphanumeric() => ch.to_ascii_lowercase(),
                _ => continue,
            };
        out.push(mapped);
    }
    out
}

/// 150 khách hàng cố định, tên tiếng Việt, email `@example.vn`, số điện thoại che giữa.
#[seeder]
pub async fn customers() -> laravel::Result<()> {
    let now = laravel::now();

    for i in 0..CUSTOMER_COUNT {
        let (name, email) = if let Some(&(name, email)) = DESIGN_CUSTOMERS.get(i) {
            (name.to_owned(), email.to_owned())
        } else {
            let family = FAMILIES[i % FAMILIES.len()];
            let given = GIVENS[i / FAMILIES.len()];
            let name = format!("{family} {given}");
            let local = name.split_whitespace().map(ascii).collect::<Vec<_>>().join(".");
            let email = format!("{local}.{i}@example.vn");
            (name, email)
        };

        let phone = format!("09{:02} *** {:03}", (i * 7) % 100, (i * 37) % 1000);
        let tier = match i % 10 {
            0 | 1 => "vip",
            2 => "new",
            _ => "regular",
        };
        let created_at = now.minus(((i * 20) as i64).hours()).timestamp();

        create!(Customer {
            name,
            email,
            phone,
            tier,
            created_at,
            updated_at: created_at,
        })
        .await?;
    }

    Ok(())
}
