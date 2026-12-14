use super::{FieldInfo, FieldKind, RelationInfo, parse};

fn field(name: &str, ty: &str) -> FieldInfo {
    FieldInfo {
        name: name.to_owned(),
        ty: ty.to_owned(),
        optional: false,
        has_default: false,
        serde_skip: false,
        key: false,
    }
}

fn names(source: &str) -> Vec<String> {
    parse(source, None)
        .unwrap()
        .fields
        .into_iter()
        .map(|field| field.name)
        .collect()
}

#[test]
fn a_product_has_its_columns_kinds_and_category() {
    let product = parse(include_str!("../fixtures/product.rs"), None).unwrap();
    assert_eq!(product.name, "Product");
    assert_eq!(
        product.fields,
        [
            field("id", "u64"),
            field("category_id", "u64"),
            field("name", "String"),
            field("sku", "String"),
            field("price", "i64"),
            FieldInfo {
                optional: true,
                ..field("compare_price", "i64")
            },
            FieldInfo {
                has_default: true,
                ..field("stock", "i32")
            },
            FieldInfo {
                has_default: true,
                ..field("is_visible", "bool")
            },
            FieldInfo {
                optional: true,
                ..field("description", "String")
            },
            field("created_at", "Timestamp"),
            field("updated_at", "Timestamp"),
        ]
    );
    assert_eq!(
        product.relations,
        [RelationInfo {
            foreign_key: "category_id".to_owned(),
            model: "Category".to_owned(),
            owner_key: None,
        }]
    );
}

#[test]
fn has_many_fields_are_not_columns() {
    assert_eq!(
        names(include_str!("../fixtures/category.rs")),
        ["id", "name", "slug", "created_at", "updated_at"]
    );
    assert_eq!(
        names(include_str!("../fixtures/customer.rs")),
        ["id", "name", "email", "phone", "tier", "created_at", "updated_at"]
    );
}

#[test]
fn an_order_has_an_optional_customer_and_an_enum_status() {
    let order = parse(include_str!("../fixtures/order.rs"), None).unwrap();
    let status = order.fields.iter().find(|field| field.name == "status").unwrap();
    assert_eq!((status.ty.as_str(), status.kind()), ("OrderStatus", FieldKind::Other));
    let customer = order.fields.iter().find(|field| field.name == "customer_id").unwrap();
    assert_eq!((customer.kind(), customer.optional), (FieldKind::Integer, true));
    assert_eq!(
        order.relations,
        [RelationInfo {
            foreign_key: "customer_id".to_owned(),
            model: "Customer".to_owned(),
            owner_key: None,
        }]
    );
}

#[test]
fn serde_skip_and_other_types_are_marked() {
    let user = parse(include_str!("../fixtures/user.rs"), None).unwrap();
    let skipped: Vec<_> = user
        .fields
        .iter()
        .filter(|field| field.serde_skip)
        .map(|field| field.name.as_str())
        .collect();
    assert_eq!(skipped, ["password", "two_factor_secret", "remember_token"]);
    let password = user.fields.iter().find(|field| field.name == "password").unwrap();
    assert_eq!(
        (password.ty.as_str(), password.kind()),
        ("PasswordHash", FieldKind::Other)
    );
}

#[test]
fn a_foreign_key_attribute_and_a_chosen_struct() {
    let source = r#"
        #[model]
        pub struct Note { pub id: u64 }

        #[laravel::model::model]
        pub struct Post {
            pub id: u64,
            pub author_email: String,
            #[belongs_to(foreign_key = "author_email", owner_key = "email")]
            pub author: BelongsTo<User>,
        }
    "#;
    assert!(parse(source, None).is_err(), "two models and no name");
    let post = parse(source, Some("Post")).unwrap();
    assert_eq!(post.relations[0].foreign_key, "author_email");
    assert_eq!(post.relations[0].model, "User");
    assert_eq!(post.relations[0].owner_key.as_deref(), Some("email"));
    assert!(parse("fn main(", None).unwrap_err().starts_with("not valid Rust"));
}

#[test]
fn a_key_field_and_unreadable_serde_attributes() {
    let source = r#"
        #[model]
        pub struct Country {
            #[key]
            pub code: String,
            pub name: String,
            #[serde(rename(serialize = "pw"), skip)]
            pub pass_phrase: String,
            #[serde(with = "secret", skip_deserializing)]
            pub note: String,
            #[serde(something weird)]
            pub hidden: String,
        }
    "#;
    let country = parse(source, None).unwrap();
    assert_eq!(country.key(), Some("code"));
    let skipped: Vec<_> = country
        .fields
        .iter()
        .filter(|field| field.serde_skip)
        .map(|field| field.name.as_str())
        .collect();
    assert_eq!(skipped, ["pass_phrase", "hidden"]);
    assert_eq!(
        parse(include_str!("../fixtures/product.rs"), None).unwrap().key(),
        Some("id")
    );
}
