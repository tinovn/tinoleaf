//! `make:tinoleaf-resource Product [--generate] [--panel=admin]`: a resource, a policy that refuses
//! everything until the developer says who may do what, and the create and update inputs of a model.

use std::collections::{BTreeMap, BTreeSet};

use laravel::console::{Console, command};

use super::model_parser::{FieldInfo, FieldKind, ModelInfo, parse};
use super::sensitive_fields::{Reason, reason};
use super::{Lang, fill, plural, snake, write_new};

const RESOURCE: &str = include_str!("templates/resource.rs.tpl");
const POLICY: &str = include_str!("templates/policy.rs.tpl");

/// Text columns that get a search box, and that become the title of a relationship.
const TITLES: [&str; 7] = ["name", "title", "label", "code", "sku", "email", "slug"];
/// Text columns that are usually unique.
const UNIQUE: [&str; 4] = ["sku", "email", "code", "slug"];
/// Integer columns that hold money, with `_price`, `_amount`, `_total` and `_vnd` names.
const MONEY: [&str; 3] = ["price", "amount", "total"];
/// Text columns that hold long text: a `Textarea`, and no table column.
const LONG_TEXT: [&str; 9] = [
    "description",
    "content",
    "body",
    "note",
    "notes",
    "summary",
    "bio",
    "address",
    "details",
];
/// Names the generated file already uses: a model named so would clash with them.
const RESERVED: [&str; 41] = [
    "Self",
    "Admin",
    "Builder",
    "Sometimes",
    "Timestamp",
    "Date",
    "Resource",
    "Panel",
    "Table",
    "Form",
    "Section",
    "Icon",
    "Color",
    "Locale",
    "Breakpoint",
    "SortDirection",
    "WidgetSpan",
    "BadgeColumn",
    "BulkDeleteAction",
    "DateColumn",
    "DatePicker",
    "DateTimePicker",
    "DeleteAction",
    "EditAction",
    "MoneyColumn",
    "MoneyInput",
    "NumberColumn",
    "NumberInput",
    "Select",
    "SelectFilter",
    "Stat",
    "StatValue",
    "StatsWidget",
    "TableWidget",
    "TernaryFilter",
    "TextColumn",
    "TextInput",
    "Textarea",
    "Toggle",
    "ToggleColumn",
    "WidgetContext",
];

/// What the generator knows of a related model, read from its file.
#[derive(Clone, Debug, Default)]
pub(crate) struct Related {
    /// The text column that names a record: see [`title_column`].
    pub(crate) title: Option<String>,
    /// Its primary key.
    pub(crate) key: Option<String>,
}

/// Create a Tinoleaf resource and a policy for a model.
#[command("make:tinoleaf-resource")]
pub async fn make_resource(
    /// The model, as in `src/models/product.rs`: `Product`.
    model: String,
    /// Fill the table, the form and the inputs from the model's fields.
    #[arg(long)]
    generate: bool,
    /// Panel slug whose folder under `src/` receives the resource (default `admin`).
    #[arg(long, default_value = "admin")]
    panel: String,
    /// Language of the messages and of the comments in the generated code.
    #[arg(long, value_enum, default_value_t = Lang::Vi)]
    lang: Lang,
    console: &mut Console,
) -> laravel::Result<u8> {
    if !crate::panel_check::valid_slug(&panel) {
        console.error(lang.pick(
            "--panel phải là slug gồm chữ thường, số và dấu gạch ngang (ví dụ: admin, warehouse).",
            "--panel must be a slug of lowercase letters, digits and `-` (for example: admin, warehouse).",
        ));
        return Ok(1);
    }
    let valid = model.chars().next().is_some_and(|c| c.is_ascii_uppercase())
        && model.chars().all(|c| c.is_ascii_alphanumeric());
    if !valid {
        console.error(lang.pick(
            "Tên model viết như tên struct: Product, OrderItem.",
            "Write the model as its struct name: Product, OrderItem.",
        ));
        return Ok(1);
    }
    if RESERVED.contains(&model.as_str()) {
        console.error(match lang {
            Lang::Vi => format!(
                "{model} trùng một tên mà tệp sinh ra đã dùng (Tinoleaf hoặc framework): viết resource này bằng tay."
            ),
            Lang::En => format!(
                "{model} clashes with a name the generated file already uses (Tinoleaf or the framework): write \
                 this resource by hand."
            ),
        });
        return Ok(1);
    }
    let base = laravel::config().app.base_path.clone();
    let file = snake(&model);
    let read = |name: &str| std::fs::read_to_string(base.join(format!("src/models/{}.rs", snake(name))));

    let info = if generate {
        let Ok(source) = read(&model) else {
            console.error(match lang {
                Lang::Vi => format!("Không đọc được src/models/{file}.rs; chạy lại không có --generate."),
                Lang::En => format!("Cannot read src/models/{file}.rs; run again without --generate."),
            });
            return Ok(1);
        };
        match parse(&source, Some(&model)) {
            Ok(info) => Some(info),
            Err(error) => {
                console.error(format!("src/models/{file}.rs: {error}"));
                return Ok(1);
            }
        }
    } else {
        None
    };
    let mut related = BTreeMap::new();
    for relation in info.iter().flat_map(|info| &info.relations) {
        let model = read(&relation.model)
            .ok()
            .and_then(|source| parse(&source, Some(&relation.model)).ok());
        if let Some(model) = model {
            related.insert(
                relation.model.clone(),
                Related {
                    title: title_column(&model),
                    key: model.key().map(str::to_owned),
                },
            );
        }
    }

    let panel_dir = panel.replace('-', "_");
    let generated = generate_resource(&model, info.as_ref(), &related, lang);
    write_new(
        console,
        lang,
        &base,
        &format!("src/{panel_dir}/resources/{file}.rs"),
        &generated.resource,
    )?;
    write_new(
        console,
        lang,
        &base,
        &format!("src/policies/{file}.rs"),
        &generated.policy,
    )?;

    if !generated.left_out.is_empty() {
        console.warn(lang.pick(
            "Trường không đưa vào bảng, form và input (thêm tay nếu chắc chắn):",
            "Fields left out of the table, the form and the inputs (add them by hand if you are sure):",
        ));
        for (field, why) in &generated.left_out {
            console.line(format!("  {field}: {why}"));
        }
    }
    for check in &generated.checks {
        console.warn(check);
    }
    console.info(match lang {
        Lang::Vi => format!("Thêm vào src/{panel_dir}/resources/mod.rs:"),
        Lang::En => format!("Add to src/{panel_dir}/resources/mod.rs:"),
    });
    console.line(format!("mod {file};\npub use {file}::{model}Resource;"));
    console.info(lang.pick("Thêm vào src/policies/mod.rs:", "Add to src/policies/mod.rs:"));
    console.line(format!("mod {file};\npub use {file}::{model}Policy;"));
    console.info(match lang {
        Lang::Vi => format!("Đăng ký trong panel (src/{panel_dir}/mod.rs):"),
        Lang::En => format!("Register it in the panel (src/{panel_dir}/mod.rs):"),
    });
    console.line(format!(".resource::<resources::{model}Resource>()"));
    console.warn(match lang {
        Lang::Vi => format!(
            "{model}Policy đang từ chối mọi việc: resource không hiện và mọi endpoint trả 403 cho tới khi bạn sửa \
             src/policies/{file}.rs (ví dụ: user.is_admin)."
        ),
        Lang::En => format!(
            "{model}Policy refuses everything: the resource stays hidden and every endpoint answers 403 until you \
             edit src/policies/{file}.rs (for example: user.is_admin)."
        ),
    });
    Ok(0)
}

/// The generated files and what the developer should look at.
#[derive(Debug)]
pub(crate) struct Generated {
    pub(crate) resource: String,
    pub(crate) policy: String,
    /// Fields left out, with why.
    pub(crate) left_out: Vec<(String, String)>,
    /// Guesses to check, such as a relationship without a title column.
    pub(crate) checks: Vec<String>,
}

/// The column that names a record of `model` in a select or a table: the first of `name`, `title`,
/// `label`, `code`, `sku`, `email`, `slug` it has, else its first text column.
pub(crate) fn title_column(model: &ModelInfo) -> Option<String> {
    let texts: Vec<&FieldInfo> = model
        .fields
        .iter()
        .filter(|field| {
            field.kind() == FieldKind::Text && reason(&field.name, field.serde_skip, field.key, false).is_none()
        })
        .collect();
    TITLES
        .iter()
        .find_map(|title| texts.iter().find(|field| field.name == *title))
        .or_else(|| texts.first())
        .map(|field| field.name.clone())
}

/// One field's line in the table, the form and the two inputs.
struct Piece {
    column: String,
    field: String,
    create: String,
    update: String,
}

pub(crate) fn generate_resource(
    model: &str,
    info: Option<&ModelInfo>,
    related: &BTreeMap<String, Related>,
    lang: Lang,
) -> Generated {
    let file = snake(model);
    let mut models = BTreeSet::from([model.to_owned(), "User".to_owned()]);
    let mut time_types = BTreeSet::new();
    let mut left_out = Vec::new();
    let mut checks = Vec::new();
    let mut pieces = Vec::new();
    // Left out but needed by `create!`: neither optional nor filled by the database.
    let mut missing = Vec::new();

    for field in info.iter().flat_map(|info| &info.fields) {
        let why = reason(&field.name, field.serde_skip, field.key, model == "User");
        let other = field.kind() == FieldKind::Other;
        if why.is_some() || other {
            if !field.optional && !field.has_default && why != Some(Reason::SetByApp) {
                missing.push(field.name.clone());
            }
            let why = match (why, lang) {
                (Some(why), _) => why.text(lang).to_owned(),
                (None, Lang::Vi) => format!("kiểu {} chưa có ô nhập", field.ty),
                (None, Lang::En) => format!("type {} has no input yet", field.ty),
            };
            left_out.push((field.name.clone(), why));
            continue;
        }
        let relation = info.and_then(|info| {
            info.relations
                .iter()
                .find(|relation| relation.foreign_key == field.name)
        });
        let known = relation.and_then(|relation| related.get(&relation.model));
        // A relationship through another column than the related key is not drawn as a select.
        let title = relation
            .filter(|relation| relation.owner_key.is_none())
            .zip(known.and_then(|known| known.title.as_ref()));
        let exists = known
            .and_then(|known| known.key.as_ref())
            .filter(|_| relation.is_some_and(|relation| relation.owner_key.is_none()));
        if let Some(relation) = relation {
            checks.push(match (lang, title.is_some()) {
                (Lang::Vi, true) => format!(
                    "Quan hệ {} cần resource của {} trong panel; thiếu thì panel không khởi động.",
                    field.name, relation.model
                ),
                (Lang::En, true) => format!(
                    "The relationship {} needs a resource of {} in the panel, or the panel does not boot.",
                    field.name, relation.model
                ),
                (Lang::Vi, false) => format!(
                    "Kiểm lại {}: không đọc được cột tiêu đề hoặc khoá của {}, nên để ô nhập thường và không kiểm bản \
                     ghi có tồn tại.",
                    field.name, relation.model
                ),
                (Lang::En, false) => format!(
                    "Check {}: the title column or the key of {} is unknown, so it is a plain input and the inputs do \
                     not check that the record exists.",
                    field.name, relation.model
                ),
            });
        }
        if let Some((relation, _)) = title {
            models.insert(relation.model.clone());
        }
        if field.kind() == FieldKind::DateTime {
            time_types.insert("Timestamp");
        }
        if field.kind() == FieldKind::Date {
            time_types.insert("Date");
        }
        if field.kind() == FieldKind::Text && UNIQUE.contains(&field.name.as_str()) {
            checks.push(match lang {
                Lang::Vi => format!(
                    "Kiểm lại {}: input kiểm unique; bỏ nếu cột không có khoá unique.",
                    field.name
                ),
                Lang::En => format!(
                    "Check {}: the inputs check unique; drop it if the column is not unique.",
                    field.name
                ),
            });
        }
        pieces.push(piece(
            model,
            field,
            title.map(|(relation, title)| (relation.model.as_str(), title.as_str(), exists.map(String::as_str))),
        ));
    }
    if !missing.is_empty() {
        let list = missing.join(", ");
        checks.push(match lang {
            Lang::Vi => format!(
                "Kiểm lại create: {list} bắt buộc nhưng không có trong input, create sẽ báo thiếu cột. Đặt giá trị \
                 trong create."
            ),
            Lang::En => format!(
                "Check create: {list} is required but not in the input, so create fails on a missing column. Set it \
                 in create."
            ),
        });
    }

    let header = match lang {
        Lang::Vi => format!("Resource Tinoleaf cho `{model}`, sinh bởi `make:tinoleaf-resource`."),
        Lang::En => format!("Tinoleaf resource for `{model}`, from `make:tinoleaf-resource`."),
    };
    let left_out_doc = if left_out.is_empty() {
        String::new()
    } else {
        let list = left_out
            .iter()
            .map(|(name, why)| format!("//! - `{name}`: {why}\n"))
            .collect::<String>();
        let title = lang.pick(
            "Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):",
            "Left out of the table, the form and the inputs (add them by hand if you are sure):",
        );
        format!("//!\n//! {title}\n{list}")
    };

    let generated = info.is_some();
    // `deleted_at: Option<Timestamp>`: Delete moves a record to the trash, restore and force delete come with it.
    let soft = info.is_some_and(|info| {
        info.fields
            .iter()
            .any(|field| field.name == "deleted_at" && field.optional && field.ty == "Timestamp")
    });
    if soft {
        time_types.insert("Timestamp");
    }
    let mut uses = String::from("use laravel::db::Builder;\n");
    if generated {
        uses.push_str(if soft {
            "use laravel::model::{Column, create, update};\n"
        } else {
            "use laravel::model::{create, update};\n"
        });
        if time_types.contains("Date") {
            uses.push_str("use laravel::time::civil::Date;\n");
        }
        if time_types.contains("Timestamp") {
            uses.push_str("use laravel::time::Timestamp;\n");
        }
        uses.push_str("use laravel::validation::Sometimes;\n");
    }

    let writes = if generated {
        let todo = if missing.is_empty() {
            String::new()
        } else {
            let list = missing.join(", ");
            match lang {
                Lang::Vi => format!(
                    "        // TODO(tinoleaf): {list} bắt buộc nhưng không có trong input; đặt giá trị ở đây, ví dụ \
                     create!({model} {{ {}: .., ..input }}).\n",
                    missing[0]
                ),
                Lang::En => format!(
                    "        // TODO(tinoleaf): {list} is required but not in the input; set it here, for example \
                     create!({model} {{ {}: .., ..input }}).\n",
                    missing[0]
                ),
            }
        };
        format!(
            "\n    async fn create(input: {model}CreateInput) -> laravel::Result<{model}> {{\n{todo}        \
             create!({model} {{ ..input }}).await\n    }}\n\n    \
             async fn update(mut record: {model}, input: {model}UpdateInput) -> laravel::Result<{model}> {{\n        \
             update!(record {{ ..input }}).await?;\n        Ok(record)\n    }}\n"
        )
    } else {
        let todo = lang.pick(
            "TODO(tinoleaf): chạy lại với --generate, hoặc thêm trường vào input rồi ghi bằng create!/update!.",
            "TODO(tinoleaf): run again with --generate, or add fields to the inputs and write with create!/update!.",
        );
        format!(
            "\n    async fn create(_input: {model}CreateInput) -> laravel::Result<{model}> {{\n        // {todo}\n        \
             Err(laravel::abort(501))\n    }}\n\n    \
             async fn update(_record: {model}, _input: {model}UpdateInput) -> laravel::Result<{model}> {{\n        \
             // {todo}\n        Err(laravel::abort(501))\n    }}\n"
        )
    };

    let columns: String = pieces
        .iter()
        .filter(|piece| !piece.column.is_empty())
        .map(|piece| format!("\n            {}", piece.column))
        .collect();
    let fields: String = pieces
        .iter()
        .map(|piece| format!("\n            {}", piece.field))
        .collect();
    let create_fields: String = pieces.iter().map(|piece| piece.create.clone()).collect();
    let update_fields: String = pieces.iter().map(|piece| piece.update.clone()).collect();
    let input_attr = if generated {
        format!("#[laravel::input(fills = {model})]")
    } else {
        "#[laravel::input]".to_owned()
    };
    let words = file.replace('_', " ");
    let plural_words = plural(&file).replace('_', " ");
    let plural_label = capitalize(&plural_words);
    let slug = plural(&file).replace('_', "-");
    let models_list = import_list(models);

    let resource = fill(
        RESOURCE,
        &[
            ("header", &header),
            ("left_out", &left_out_doc),
            ("uses", &format!("\n{uses}")),
            ("models", &models_list),
            ("Model", model),
            ("slug", &slug),
            (
                "label_note",
                lang.pick(
                    "Nhãn người dùng thấy: đổi sang tiếng Việt, ví dụ \"sản phẩm\" và \"Sản phẩm\".",
                    "Labels users see: rename them for your users.",
                ),
            ),
            ("label", &words),
            ("plural_label", &plural_label),
            ("columns", &columns),
            ("fields", &fields),
            (
                "query_note",
                lang.pick(
                    "Mọi bản ghi, cho ai qua được policy. Lọc theo người dùng nếu cần, ví dụ:",
                    "Every record, for whoever passes the policy. Filter by user when needed, for example:",
                ),
            ),
            (
                "trash_actions",
                if soft {
                    "\n            .action(RestoreAction)\n            .action(ForceDeleteAction)"
                } else {
                    ""
                },
            ),
            (
                "trash_bulk_actions",
                if soft {
                    "\n            .bulk_action(BulkRestoreAction)\n            .bulk_action(BulkForceDeleteAction)"
                } else {
                    ""
                },
            ),
            (
                "soft_deletes",
                &if soft {
                    format!(
                        "\n    fn soft_delete_column() -> Option<Column<{model}, Option<Timestamp>>> {{\n        \
                         Some({model}::deleted_at)\n    }}\n\n    \
                         fn can_restore(user: &User, record: &{model}) -> bool {{\n        \
                         {model}Policy::restore(user, record)\n    }}\n\n    \
                         fn can_force_delete(user: &User, record: &{model}) -> bool {{\n        \
                         {model}Policy::force_delete(user, record)\n    }}\n"
                    )
                } else {
                    String::new()
                },
            ),
            ("writes", &writes),
            (
                "create_doc",
                lang.pick(
                    "Trường khi tạo: chỉ những trường này được ghi.",
                    "Fields of a new record: only these are written.",
                ),
            ),
            ("create_attr", &input_attr),
            ("create_fields", &create_fields),
            (
                "update_doc",
                lang.pick(
                    "Trường khi sửa: trường không gửi lên thì giữ nguyên.",
                    "Fields of an edit: a field left out keeps its value.",
                ),
            ),
            ("update_attr", &input_attr),
            ("update_fields", &update_fields),
        ],
    );
    let policy_models = import_list(BTreeSet::from([model.to_owned(), "User".to_owned()]));
    let policy = fill(
        POLICY,
        &[
            (
                "header",
                &match lang {
                    Lang::Vi => format!(
                        "Ai được làm gì với `{model}`. Mặc định từ chối hết: sửa từng hàm trước khi dùng resource."
                    ),
                    Lang::En => format!(
                        "Who may do what with `{model}`. Everything is refused: edit each function before using the \
                         resource."
                    ),
                },
            ),
            ("models", &policy_models),
            ("Model", model),
            (
                "trash_abilities",
                &if soft {
                    [
                        (
                            "restore",
                            lang.pick(
                                "TODO(tinoleaf): cho phép ai khôi phục từ thùng rác?",
                                "TODO(tinoleaf): who may restore from the trash?",
                            ),
                        ),
                        (
                            "force_delete",
                            lang.pick(
                                "TODO(tinoleaf): cho phép ai? Xoá vĩnh viễn không lấy lại được.",
                                "TODO(tinoleaf): who may? A force delete cannot be undone.",
                            ),
                        ),
                    ]
                    .map(|(ability, todo)| {
                        format!(
                            "\n    pub fn {ability}(_user: &User, _record: &{model}) -> bool {{\n        \
                             // {todo}\n        false\n    }}\n"
                        )
                    })
                    .concat()
                } else {
                    String::new()
                },
            ),
            (
                "todo",
                lang.pick(
                    "TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin",
                    "TODO(tinoleaf): who may? For example: user.is_admin",
                ),
            ),
        ],
    );
    Generated {
        resource,
        policy,
        left_out,
        checks,
    }
}

/// `relation`: the related model, its title column and its key, for a foreign key.
fn piece(model: &str, field: &FieldInfo, relation: Option<(&str, &str, Option<&str>)>) -> Piece {
    let name = &field.name;
    let column = format!("{model}::{name}");
    let required = !field.optional && !field.has_default && field.kind() != FieldKind::Bool;
    let money = field.kind() == FieldKind::Integer
        && (MONEY.contains(&name.as_str())
            || ["_price", "_amount", "_total", "_vnd"]
                .iter()
                .any(|end| name.ends_with(end)));
    let searchable = field.kind() == FieldKind::Text && TITLES.contains(&name.as_str());
    let long = field.kind() == FieldKind::Text && LONG_TEXT.contains(&name.as_str());

    let (table, form, mut rules) = match (field.kind(), relation) {
        (FieldKind::Integer | FieldKind::Text, Some((related, title, key))) => (
            format!("TextColumn::make({column}).relationship({related}::{title})"),
            format!("Select::make({column}).relationship({related}::{title})"),
            key.map(|key| format!("exists({related}::{key})")).into_iter().collect(),
        ),
        (FieldKind::Text, _) if long => (
            String::new(),
            format!("Textarea::make({column})"),
            vec!["max_length(10_000)".to_owned()],
        ),
        (FieldKind::Text, _) => (
            format!(
                "TextColumn::make({column}){}",
                if searchable { ".searchable().sortable()" } else { "" }
            ),
            format!("TextInput::make({column})"),
            vec!["max_length(255)".to_owned()],
        ),
        (FieldKind::Bool, _) => (
            format!("ToggleColumn::make({column})"),
            format!("Toggle::make({column})"),
            Vec::new(),
        ),
        (FieldKind::Integer, None) if money => (
            format!("MoneyColumn::make({column}).sortable()"),
            format!("MoneyInput::make({column})"),
            vec!["min_value(0)".to_owned()],
        ),
        (FieldKind::Integer | FieldKind::Float, _) => (
            format!("NumberColumn::make({column})"),
            format!("NumberInput::make({column})"),
            Vec::new(),
        ),
        (FieldKind::DateTime, _) => (
            format!("DateColumn::make({column}).sortable()"),
            format!("DateTimePicker::make({column})"),
            Vec::new(),
        ),
        (FieldKind::Date, _) => (
            format!("DateColumn::make({column}).sortable()"),
            format!("DatePicker::make({column})"),
            Vec::new(),
        ),
        (FieldKind::Other, _) => unreachable!("other types are left out"),
    };
    if required {
        rules.insert(0, "required".to_owned());
    }
    let form = if required {
        format!(".field({form}.required())")
    } else {
        format!(".field({form})")
    };

    let mut create_rules = rules.clone();
    let mut update_rules = rules;
    if field.kind() == FieldKind::Text && UNIQUE.contains(&name.as_str()) {
        create_rules.push(format!("unique({column})"));
        update_rules.push(format!("unique({column}, ignore = route(\"key\"))"));
    }
    let ty = if field.optional {
        format!("Option<{}>", field.ty)
    } else {
        field.ty.clone()
    };
    // `#[default]`: left out, the database fills it. A bool box that is not sent is unchecked.
    let create_ty = if !field.optional && field.has_default {
        format!("Sometimes<{ty}>")
    } else {
        ty.clone()
    };
    let default = if !field.optional && !field.has_default && field.kind() == FieldKind::Bool {
        "\n    #[serde(default)]"
    } else {
        ""
    };
    let attr = |rules: &[String]| {
        if rules.is_empty() {
            String::new()
        } else {
            format!("\n    #[validate({})]", rules.join(", "))
        }
    };
    Piece {
        column: if table.is_empty() {
            String::new()
        } else {
            format!(".column({table})")
        },
        field: form,
        create: format!("{}{default}\n    pub {name}: {create_ty},", attr(&create_rules)),
        update: format!("{}\n    pub {name}: Sometimes<{ty}>,", attr(&update_rules)),
    }
}

/// `A` or `{A, B}`, as `use` wants it.
fn import_list(names: BTreeSet<String>) -> String {
    let names: Vec<_> = names.into_iter().collect();
    match names.as_slice() {
        [one] => one.clone(),
        many => format!("{{{}}}", many.join(", ")),
    }
}

fn capitalize(words: &str) -> String {
    let mut letters = words.chars();
    letters
        .next()
        .map(|first| first.to_uppercase().chain(letters).collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests;
