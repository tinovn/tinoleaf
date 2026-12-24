//! Schema v1 conformance. The JSON Schema in `schema/v1/` is the contract shared by every server language:
//! each fixture must pass it, and the Rust types must read each fixture and write it back unchanged.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::PathBuf;

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use tinoleaf::schema::*;

fn schema_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../schema/v1")
}

fn read_json(path: &PathBuf) -> Value {
    let text = fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

fn root_schema() -> Value {
    read_json(&schema_dir().join("tinoleaf.schema.json"))
}

/// Validator of one `$defs` entry of the contract.
fn validator(root: &Value, def: &str) -> jsonschema::Validator {
    assert!(root["$defs"].get(def).is_some(), "the JSON Schema has no $defs/{def}");
    let mut schema = root.clone();
    schema["$ref"] = Value::from(format!("#/$defs/{def}"));
    jsonschema::draft202012::new(&schema).unwrap_or_else(|e| panic!("$defs/{def} does not compile: {e}"))
}

fn errors(validator: &jsonschema::Validator, value: &Value) -> Vec<String> {
    validator
        .iter_errors(value)
        .map(|e| format!("{} at {}", e, e.instance_path()))
        .collect()
}

fn round_trip<T: DeserializeOwned + Serialize>(name: &str, value: &Value) {
    let typed: T =
        serde_json::from_value(value.clone()).unwrap_or_else(|e| panic!("{name}: the Rust type rejects it: {e}"));
    let back = serde_json::to_value(&typed).unwrap();
    assert_eq!(&back, value, "{name}: the Rust type does not write it back unchanged");
}

/// `$defs` name → Rust type. A fixture whose `$defs` entry has no Rust type fails the test.
fn check_rust_type(def: &str, name: &str, value: &Value) {
    match def {
        "Boot" => round_trip::<Boot>(name, value),
        "Page" => round_trip::<Page>(name, value),
        "Form" => round_trip::<Form>(name, value),
        "Rows" => round_trip::<Rows>(name, value),
        "Record" => round_trip::<Record>(name, value),
        "InfolistRecord" => round_trip::<InfolistRecord>(name, value),
        "Saved" => round_trip::<Saved>(name, value),
        "Options" => round_trip::<Options>(name, value),
        "OptionsRequest" => round_trip::<OptionsRequest>(name, value),
        "ActionResult" => round_trip::<ActionResult>(name, value),
        "ActionRequest" => round_trip::<ActionRequest>(name, value),
        "Me" => round_trip::<Me>(name, value),
        "Error" => round_trip::<ErrorBody>(name, value),
        "ValidationError" => round_trip::<ValidationError>(name, value),
        "RecordConflictError" => round_trip::<RecordConflictError>(name, value),
        "StatsData" => round_trip::<StatsData>(name, value),
        "TableWidgetData" => round_trip::<TableWidgetData>(name, value),
        "ChartWidgetData" => round_trip::<ChartWidgetData>(name, value),
        "LoginRequest" => round_trip::<LoginRequest>(name, value),
        "ForgotPasswordRequest" => round_trip::<ForgotPasswordRequest>(name, value),
        "ResetPasswordRequest" => round_trip::<ResetPasswordRequest>(name, value),
        "BulkActionRequest" => round_trip::<BulkActionRequest>(name, value),
        "ReorderRequest" => round_trip::<ReorderRequest>(name, value),
        "RecordInput" => round_trip::<RecordInput>(name, value),
        "AttachRequest" => round_trip::<AttachRequest>(name, value),
        "DetachRequest" => round_trip::<DetachRequest>(name, value),
        "CsvImportResult" => round_trip::<CsvImportResult>(name, value),
        "CsvImportFailed" => round_trip::<CsvImportFailed>(name, value),
        "GlobalSearchResponse" => round_trip::<GlobalSearchResponse>(name, value),
        "FileItem" => round_trip::<FileItem>(name, value),
        "NotificationsListResponse" => round_trip::<NotificationsListResponse>(name, value),
        "NotificationsUnreadCount" => round_trip::<NotificationsUnreadCount>(name, value),
        "LoginChallengeResponse" => round_trip::<LoginChallengeResponse>(name, value),
        "TwoFactorSetupResponse" => round_trip::<TwoFactorSetupResponse>(name, value),
        "RecoveryCodesResponse" => round_trip::<RecoveryCodesResponse>(name, value),
        "SessionsResponse" => round_trip::<SessionsResponse>(name, value),
        "ContextChoices" => round_trip::<ContextChoices>(name, value),
        "FilterQuery" => round_trip::<FilterQuery>(name, value),
        "TablePreferencePayload" => round_trip::<TablePreferencePayload>(name, value),
        "CellUpdateRequest" => round_trip::<CellUpdateRequest>(name, value),
        "SavedViewsListResponse" => round_trip::<SavedViewsListResponse>(name, value),
        "TabCountsResponse" => round_trip::<TabCountsResponse>(name, value),
        "ListKpisData" => round_trip::<ListKpisData>(name, value),
        other => panic!("{name}: no Rust type for $defs/{other}"),
    }
}

/// `page.shop-products-list` → `Page`: the file name starts with the `$defs` name in kebab case.
fn def_of(file_stem: &str) -> String {
    if file_stem.starts_with("widget-data.chart-") {
        return "ChartWidgetData".to_owned();
    }
    if file_stem.starts_with("global-search.") {
        return "GlobalSearchResponse".to_owned();
    }
    if file_stem.starts_with("notifications-list.") {
        return "NotificationsListResponse".to_owned();
    }
    if file_stem.starts_with("table-preference.") {
        return "TablePreferencePayload".to_owned();
    }
    if file_stem.starts_with("saved-views-list.") {
        return "SavedViewsListResponse".to_owned();
    }
    if file_stem.starts_with("tab-counts.") {
        return "TabCountsResponse".to_owned();
    }
    if file_stem == "error.record-conflict" {
        return "RecordConflictError".to_owned();
    }
    let prefix = file_stem.split('.').next().unwrap();
    prefix
        .split('-')
        .map(|part| {
            let mut chars = part.chars();
            chars
                .next()
                .map(|c| c.to_ascii_uppercase().to_string() + chars.as_str())
                .unwrap_or_default()
        })
        .collect()
}

fn fixtures() -> Vec<(String, Value)> {
    let mut files: Vec<PathBuf> = fs::read_dir(schema_dir().join("fixtures"))
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .filter(|path| {
            path.extension().is_some_and(|ext| ext == "json")
                && path.file_name().is_none_or(|n| n != "vn-validation-vectors.json")
        })
        .collect();
    files.sort();
    files
        .iter()
        .map(|path| {
            (
                path.file_stem().unwrap().to_string_lossy().into_owned(),
                read_json(path),
            )
        })
        .collect()
}

#[test]
fn every_fixture_passes_the_json_schema_and_reads_into_the_rust_types() {
    let root = root_schema();
    let fixtures = fixtures();
    assert!(fixtures.len() >= 20, "fixtures missing: {}", fixtures.len());
    for (name, value) in &fixtures {
        let def = def_of(name);
        let found = errors(&validator(&root, &def), value);
        assert!(found.is_empty(), "{name} fails $defs/{def}:\n{}", found.join("\n"));
        check_rust_type(&def, name, value);
    }
}

/// Every `type` value of a node union in the JSON Schema, such as `column:text`.
fn node_types_in_schema(root: &Value) -> BTreeSet<String> {
    let defs = &root["$defs"];
    let mut found = BTreeSet::new();
    for (union, prefix) in [
        ("Column", "column"),
        ("Filter", "filter"),
        ("Field", "field"),
        ("Entry", "entry"),
        ("Widget", "widget"),
        ("CustomPageBlock", "custom_page_block"),
    ] {
        for variant in defs[union]["oneOf"].as_array().unwrap() {
            let def = variant["$ref"].as_str().unwrap().trim_start_matches("#/$defs/");
            let tag = defs[def]["properties"]["type"]["const"].as_str().unwrap();
            found.insert(format!("{prefix}:{tag}"));
        }
    }
    for (def, prefix) in [("RowAction", "action"), ("BulkAction", "bulk_action")] {
        for branch in defs[def]["oneOf"].as_array().unwrap() {
            if let Some(target) = branch.get("$ref").and_then(Value::as_str) {
                let target = target.trim_start_matches("#/$defs/");
                let tag = defs[target]["properties"]["type"]["const"].as_str().unwrap();
                found.insert(format!("{prefix}:{tag}"));
            } else {
                for tag in branch["properties"]["type"]["enum"].as_array().unwrap() {
                    found.insert(format!("{prefix}:{}", tag.as_str().unwrap()));
                }
            }
        }
    }
    for branch in defs["SectionItem"]["oneOf"].as_array().unwrap() {
        let def = branch["$ref"].as_str().unwrap().trim_start_matches("#/$defs/");
        if let Some(tag) = defs[def]["properties"]["type"]["const"].as_str() {
            found.insert(format!("section_item:{tag}"));
        }
    }
    found
}

fn types_of(nodes: &Value, prefix: &str) -> Vec<String> {
    nodes
        .as_array()
        .unwrap()
        .iter()
        .map(|node| format!("{prefix}:{}", node["type"].as_str().unwrap()))
        .collect()
}

fn collect_section_types(section: &Value, used: &mut BTreeSet<String>) {
    used.extend(types_of(&section["fields"], "field"));
    if let Some(items) = section.get("items").and_then(Value::as_array) {
        for item in items {
            let tag = item["type"].as_str().unwrap();
            if tag == "fieldset" {
                used.insert(format!("section_item:{tag}"));
                used.extend(types_of(&item["fields"], "field"));
            } else {
                used.insert(format!("field:{tag}"));
            }
        }
    }
}

#[test]
fn the_all_kinds_fixture_has_every_node_type_and_the_rust_types_know_them() {
    let root = root_schema();
    let page = read_json(&schema_dir().join("fixtures/page.all-kinds.json"));
    let mut used = BTreeSet::new();
    used.extend(types_of(&page["table"]["columns"], "column"));
    used.extend(types_of(&page["table"]["filters"], "filter"));
    // Only Rust builds month filters, so they stand in a fixture of their own.
    let extras = read_json(&schema_dir().join("fixtures/page.row-extras.json"));
    used.extend(types_of(&extras["table"]["filters"], "filter"));
    used.extend(types_of(&page["table"]["actions"], "action"));
    used.extend(types_of(&page["table"]["bulk_actions"], "bulk_action"));
    for section in page["form"]["sections"].as_array().unwrap() {
        collect_section_types(section, &mut used);
    }
    let tabs = page["form"]["tabs"]
        .as_array()
        .expect("page.all-kinds.json must cover form.tabs");
    assert!(!tabs.is_empty(), "page.all-kinds.json must have at least one tab");
    for tab in tabs {
        for section in tab["sections"].as_array().unwrap() {
            collect_section_types(section, &mut used);
        }
    }
    for section in page["infolist"]["sections"].as_array().unwrap() {
        used.extend(types_of(&section["entries"], "entry"));
    }
    used.extend(types_of(&page["widgets"], "widget"));
    used.extend(types_of(&page["blocks"], "custom_page_block"));
    assert!(
        page["table"].get("csv_export").is_some(),
        "page.all-kinds.json must cover table.csv_export"
    );
    assert!(
        page["table"].get("csv_import").is_some(),
        "page.all-kinds.json must cover table.csv_import"
    );
    let relation_kinds: BTreeSet<&str> = page["relations"]
        .as_array()
        .expect("page.all-kinds.json must cover relations")
        .iter()
        .map(|rel| rel["kind"].as_str().unwrap())
        .collect();
    assert_eq!(
        relation_kinds,
        BTreeSet::from(["has_many", "belongs_to_many"]),
        "page.all-kinds.json must cover both relation kinds"
    );
    assert!(
        page.get("global_search").is_some(),
        "page.all-kinds.json must cover global_search"
    );
    assert!(
        page["panels"].as_array().is_some_and(|panels| panels.len() >= 2),
        "page.all-kinds.json must cover panels with at least 2 entries"
    );
    assert!(
        page.get("notifications").is_some(),
        "page.all-kinds.json must cover notifications"
    );
    assert!(
        page["table"]["columns"]
            .as_array()
            .unwrap()
            .iter()
            .any(|col| col["type"] == "text" && col.get("limit").is_some()),
        "page.all-kinds.json must cover TextColumn.limit"
    );
    assert!(
        page["table"]["filters"]
            .as_array()
            .unwrap()
            .iter()
            .any(|f| f["type"] == "select" && f.get("default").is_some()),
        "page.all-kinds.json must cover SelectFilter.default"
    );
    assert!(
        page["table"]["filters"]
            .as_array()
            .unwrap()
            .iter()
            .any(|f| f["type"] == "ternary" && f.get("default").is_some()),
        "page.all-kinds.json must cover TernaryFilter.default"
    );
    assert!(
        page["form"]["sections"]
            .as_array()
            .unwrap()
            .iter()
            .any(|sec| sec["fields"]
                .as_array()
                .unwrap()
                .iter()
                .any(|f| f.get("disabled_when").is_some())),
        "page.all-kinds.json must cover Field.disabled_when"
    );
    assert_eq!(
        page["table"].get("reorderable"),
        Some(&json!(true)),
        "page.all-kinds.json must cover Table.reorderable"
    );
    assert!(
        page["form"]["sections"]
            .as_array()
            .unwrap()
            .iter()
            .any(|sec| sec["fields"]
                .as_array()
                .unwrap()
                .iter()
                .any(|f| f.get("visible_when").is_some())),
        "page.all-kinds.json must cover Field.visible_when"
    );
    assert!(
        page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
            sec["fields"].as_array().unwrap().iter().any(|f| {
                f["type"] == "repeater"
                    && f["fields"]
                        .as_array()
                        .is_some_and(|sub| sub.iter().any(|child| child["type"] == "repeater"))
            })
        }),
        "page.all-kinds.json must cover a 2-level nested RepeaterField"
    );
    assert!(
        page["table"]["columns"]
            .as_array()
            .unwrap()
            .iter()
            .any(|col| col["type"] == "text" && col.get("link").is_some()),
        "page.all-kinds.json must cover TextColumn.link"
    );
    assert!(
        page["infolist"]["sections"].as_array().unwrap().iter().any(|sec| {
            sec["entries"]
                .as_array()
                .unwrap()
                .iter()
                .any(|e| e["type"] == "text" && e.get("link").is_some())
        }),
        "page.all-kinds.json must cover TextEntry.link"
    );
    assert!(
        page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
            sec["fields"].as_array().unwrap().iter().any(|f| {
                f["type"] == "select"
                    && f.get("options_from_server") == Some(&json!(true))
                    && f.get("depends_on").is_some()
            })
        }),
        "page.all-kinds.json must cover SelectField options_from_server + depends_on"
    );
    assert!(
        page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
            sec["fields"].as_array().unwrap().iter().any(|f| {
                f["type"] == "multi_select"
                    && f.get("options_from_server") == Some(&json!(true))
                    && f.get("depends_on").is_some()
            })
        }),
        "page.all-kinds.json must cover MultiSelectField options_from_server + depends_on"
    );
    assert!(
        page["panel"]["brand"].get("chrome_color").is_some(),
        "page.all-kinds.json must cover Brand.chrome_color"
    );
    assert_eq!(
        page["panel"]["brand"].get("login_scene"),
        Some(&json!(true)),
        "page.all-kinds.json must cover Brand.login_scene"
    );
    assert!(
        page["table"]["actions"]
            .as_array()
            .unwrap()
            .iter()
            .any(|a| a["type"] == "custom"
                && a.get("link") == Some(&json!(true))
                && a.get("new_tab") == Some(&json!(true))),
        "page.all-kinds.json must cover link RowAction with new_tab"
    );
    assert!(
        page["actions"]
            .as_array()
            .unwrap()
            .iter()
            .any(|a| a["type"] == "custom" && a.get("link") == Some(&json!(true)) && a.get("url").is_some()),
        "page.all-kinds.json must cover link CustomAction with url in Page.actions"
    );
    assert!(
        page["table"]["empty_state"].get("action").is_some(),
        "page.all-kinds.json must cover EmptyState.action"
    );
    assert!(
        page.get("cluster").is_some(),
        "page.all-kinds.json must cover Page.cluster"
    );
    assert_eq!(
        page["panel"].get("compact_topbar"),
        Some(&json!(true)),
        "page.all-kinds.json must cover PanelInfo.compact_topbar"
    );
    assert!(
        page["panel"]["brand"].get("login_hero").is_some(),
        "page.all-kinds.json must cover Brand.login_hero"
    );
    assert!(
        page["panel"].get("context_picker").is_some(),
        "page.all-kinds.json must cover PanelInfo.context_picker"
    );
    assert!(
        page["table"]["columns"]
            .as_array()
            .unwrap()
            .iter()
            .any(|col| col["type"] == "money" && col.get("editable").is_some()),
        "page.all-kinds.json must cover editable columns (v1.15)"
    );
    assert!(
        page["table"]["tabs"].as_array().is_some_and(|tabs| !tabs.is_empty())
            && page["table"].get("default_tab") == Some(&json!("all"))
            && page["table"].get("saved_views") == Some(&json!({"can_share": true})),
        "page.all-kinds.json must cover Table.tabs, Table.default_tab, and Table.saved_views (v1.16)"
    );
    assert!(
        page["table"]["columns"]
            .as_array()
            .unwrap()
            .iter()
            .any(|col| col["type"] == "money" && col["summaries"] == json!(["sum", "avg"]))
            && page["table"]["columns"]
                .as_array()
                .unwrap()
                .iter()
                .any(|col| col["type"] == "number" && col["summaries"] == json!(["sum", "min", "max"])),
        "page.all-kinds.json must cover column summaries on money and number columns (v1.17)"
    );
    assert!(
        page["table"]["columns"]
            .as_array()
            .unwrap()
            .iter()
            .any(|col| col["type"] == "text" && col.get("masked") == Some(&json!(true)))
            && page["table"]["columns"]
                .as_array()
                .unwrap()
                .iter()
                .any(|col| col["type"] == "money" && col.get("in_words") == Some(&json!(true)))
            && page["table"]["columns"]
                .as_array()
                .unwrap()
                .iter()
                .any(|col| col["type"] == "date" && col.get("lunar") == Some(&json!(true)))
            && page["table"]["csv_export"].get("can_export_unmasked") == Some(&json!(true))
            && page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["fields"].as_array().unwrap().iter().any(|f| {
                    f["type"] == "text"
                        && f.get("vn_format") == Some(&json!("phone"))
                        && f.get("phone_e164") == Some(&json!(true))
                })
            })
            && page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["fields"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|f| f["type"] == "money" && f.get("in_words") == Some(&json!(true)))
            })
            && page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["fields"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|f| f["type"] == "date" && f.get("lunar") == Some(&json!(true)))
            })
            && page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["fields"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|f| f["type"] == "datetime" && f.get("lunar") == Some(&json!(true)))
            })
            && page["infolist"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["entries"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|e| e["type"] == "money" && e.get("in_words") == Some(&json!(true)))
            })
            && page["infolist"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["entries"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|e| e["type"] == "date" && e.get("lunar") == Some(&json!(true)))
            })
            && page["widgets"].as_array().unwrap().iter().any(|w| {
                w["type"] == "chart"
                    && w["variant"] == json!("donut")
                    && w.get("table_view") == Some(&json!(true))
                    && w.get("csv_download") == Some(&json!(true))
            }),
        "page.all-kinds.json must cover v1.19 Vietnam localization and chart extensions"
    );
    assert!(
        page["table"].get("quick_view") == Some(&json!(true))
            && page.get("list_kpis").is_some()
            && page["form"].get("create_another") == Some(&json!(true))
            && page["form"].get("no_unsaved_warning") == Some(&json!(true))
            && page["form"].get("no_floating_save_bar") == Some(&json!(true))
            && page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["fields"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|f| f["type"] == "text" && f.get("no_character_count") == Some(&json!(true)))
            })
            && page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["fields"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|f| f["type"] == "textarea" && f.get("no_character_count") == Some(&json!(true)))
            })
            && page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["fields"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|f| f["type"] == "select" && f.get("keep_on_create_another") == Some(&json!(true)))
            })
            && page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["fields"].as_array().unwrap().iter().any(|f| {
                    f["type"] == "radio"
                        && f.get("buttons") == Some(&json!(true))
                        && f.get("keep_on_create_another") == Some(&json!(true))
                        && f["options"]
                            .as_array()
                            .unwrap()
                            .iter()
                            .any(|o| o.get("icon").is_some() && o.get("color").is_some())
                })
            })
            && page["form"]["sections"].as_array().unwrap().iter().any(|sec| {
                sec["fields"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|f| f["type"] == "file_upload" && f.get("no_constraints_hint") == Some(&json!(true)))
            }),
        "page.all-kinds.json must cover v1.20 form upgrades, list KPIs, and quick view"
    );
    assert_eq!(
        used,
        node_types_in_schema(&root),
        "page.all-kinds.json must use each node type once at least"
    );
    // It also passed the round trip above, so every node type exists in the Rust types.
}

#[test]
fn icons_and_colors_match_the_json_schema() {
    let root = root_schema();
    let names = |def: &str| -> Vec<Value> { root["$defs"][def]["enum"].as_array().unwrap().clone() };
    let icons: Vec<Value> = Icon::ALL
        .iter()
        .map(|icon| serde_json::to_value(icon).unwrap())
        .collect();
    assert_eq!(icons, names("Icon"));
    for color in names("Color") {
        let typed: Color = serde_json::from_value(color.clone()).unwrap();
        assert_eq!(serde_json::to_value(typed).unwrap(), color);
    }
}

#[test]
fn the_json_schema_rejects_what_v1_does_not_allow() {
    let root = root_schema();
    let cases = [
        (
            "Column",
            json!({"type": "sparkline", "name": "trend", "label": "Xu hướng"}),
            "unknown column type",
        ),
        (
            "Column",
            json!({"type": "money", "name": "price", "label": "Giá"}),
            "money without currency",
        ),
        (
            "Column",
            json!({"type": "text", "name": "name", "label": "Tên", "color": "red"}),
            "unknown property",
        ),
        (
            "Column",
            json!({"type": "text", "name": "name", "label": "Tên", "mono": null}),
            "null instead of leaving out",
        ),
        (
            "Row",
            json!({"_key": 1, "_can": {"update": true, "delete": true}}),
            "number key",
        ),
        ("Row", json!({"_key": "1", "name": "x"}), "row without _can"),
        (
            "Row",
            json!({"_key": "1", "_can": {"update": true, "delete": true}, "tags": ["a"]}),
            "array cell",
        ),
        (
            "Options",
            json!({"data": vec![json!({"value": "1", "label": "a"}); 201]}),
            "more than 200 choices",
        ),
        ("BulkActionRequest", json!({"ids": []}), "no ids"),
        (
            "Table",
            json!({"columns": [{"type": "toggle", "name": "on", "label": "On"}], "per_page": 30}),
            "page size",
        ),
        ("Page", json!({"schema": 2}), "another schema version"),
        (
            "Stat",
            json!({"label": "Doanh thu", "value": "128 triệu", "format": "money"}),
            "formatted value",
        ),
        (
            "Entry",
            json!({"type": "sparkline", "name": "trend", "label": "Xu hướng"}),
            "unknown entry type",
        ),
        (
            "CustomAction",
            json!({"type": "custom", "name": "Bad Slug", "label": "Run"}),
            "invalid custom action slug",
        ),
        (
            "ActionConfirm",
            json!({"kind": "reason", "title": "Hủy", "min_reason": 0}),
            "min_reason below 1",
        ),
        (
            "ActionConfirm",
            json!({"kind": "reason", "title": "Hủy", "min_reason": 501}),
            "min_reason above 500",
        ),
        ("ActionRequest", json!({"ids": []}), "empty ids in action request"),
        ("FieldValue", json!({"nested": 1}), "object as field value"),
        ("FieldValue", json!([1, 2]), "number array as field value"),
        (
            "InfolistRecord",
            json!({"key": "1", "data": {"tags": ["a"]}, "can": {"update": true, "delete": false}}),
            "array in infolist record data",
        ),
        (
            "CheckboxListField",
            json!({"type": "checkbox_list", "name": "channels", "label": "Kênh", "options": []}),
            "empty checkbox_list options",
        ),
        ("Section", json!({"fields": []}), "empty section without items"),
        (
            "Section",
            json!({"fields": [], "items": []}),
            "empty section with empty items",
        ),
        ("Section", json!({}), "section without required fields"),
        (
            "Section",
            json!({"columns": 5, "fields": [{"type": "text", "name": "a", "label": "A"}]}),
            "section columns above 4",
        ),
        ("Form", json!({"sections": []}), "empty form without tabs"),
        (
            "Form",
            json!({"sections": [], "tabs": []}),
            "empty form with empty tabs",
        ),
        ("Form", json!({}), "form without required sections"),
        (
            "Form",
            json!({"columns": 5, "sections": [{"fields": [{"type": "text", "name": "a", "label": "A"}]}]}),
            "form columns above 4",
        ),
        (
            "TextField",
            json!({"type": "text", "name": "a", "label": "A", "span": 0}),
            "field span below 1",
        ),
        (
            "TextField",
            json!({"type": "text", "name": "a", "label": "A", "span": 5}),
            "field span above 4",
        ),
        (
            "TextField",
            json!({"type": "text", "name": "a", "label": "A", "span": "half"}),
            "invalid field span string",
        ),
        (
            "Fieldset",
            json!({"type": "fieldset", "title": "Giá", "fields": []}),
            "empty fieldset",
        ),
        (
            "ChartWidget",
            json!({"type": "chart", "id": "rev", "variant": "bar"}),
            "chart widget missing title",
        ),
        (
            "ChartWidget",
            json!({"type": "chart", "id": "rev", "title": "Rev", "variant": "pie"}),
            "unsupported chart variant",
        ),
        (
            "ChartWidgetData",
            json!({"labels": ["01/12"], "series": [{"name": "Rev", "values": ["bad"]}]}),
            "non-numeric chart value",
        ),
        ("AttachRequest", json!({}), "attach request missing id"),
        ("AttachRequest", json!({"id": ""}), "attach request empty id"),
        ("DetachRequest", json!({"ids": []}), "detach request with 0 keys"),
        (
            "DetachRequest",
            json!({"ids": (1..=101).map(|i| i.to_string()).collect::<Vec<_>>()}),
            "detach request with 101 keys",
        ),
        ("CsvExportSpec", json!({"max_rows": 0}), "csv export max_rows below 1"),
        (
            "CsvExportSpec",
            json!({"max_rows": 50001}),
            "csv export max_rows above 50000",
        ),
        (
            "CsvImportSpec",
            json!({"max_rows": 100, "max_kb": 10241, "columns": [{"name": "sku", "label": "SKU"}]}),
            "csv import max_kb above 10240",
        ),
        (
            "CsvImportSpec",
            json!({"max_rows": 100, "max_kb": 512, "columns": []}),
            "csv import with empty columns",
        ),
        (
            "CsvImportResult",
            json!({
                "imported": 1,
                "notification": {"status": "success", "title": "OK"},
                "row_errors": []
            }),
            "csv import result with row_errors",
        ),
        (
            "CsvImportResult",
            json!({
                "imported": 0,
                "notification": {"status": "success", "title": "OK"}
            }),
            "csv import result with imported 0",
        ),
        (
            "CsvImportFailed",
            json!({"message": "Lỗi", "row_errors": [], "total_errors": 1}),
            "csv import failed with empty row_errors",
        ),
        (
            "CsvImportFailed",
            json!({
                "message": "Lỗi",
                "row_errors": [{"line": 1, "errors": {"sku": ["Sai"]}}],
                "total_errors": 1
            }),
            "csv import failed with header line 1",
        ),
        (
            "CsvImportFailed",
            json!({
                "message": "Lỗi",
                "row_errors": (2..=52).map(|line| json!({"line": line, "errors": {"sku": ["Sai"]}})).collect::<Vec<_>>(),
                "total_errors": 51
            }),
            "csv import failed with 51 row_errors",
        ),
        (
            "GlobalSearchHit",
            json!({
                "resource": "products",
                "resource_label": "Sản phẩm",
                "icon": "not-an-icon",
                "key": "1",
                "title": "Bánh",
                "href": "/admin/products/1"
            }),
            "global search hit with unknown icon",
        ),
        (
            "GlobalSearchHit",
            json!({
                "resource": "products",
                "resource_label": "Sản phẩm",
                "key": "1",
                "title": "Bánh",
                "href": "https://evil.example/x"
            }),
            "global search hit with non-relative href",
        ),
        (
            "GlobalSearchResponse",
            json!({
                "hits": (1..=21).map(|i| json!({
                    "resource": "products",
                    "resource_label": "Sản phẩm",
                    "key": i.to_string(),
                    "title": format!("Item {i}"),
                    "href": format!("/admin/products/{i}")
                })).collect::<Vec<_>>()
            }),
            "global search response with 21 hits",
        ),
        (
            "Page",
            json!({
                "schema": 1,
                "panel": {
                    "id": "admin",
                    "path": "/admin",
                    "brand": {"name": "Shop"},
                    "locale": "vi",
                    "timezone": "Asia/Ho_Chi_Minh"
                },
                "navigation": [],
                "page": {
                    "kind": "edit",
                    "title": "X",
                    "can": {"create": false, "update": true, "delete": false}
                },
                "relations": []
            }),
            "page with empty relations array",
        ),
        (
            "FileUploadField",
            json!({
                "type": "file_upload",
                "name": "photo",
                "label": "Ảnh",
                "max_kb": 20481,
                "accept": ["image/png"]
            }),
            "file_upload max_kb above 20480",
        ),
        (
            "FileUploadField",
            json!({
                "type": "file_upload",
                "name": "photo",
                "label": "Ảnh",
                "max_kb": 0,
                "accept": ["image/png"]
            }),
            "file_upload max_kb below 1",
        ),
        (
            "FileUploadField",
            json!({
                "type": "file_upload",
                "name": "photo",
                "label": "Ảnh",
                "max_kb": 1024,
                "max_files": 21,
                "accept": ["image/png"]
            }),
            "file_upload max_files above 20",
        ),
        (
            "FileUploadField",
            json!({
                "type": "file_upload",
                "name": "photo",
                "label": "Ảnh",
                "max_kb": 1024,
                "accept": []
            }),
            "file_upload empty accept",
        ),
        (
            "FileUploadField",
            json!({
                "type": "file_upload",
                "name": "photo",
                "label": "Ảnh",
                "max_kb": 1024,
                "accept": ["image/png"],
                "help": "Dùng hint thay vì help"
            }),
            "file_upload with unknown property help",
        ),
        (
            "FileUploadField",
            json!({
                "type": "file_upload",
                "name": "photo",
                "label": "Ảnh",
                "max_kb": 1024,
                "accept": ["image/png"],
                "column_span": 2
            }),
            "file_upload with unknown property column_span",
        ),
        (
            "ImageColumn",
            json!({"type": "image", "name": "photo", "label": "Ảnh", "rounded": "lg"}),
            "image column invalid rounded value",
        ),
        (
            "FileItem",
            json!({"value": "products/a.png", "url": "https://cdn.example/a.png"}),
            "file item url not starting with /",
        ),
        (
            "FileItem",
            json!({"value": "", "url": "/admin/_files/products/1/photo"}),
            "file item empty value",
        ),
        (
            "FileItem",
            json!({"value": "products/a.png", "url": "/admin/_files/products/1/photo", "size": -1}),
            "file item negative size",
        ),
        (
            "Row",
            json!({
                "_key": "1",
                "_can": {"update": true, "delete": false},
                "media": {"image_path": "https://cdn.example/a.png"}
            }),
            "row media url not starting with /",
        ),
        (
            "Page",
            json!({
                "schema": 1,
                "panel": {
                    "id": "admin",
                    "path": "/admin",
                    "brand": {"name": "Shop"},
                    "locale": "vi",
                    "timezone": "Asia/Ho_Chi_Minh"
                },
                "navigation": [],
                "page": {
                    "kind": "dashboard",
                    "title": "Tổng quan",
                    "can": {"create": false, "update": false, "delete": false}
                },
                "panels": [
                    {"id": "admin", "name": "Shop", "path": "/admin", "current": true}
                ]
            }),
            "page with only 1 panel link",
        ),
        (
            "PanelLink",
            json!({"id": "admin", "name": "Shop", "path": "https://evil.example/admin"}),
            "panel link with non-relative path",
        ),
        (
            "NotificationsConfig",
            json!({"unread_count": 0, "poll_seconds": 29}),
            "notifications poll_seconds below 30",
        ),
        (
            "NotificationsConfig",
            json!({"unread_count": 0, "poll_seconds": 301}),
            "notifications poll_seconds above 300",
        ),
        (
            "NotificationsListResponse",
            json!({
                "unread_count": 1,
                "items": (1..=51).map(|i| json!({
                    "id": format!("n-{i}"),
                    "status": "info",
                    "title": format!("Thông báo {i}"),
                    "read": true,
                    "created_at": "2026-12-16T08:00:00+07:00"
                })).collect::<Vec<_>>()
            }),
            "notifications list with 51 items",
        ),
        (
            "PanelNotificationItem",
            json!({
                "id": "n-1",
                "status": "info",
                "title": "Kiểm tra",
                "href": "https://evil.example/phish",
                "read": false,
                "created_at": "2026-12-16T08:00:00+07:00"
            }),
            "notification item href starting with https://",
        ),
        (
            "PanelNotificationItem",
            json!({
                "id": "n-1",
                "tone": "info",
                "title": "Kiểm tra",
                "read": false,
                "created_at": "2026-12-16T08:00:00+07:00"
            }),
            "notification item using tone instead of status",
        ),
        (
            "PanelNotificationItem",
            json!({
                "id": "n-1",
                "status": "neutral",
                "title": "Kiểm tra",
                "read": false,
                "created_at": "2026-12-16T08:00:00+07:00"
            }),
            "notification item invalid status neutral",
        ),
        (
            "NotificationsUnreadCount",
            json!({"unread_count": -1}),
            "negative unread_count",
        ),
        (
            "TextColumn",
            json!({"type": "text", "name": "note", "label": "Ghi chú", "limit": 0}),
            "TextColumn limit below 1",
        ),
        (
            "TextColumn",
            json!({"type": "text", "name": "note", "label": "Ghi chú", "limit": 501}),
            "TextColumn limit above 500",
        ),
        (
            "FieldCondition",
            json!({"field": "on_sale", "op": "eq"}),
            "FieldCondition eq missing value",
        ),
        (
            "FieldCondition",
            json!({"field": "on_sale", "op": "neq", "value": false, "values": [false]}),
            "FieldCondition neq with forbidden values",
        ),
        (
            "FieldCondition",
            json!({"field": "status", "op": "in", "value": "archived"}),
            "FieldCondition in with value instead of values",
        ),
        (
            "FieldCondition",
            json!({"field": "status", "op": "in", "values": []}),
            "FieldCondition in with empty values",
        ),
        (
            "FieldCondition",
            json!({"field": "status", "op": "not_in", "value": "archived", "values": ["archived"]}),
            "FieldCondition not_in with forbidden value",
        ),
        (
            "FieldCondition",
            json!({"field": "status", "op": "in", "values": (1..=51).map(|i| i.to_string()).collect::<Vec<_>>()}),
            "FieldCondition in with 51 values",
        ),
        (
            "FieldCondition",
            json!({"field": "note", "op": "filled", "value": true}),
            "FieldCondition filled with forbidden value",
        ),
        (
            "FieldCondition",
            json!({"field": "note", "op": "blank", "values": [""]}),
            "FieldCondition blank with forbidden values",
        ),
        (
            "FieldCondition",
            json!({"field": "status", "op": "contains", "value": "a"}),
            "FieldCondition unknown op",
        ),
        (
            "FieldCondition",
            json!({"field": "status", "op": "eq", "value": null}),
            "FieldCondition null value",
        ),
        (
            "JsonField",
            json!({"type": "json", "name": "specs", "label": "Thuộc tính", "rows": 3}),
            "JsonField rows below 4",
        ),
        (
            "JsonField",
            json!({"type": "json", "name": "specs", "label": "Thuộc tính", "rows": 31}),
            "JsonField rows above 30",
        ),
        (
            "JsonEntry",
            json!({"type": "json", "name": "specs", "label": "Thuộc tính", "mono": true}),
            "JsonEntry with forbidden mono property",
        ),
        (
            "JsonEntry",
            json!({"type": "json", "name": "specs", "label": "Thuộc tính", "copyable": true}),
            "JsonEntry with forbidden copyable property",
        ),
        (
            "TernaryFilter",
            json!({"type": "ternary", "name": "paid", "label": "Thanh toán", "default": "false"}),
            "TernaryFilter default as string",
        ),
        (
            "SelectFilter",
            json!({"type": "select", "name": "status", "label": "Trạng thái", "default": true}),
            "SelectFilter default as boolean",
        ),
    ];
    for (def, value, why) in cases {
        assert!(
            !errors(&validator(&root, def), &value).is_empty(),
            "$defs/{def} accepts {why}: {value}"
        );
    }
}

#[test]
fn custom_action_requires_custom_type_tag() {
    let missing_type = json!({"name": "confirm-order", "label": "Xác nhận"});
    assert!(serde_json::from_value::<CustomAction>(missing_type).is_err());

    let wrong_type = json!({"type": "edit", "name": "confirm-order", "label": "Xác nhận"});
    assert!(serde_json::from_value::<CustomAction>(wrong_type).is_err());

    let valid = json!({"type": "custom", "name": "confirm-order", "label": "Xác nhận"});
    round_trip::<CustomAction>("custom_action", &valid);
}

#[test]
fn section_and_form_emit_expected_json_shapes() {
    let root = root_schema();
    let sample_field = |name: &str, span: Option<FieldSpan>| Field {
        name: name.to_owned(),
        label: name.to_owned(),
        required: false,
        disabled: false,
        disabled_when: None,
        visible_when: None,
        hint: None,
        placeholder: None,
        span,
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::Text {
            input: None,
            max_length: None,
            mono: false,
            suffix: None,
            vn_format: None,
            phone_e164: false,
            no_character_count: false,
        },
    };

    // Plain section without Fieldset omits `items` and emits identical 0.1 JSON.
    let plain_section = Section {
        title: Some("Thông tin".to_owned()),
        description: None,
        aside: false,
        columns: None,
        fields: vec![sample_field("name", Some(FieldSpan::Full))],
        items: Vec::new(),
    };
    let plain_json = serde_json::to_value(&plain_section).unwrap();
    assert!(plain_json.get("items").is_none());
    assert!(plain_json.get("columns").is_none());
    assert!(errors(&validator(&root, "Section"), &plain_json).is_empty());
    round_trip::<Section>("plain_section", &plain_json);

    // Section using Fieldset emits `fields: []` plus `items` in declaration order.
    let fieldset_section = Section {
        title: Some("Chi tiết".to_owned()),
        description: None,
        aside: false,
        columns: Some(3),
        fields: Vec::new(),
        items: vec![
            SectionItem::Field(sample_field("name", Some(FieldSpan::Columns(2)))),
            SectionItem::Fieldset(Fieldset {
                title: "Giá & Kho".to_owned(),
                columns: Some(3),
                fields: vec![sample_field("sku", Some(FieldSpan::Columns(1)))],
            }),
        ],
    };
    let fieldset_json = serde_json::to_value(&fieldset_section).unwrap();
    assert_eq!(fieldset_json["fields"], json!([]));
    assert_eq!(fieldset_json["items"][0]["type"], json!("text"));
    assert_eq!(fieldset_json["items"][0]["span"], json!(2));
    assert_eq!(fieldset_json["items"][1]["type"], json!("fieldset"));
    assert!(errors(&validator(&root, "Section"), &fieldset_json).is_empty());
    round_trip::<Section>("fieldset_section", &fieldset_json);

    // Plain form without tabs omits `tabs`.
    let plain_form = Form {
        columns: Some(2),
        sections: vec![plain_section],
        tabs: Vec::new(),
        create_another: false,
        no_unsaved_warning: false,
        no_floating_save_bar: false,
    };
    let plain_form_json = serde_json::to_value(&plain_form).unwrap();
    assert!(plain_form_json.get("tabs").is_none());
    assert!(errors(&validator(&root, "Form"), &plain_form_json).is_empty());
    round_trip::<Form>("plain_form", &plain_form_json);

    // Tabbed form emits `sections: []` plus `tabs`.
    let tabbed_form = Form {
        columns: Some(3),
        sections: Vec::new(),
        tabs: vec![FormTab {
            id: "thong-tin".to_owned(),
            label: "Thông tin".to_owned(),
            icon: Some(Icon::Cube),
            sections: vec![fieldset_section],
        }],
        create_another: false,
        no_unsaved_warning: false,
        no_floating_save_bar: false,
    };
    let tabbed_form_json = serde_json::to_value(&tabbed_form).unwrap();
    assert_eq!(tabbed_form_json["sections"], json!([]));
    assert_eq!(tabbed_form_json["tabs"][0]["id"], json!("thong-tin"));
    assert!(errors(&validator(&root, "Form"), &tabbed_form_json).is_empty());
    round_trip::<Form>("tabbed_form", &tabbed_form_json);
}

#[test]
fn field_span_and_fieldset_serde_rules() {
    assert_eq!(serde_json::to_value(FieldSpan::Full).unwrap(), json!("full"));
    for cols in 1..=4 {
        let value = serde_json::to_value(FieldSpan::Columns(cols)).unwrap();
        assert_eq!(value, json!(cols));
        assert_eq!(
            serde_json::from_value::<FieldSpan>(value).unwrap(),
            FieldSpan::Columns(cols)
        );
    }
    for invalid in [json!(0), json!(5), json!("half"), json!(true)] {
        assert!(serde_json::from_value::<FieldSpan>(invalid).is_err());
    }

    let missing_type = json!({"title": "Giá", "fields": []});
    assert!(serde_json::from_value::<Fieldset>(missing_type).is_err());
    let wrong_type = json!({"type": "text", "title": "Giá", "fields": []});
    assert!(serde_json::from_value::<Fieldset>(wrong_type).is_err());
}

#[test]
fn soft_delete_flags_omit_false_and_round_trip() {
    let default_can = RowCan {
        update: true,
        delete: false,
        ..RowCan::default()
    };
    let default_json = serde_json::to_value(&default_can).unwrap();
    for key in [
        "view",
        "restore",
        "force_delete",
        "trashed",
        "actions",
        "editable_columns",
    ] {
        assert!(default_json.get(key).is_none(), "RowCan should omit false {key}");
    }

    let trashed_can = RowCan {
        view: false,
        update: false,
        delete: false,
        restore: true,
        force_delete: true,
        trashed: true,
        actions: Default::default(),
        editable_columns: Vec::new(),
    };
    round_trip::<RowCan>("trashed_can", &serde_json::to_value(&trashed_can).unwrap());

    for action in [RowAction::Restore, RowAction::ForceDelete] {
        round_trip::<RowAction>("row_action", &serde_json::to_value(&action).unwrap());
    }
    for action in [BulkAction::BulkRestore, BulkAction::BulkForceDelete] {
        round_trip::<BulkAction>("bulk_action", &serde_json::to_value(&action).unwrap());
    }
}

#[test]
fn v1_4_types_round_trip_and_omit_unset_optionals() {
    let root = root_schema();

    let attach = AttachRequest { id: "42".to_owned() };
    let attach_json = serde_json::to_value(&attach).unwrap();
    assert!(errors(&validator(&root, "AttachRequest"), &attach_json).is_empty());
    round_trip::<AttachRequest>("attach", &attach_json);

    let detach = DetachRequest {
        ids: vec!["1".to_owned(), "2".to_owned()],
    };
    let detach_json = serde_json::to_value(&detach).unwrap();
    assert!(errors(&validator(&root, "DetachRequest"), &detach_json).is_empty());
    round_trip::<DetachRequest>("detach", &detach_json);

    let export = CsvExportSpec {
        filename: None,
        max_rows: 10_000,
        can_export_unmasked: false,
    };
    let export_json = serde_json::to_value(&export).unwrap();
    assert!(export_json.get("filename").is_none());
    assert!(errors(&validator(&root, "CsvExportSpec"), &export_json).is_empty());
    round_trip::<CsvExportSpec>("csv_export", &export_json);

    let import = CsvImportSpec {
        max_rows: 1_000,
        max_kb: 2_048,
        columns: vec![
            CsvImportColumn {
                name: "sku".to_owned(),
                label: "SKU".to_owned(),
                required: true,
            },
            CsvImportColumn {
                name: "stock".to_owned(),
                label: "Tồn kho".to_owned(),
                required: false,
            },
        ],
    };
    let import_json = serde_json::to_value(&import).unwrap();
    assert!(import_json["columns"][1].get("required").is_none());
    assert!(errors(&validator(&root, "CsvImportSpec"), &import_json).is_empty());
    round_trip::<CsvImportSpec>("csv_import", &import_json);

    let search_cfg = GlobalSearchConfig::default();
    let search_cfg_json = serde_json::to_value(&search_cfg).unwrap();
    assert_eq!(search_cfg_json, json!({}));
    assert!(errors(&validator(&root, "GlobalSearchConfig"), &search_cfg_json).is_empty());
    round_trip::<GlobalSearchConfig>("global_search_config", &search_cfg_json);

    let empty_search = GlobalSearchResponse::default();
    let empty_search_json = serde_json::to_value(&empty_search).unwrap();
    assert_eq!(empty_search_json, json!({"hits": []}));
    assert!(errors(&validator(&root, "GlobalSearchResponse"), &empty_search_json).is_empty());
    round_trip::<GlobalSearchResponse>("empty_global_search", &empty_search_json);

    let minimal_hit = GlobalSearchHit {
        resource: "products".to_owned(),
        resource_label: "Sản phẩm".to_owned(),
        icon: None,
        key: "1".to_owned(),
        title: "Bánh mì".to_owned(),
        subtitle: None,
        href: "/admin/products/1/edit".to_owned(),
    };
    let hit_json = serde_json::to_value(&minimal_hit).unwrap();
    assert!(hit_json.get("icon").is_none());
    assert!(hit_json.get("subtitle").is_none());
    assert!(errors(&validator(&root, "GlobalSearchHit"), &hit_json).is_empty());
    round_trip::<GlobalSearchHit>("minimal_global_search_hit", &hit_json);

    let relation = RelationManager {
        name: "tags".to_owned(),
        kind: RelationKind::BelongsToMany,
        title: "Nhãn".to_owned(),
        resource: ResourceMeta {
            slug: "tags".to_owned(),
            label: "Nhãn".to_owned(),
            singular_label: "nhãn".to_owned(),
        },
        icon: None,
        can: RelationCan {
            create: false,
            attach: true,
            detach: true,
        },
        table: Table {
            columns: vec![Column {
                name: "name".to_owned(),
                label: "Tên".to_owned(),
                sortable: false,
                searchable: false,
                hide_below: None,
                note: false,
                tile: false,
                kind: ColumnKind::Text {
                    description: None,
                    mono: false,
                    copyable: false,
                    limit: None,
                    lines: None,
                    min_width: None,
                    link: None,
                    editable: None,
                    masked: false,
                    month: false,
                },
            }],
            filters: Vec::new(),
            actions: Vec::new(),
            bulk_actions: Vec::new(),
            header_actions: Vec::new(),
            default_sort: None,
            per_page: None,
            empty_state: None,
            soft_deletes: false,
            csv_export: None,
            csv_import: None,
            reorderable: false,
            advanced_filters: Vec::new(),
            customizable: None,
            tabs: Vec::new(),
            default_tab: None,
            saved_views: None,
            quick_view: false,
            searchable: false,
            search_placeholder: None,
        },
        form: None,
        compact: None,
        preview: None,
    };
    let rel_json = serde_json::to_value(&relation).unwrap();
    assert!(rel_json.get("icon").is_none());
    assert!(rel_json.get("form").is_none());
    assert_eq!(
        rel_json["can"],
        json!({"create": false, "attach": true, "detach": true})
    );
    assert!(errors(&validator(&root, "RelationManager"), &rel_json).is_empty());
    round_trip::<RelationManager>("minimal_relation_manager", &rel_json);
}

#[test]
fn v1_5_types_round_trip_and_omit_unset_optionals() {
    let root = root_schema();

    let minimal_upload = Field {
        name: "document".to_owned(),
        label: "Tài liệu".to_owned(),
        required: false,
        disabled: false,
        disabled_when: None,
        visible_when: None,
        hint: None,
        placeholder: None,
        span: None,
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::FileUpload {
            image: false,
            multiple: false,
            max_files: None,
            max_kb: 2048,
            accept: vec!["application/pdf".to_owned()],
            no_constraints_hint: false,
        },
    };
    let upload_json = serde_json::to_value(&minimal_upload).unwrap();
    for omitted in [
        "required",
        "disabled",
        "hint",
        "placeholder",
        "span",
        "default",
        "image",
        "multiple",
        "max_files",
    ] {
        assert!(
            upload_json.get(omitted).is_none(),
            "minimal FileUploadField should omit {omitted}"
        );
    }
    assert!(errors(&validator(&root, "FileUploadField"), &upload_json).is_empty());
    round_trip::<Field>("minimal_file_upload_field", &upload_json);

    let minimal_img_col = Column {
        name: "image_path".to_owned(),
        label: "Ảnh".to_owned(),
        sortable: false,
        searchable: false,
        hide_below: None,
        note: false,
        tile: false,
        kind: ColumnKind::Image { rounded: None },
    };
    let img_col_json = serde_json::to_value(&minimal_img_col).unwrap();
    for omitted in ["sortable", "searchable", "hide_below", "rounded"] {
        assert!(img_col_json.get(omitted).is_none());
    }
    assert!(errors(&validator(&root, "ImageColumn"), &img_col_json).is_empty());
    round_trip::<Column>("minimal_image_column", &img_col_json);

    let full_img_col = Column {
        name: "avatar".to_owned(),
        label: "Avatar".to_owned(),
        sortable: false,
        searchable: false,
        hide_below: Some(Breakpoint::Md),
        note: false,
        tile: false,
        kind: ColumnKind::Image {
            rounded: Some(ImageRounded::Full),
        },
    };
    let full_img_col_json = serde_json::to_value(&full_img_col).unwrap();
    assert!(errors(&validator(&root, "ImageColumn"), &full_img_col_json).is_empty());
    round_trip::<Column>("full_image_column", &full_img_col_json);

    let minimal_img_entry = Entry {
        name: "image_path".to_owned(),
        label: Some("Ảnh đại diện".to_owned()),
        span: None,
        kind: EntryKind::Image { multiple: false },
    };
    let img_entry_json = serde_json::to_value(&minimal_img_entry).unwrap();
    for omitted in ["multiple", "span"] {
        assert!(img_entry_json.get(omitted).is_none());
    }
    assert!(errors(&validator(&root, "ImageEntry"), &img_entry_json).is_empty());
    round_trip::<Entry>("minimal_image_entry", &img_entry_json);

    let minimal_file = FileItem {
        value: "upload:tok123".to_owned(),
        url: "/admin/_uploads/tok123".to_owned(),
        name: None,
        mime: None,
        size: None,
    };
    let file_json = serde_json::to_value(&minimal_file).unwrap();
    for omitted in ["name", "mime", "size"] {
        assert!(file_json.get(omitted).is_none());
    }
    assert!(errors(&validator(&root, "FileItem"), &file_json).is_empty());
    round_trip::<FileItem>("minimal_file_item", &file_json);

    let zero_byte_file = FileItem {
        value: "docs/empty.txt".to_owned(),
        url: "/admin/_files/docs/1/file".to_owned(),
        name: Some("empty.txt".to_owned()),
        mime: Some("text/plain".to_owned()),
        size: Some(0),
    };
    let zero_file_json = serde_json::to_value(&zero_byte_file).unwrap();
    assert_eq!(zero_file_json["size"], json!(0));
    assert!(errors(&validator(&root, "FileItem"), &zero_file_json).is_empty());
    round_trip::<FileItem>("zero_byte_file_item", &zero_file_json);

    let row_without_media = Row {
        key: "1".to_owned(),
        can: RowCan {
            update: true,
            delete: false,
            ..RowCan::default()
        },
        media: BTreeMap::new(),
        urls: BTreeMap::new(),
        action_urls: BTreeMap::new(),
        notes: BTreeMap::new(),
        tile: None,
        title: None,
        version: None,
        values: serde_json::Map::new(),
    };
    let row_no_media_json = serde_json::to_value(&row_without_media).unwrap();
    assert!(row_no_media_json.get("media").is_none());
    assert!(row_no_media_json.get("_urls").is_none());
    assert!(row_no_media_json.get("_action_urls").is_none());
    assert!(errors(&validator(&root, "Row"), &row_no_media_json).is_empty());
    round_trip::<Row>("row_without_media", &row_no_media_json);

    let row_with_media = Row {
        key: "1".to_owned(),
        can: RowCan {
            update: true,
            delete: false,
            ..RowCan::default()
        },
        media: BTreeMap::from([(
            "image_path".to_owned(),
            "/admin/_files/products/1/image_path".to_owned(),
        )]),
        urls: BTreeMap::new(),
        action_urls: BTreeMap::new(),
        notes: BTreeMap::new(),
        tile: None,
        title: None,
        version: None,
        values: serde_json::Map::from_iter([("name".to_owned(), json!("Bánh kem"))]),
    };
    let row_media_json = serde_json::to_value(&row_with_media).unwrap();
    assert_eq!(
        row_media_json["media"]["image_path"],
        json!("/admin/_files/products/1/image_path")
    );
    assert!(errors(&validator(&root, "Row"), &row_media_json).is_empty());
    round_trip::<Row>("row_with_media", &row_media_json);

    let record_without_files = Record {
        key: "1".to_owned(),
        data: serde_json::Map::new(),
        labels: BTreeMap::new(),
        multi_labels: BTreeMap::new(),
        files: BTreeMap::new(),
        can: RowCan {
            update: true,
            delete: false,
            ..RowCan::default()
        },
        version: None,
    };
    let rec_no_files_json = serde_json::to_value(&record_without_files).unwrap();
    assert!(rec_no_files_json.get("files").is_none());
    assert!(errors(&validator(&root, "Record"), &rec_no_files_json).is_empty());
    round_trip::<Record>("record_without_files", &rec_no_files_json);

    let link_inactive = PanelLink {
        id: "warehouse".to_owned(),
        name: "Bếp & Kho".to_owned(),
        path: "/warehouse".to_owned(),
        current: false,
    };
    let link_json = serde_json::to_value(&link_inactive).unwrap();
    assert!(link_json.get("current").is_none());
    assert!(errors(&validator(&root, "PanelLink"), &link_json).is_empty());
    round_trip::<PanelLink>("panel_link_inactive", &link_json);

    let notif_cfg = NotificationsConfig::default();
    let notif_cfg_json = serde_json::to_value(notif_cfg).unwrap();
    assert_eq!(notif_cfg_json, json!({"unread_count": 0}));
    assert!(errors(&validator(&root, "NotificationsConfig"), &notif_cfg_json).is_empty());
    round_trip::<NotificationsConfig>("notifications_config_default", &notif_cfg_json);

    let notif_item = PanelNotificationItem {
        id: "n-1".to_owned(),
        status: NotificationStatus::Info,
        title: "Thông báo".to_owned(),
        body: None,
        href: None,
        read: false,
        created_at: "2026-12-16T08:00:00+07:00".to_owned(),
    };
    let notif_item_json = serde_json::to_value(&notif_item).unwrap();
    assert!(notif_item_json.get("body").is_none());
    assert!(notif_item_json.get("href").is_none());
    assert_eq!(notif_item_json["read"], json!(false));
    assert!(errors(&validator(&root, "PanelNotificationItem"), &notif_item_json).is_empty());
    round_trip::<PanelNotificationItem>("panel_notification_item", &notif_item_json);

    let empty_notifs = NotificationsListResponse::default();
    let empty_notifs_json = serde_json::to_value(&empty_notifs).unwrap();
    assert_eq!(empty_notifs_json, json!({"unread_count": 0, "items": []}));
    assert!(errors(&validator(&root, "NotificationsListResponse"), &empty_notifs_json).is_empty());
    round_trip::<NotificationsListResponse>("empty_notifications_list", &empty_notifs_json);

    let unread = NotificationsUnreadCount { unread_count: 0 };
    let unread_json = serde_json::to_value(unread).unwrap();
    assert_eq!(unread_json, json!({"unread_count": 0}));
    assert!(errors(&validator(&root, "NotificationsUnreadCount"), &unread_json).is_empty());
    round_trip::<NotificationsUnreadCount>("notifications_unread_count", &unread_json);
}

#[test]
fn v1_7_types_round_trip_and_omit_unset_optionals() {
    let root = root_schema();

    let text_col_no_limit = Column {
        name: "note".to_owned(),
        label: "Ghi chú".to_owned(),
        sortable: false,
        searchable: false,
        hide_below: None,
        note: false,
        tile: false,
        kind: ColumnKind::Text {
            description: None,
            mono: false,
            copyable: false,
            limit: None,
            lines: None,
            min_width: None,
            link: None,
            editable: None,
            masked: false,
            month: false,
        },
    };
    let col_no_limit_json = serde_json::to_value(&text_col_no_limit).unwrap();
    assert!(col_no_limit_json.get("limit").is_none());
    assert!(col_no_limit_json.get("lines").is_none());
    assert!(col_no_limit_json.get("min_width").is_none());
    assert!(col_no_limit_json.get("link").is_none());
    assert!(errors(&validator(&root, "TextColumn"), &col_no_limit_json).is_empty());
    round_trip::<Column>("text_col_no_limit", &col_no_limit_json);

    let text_col_limit = Column {
        name: "note".to_owned(),
        label: "Ghi chú".to_owned(),
        sortable: false,
        searchable: false,
        hide_below: None,
        note: false,
        tile: false,
        kind: ColumnKind::Text {
            description: None,
            mono: false,
            copyable: false,
            limit: Some(40),
            lines: Some(3),
            min_width: Some(280),
            link: None,
            editable: None,
            masked: false,
            month: false,
        },
    };
    let col_limit_json = serde_json::to_value(&text_col_limit).unwrap();
    assert_eq!(col_limit_json["limit"], json!(40));
    assert_eq!(col_limit_json["lines"], json!(3));
    assert_eq!(col_limit_json["min_width"], json!(280));
    assert!(errors(&validator(&root, "TextColumn"), &col_limit_json).is_empty());
    round_trip::<Column>("text_col_limit", &col_limit_json);

    let select_no_default = Filter {
        name: "status".to_owned(),
        label: "Trạng thái".to_owned(),
        kind: FilterKind::Select {
            options: None,
            searchable: false,
            display: None,
            default: None,
        },
    };
    let select_no_default_json = serde_json::to_value(&select_no_default).unwrap();
    assert!(select_no_default_json.get("default").is_none());
    assert!(errors(&validator(&root, "SelectFilter"), &select_no_default_json).is_empty());
    round_trip::<Filter>("select_filter_no_default", &select_no_default_json);

    let select_with_default = Filter {
        name: "status".to_owned(),
        label: "Trạng thái".to_owned(),
        kind: FilterKind::Select {
            options: None,
            searchable: false,
            display: None,
            default: Some("pending".to_owned()),
        },
    };
    let select_with_default_json = serde_json::to_value(&select_with_default).unwrap();
    assert_eq!(select_with_default_json["default"], json!("pending"));
    assert!(errors(&validator(&root, "SelectFilter"), &select_with_default_json).is_empty());
    round_trip::<Filter>("select_filter_with_default", &select_with_default_json);

    let ternary_no_default = Filter {
        name: "paid".to_owned(),
        label: "Thanh toán".to_owned(),
        kind: FilterKind::Ternary {
            true_label: None,
            false_label: None,
            default: None,
        },
    };
    let ternary_no_default_json = serde_json::to_value(&ternary_no_default).unwrap();
    assert!(ternary_no_default_json.get("default").is_none());
    assert!(errors(&validator(&root, "TernaryFilter"), &ternary_no_default_json).is_empty());
    round_trip::<Filter>("ternary_filter_no_default", &ternary_no_default_json);

    let ternary_false = Filter {
        name: "paid".to_owned(),
        label: "Thanh toán".to_owned(),
        kind: FilterKind::Ternary {
            true_label: None,
            false_label: None,
            default: Some(false),
        },
    };
    let ternary_false_json = serde_json::to_value(&ternary_false).unwrap();
    assert_eq!(ternary_false_json["default"], json!(false));
    assert!(errors(&validator(&root, "TernaryFilter"), &ternary_false_json).is_empty());
    round_trip::<Filter>("ternary_filter_false_default", &ternary_false_json);

    // FieldCondition round-trip across all operators and exact scalar types (integer stays integer).
    let raw_conditions = [
        r#"{"field":"on_sale","op":"eq","value":false}"#,
        r#"{"field":"price","op":"neq","value":0}"#,
        r#"{"field":"big_id","op":"eq","value":9007199254740993}"#,
        r#"{"field":"ratio","op":"eq","value":2.5}"#,
        r#"{"field":"status","op":"in","values":["archived","hidden",1,true]}"#,
        r#"{"field":"status","op":"not_in","values":["archived","hidden"]}"#,
        r#"{"field":"note","op":"filled"}"#,
        r#"{"field":"note","op":"blank"}"#,
    ];
    let cond_validator = validator(&root, "FieldCondition");
    for raw in raw_conditions {
        let parsed_val: Value = serde_json::from_str(raw).unwrap();
        assert!(
            errors(&cond_validator, &parsed_val).is_empty(),
            "valid condition failed: {raw}"
        );
        let typed: FieldCondition = serde_json::from_str(raw).unwrap();
        let back_str = serde_json::to_string(&typed).unwrap();
        assert_eq!(back_str, raw, "FieldCondition round-trip altered bytes");
    }
    let built_cond = FieldCondition {
        field: "on_sale".to_owned(),
        op: ConditionOp::Eq,
        value: Some(ConditionValue::Bool(false)),
        values: Vec::new(),
    };
    assert_eq!(
        serde_json::to_string(&built_cond).unwrap(),
        r#"{"field":"on_sale","op":"eq","value":false}"#
    );
    let built_filled = FieldCondition {
        field: "note".to_owned(),
        op: ConditionOp::Filled,
        value: None,
        values: Vec::new(),
    };
    assert_eq!(
        serde_json::to_string(&built_filled).unwrap(),
        r#"{"field":"note","op":"filled"}"#
    );
    for invalid in [json!(null), json!([1]), json!({"a": 1})] {
        assert!(serde_json::from_value::<ConditionValue>(invalid).is_err());
    }

    let minimal_json_field = Field {
        name: "specs".to_owned(),
        label: "Thuộc tính kỹ thuật".to_owned(),
        required: false,
        disabled: false,
        disabled_when: None,
        visible_when: None,
        hint: None,
        placeholder: None,
        span: None,
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::Json { rows: None },
    };
    let json_field_val = serde_json::to_value(&minimal_json_field).unwrap();
    for omitted in [
        "required",
        "disabled",
        "disabled_when",
        "hint",
        "placeholder",
        "span",
        "default",
        "rows",
    ] {
        assert!(
            json_field_val.get(omitted).is_none(),
            "minimal JsonField should omit {omitted}"
        );
    }
    assert!(errors(&validator(&root, "JsonField"), &json_field_val).is_empty());
    round_trip::<Field>("minimal_json_field", &json_field_val);

    let minimal_json_entry = Entry {
        name: "specs".to_owned(),
        label: Some("Thuộc tính kỹ thuật".to_owned()),
        span: None,
        kind: EntryKind::Json { placeholder: None },
    };
    let json_entry_val = serde_json::to_value(&minimal_json_entry).unwrap();
    for omitted in ["span", "placeholder"] {
        assert!(json_entry_val.get(omitted).is_none());
    }
    assert!(errors(&validator(&root, "JsonEntry"), &json_entry_val).is_empty());
    round_trip::<Entry>("minimal_json_entry", &json_entry_val);
}

#[test]
fn v1_8_types_round_trip_omit_optionals_and_reject_invalid_shapes() {
    let root = root_schema();

    let leaf_label = Field {
        name: "label".to_owned(),
        label: "Nhãn".to_owned(),
        required: true,
        disabled: false,
        disabled_when: None,
        visible_when: None,
        hint: None,
        placeholder: None,
        span: None,
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::Text {
            input: None,
            max_length: Some(40),
            mono: false,
            suffix: None,
            vn_format: None,
            phone_e164: false,
            no_character_count: false,
        },
    };

    // Minimal RepeaterField omits every optional flag/key and passes JSON Schema.
    let minimal_repeater = Field {
        name: "items".to_owned(),
        label: "Danh sách".to_owned(),
        required: false,
        disabled: false,
        disabled_when: None,
        visible_when: None,
        hint: None,
        placeholder: None,
        span: None,
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::Repeater(Box::new(RepeaterField {
            fields: vec![leaf_label.clone()],
            add_label: None,
            item_key: None,
            item_label: None,
            lock_field: None,
            reorderable: false,
            collapsible: false,
            cloneable: false,
            min_items: None,
            max_items: None,
            columns: None,
        })),
    };
    let min_rep_val = serde_json::to_value(&minimal_repeater).unwrap();
    for omitted in [
        "required",
        "disabled",
        "disabled_when",
        "visible_when",
        "hint",
        "placeholder",
        "span",
        "default",
        "add_label",
        "item_key",
        "item_label",
        "lock_field",
        "reorderable",
        "collapsible",
        "cloneable",
        "min_items",
        "max_items",
        "columns",
    ] {
        assert!(
            min_rep_val.get(omitted).is_none(),
            "minimal RepeaterField should omit {omitted}"
        );
    }
    assert!(errors(&validator(&root, "RepeaterField"), &min_rep_val).is_empty());
    round_trip::<Field>("minimal_repeater", &min_rep_val);

    // RepeaterField with min_items = 0, visible_when, default, and 2-level nested repeater.
    let nested_repeater = Field {
        name: "values".to_owned(),
        label: "Giá trị".to_owned(),
        required: false,
        disabled: false,
        disabled_when: None,
        visible_when: Some(Box::new(FieldCondition {
            field: "display".to_owned(),
            op: ConditionOp::In,
            value: None,
            values: vec![
                ConditionValue::String("buttons".to_owned()),
                ConditionValue::String("dropdown".to_owned()),
            ],
        })),
        hint: None,
        placeholder: None,
        span: Some(FieldSpan::Full),
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::Repeater(Box::new(RepeaterField {
            fields: vec![leaf_label],
            add_label: Some("Thêm giá trị".to_owned()),
            item_key: Some("code".to_owned()),
            item_label: Some("label".to_owned()),
            lock_field: Some("locked".to_owned()),
            reorderable: true,
            collapsible: false,
            cloneable: false,
            min_items: Some(0),
            max_items: Some(30),
            columns: Some(2),
        })),
    };
    let nested_val = serde_json::to_value(&nested_repeater).unwrap();
    assert_eq!(nested_val["min_items"], json!(0));
    assert!(errors(&validator(&root, "RepeaterField"), &nested_val).is_empty());
    round_trip::<Field>("nested_repeater", &nested_val);

    // Table.reorderable omitted when false, present when true.
    let base_col = Column {
        name: "name".to_owned(),
        label: "Tên".to_owned(),
        sortable: false,
        searchable: false,
        hide_below: None,
        note: false,
        tile: false,
        kind: ColumnKind::Text {
            description: None,
            mono: false,
            copyable: false,
            limit: None,
            lines: None,
            min_width: None,
            link: None,
            editable: None,
            masked: false,
            month: false,
        },
    };
    let plain_table = Table {
        columns: vec![base_col.clone()],
        filters: Vec::new(),
        actions: Vec::new(),
        bulk_actions: Vec::new(),
        header_actions: Vec::new(),
        default_sort: None,
        per_page: None,
        empty_state: None,
        soft_deletes: false,
        csv_export: None,
        csv_import: None,
        reorderable: false,
        advanced_filters: Vec::new(),
        customizable: None,
        tabs: Vec::new(),
        default_tab: None,
        saved_views: None,
        quick_view: false,
        searchable: false,
        search_placeholder: None,
    };
    let plain_table_val = serde_json::to_value(&plain_table).unwrap();
    assert!(plain_table_val.get("reorderable").is_none());
    assert!(errors(&validator(&root, "Table"), &plain_table_val).is_empty());
    round_trip::<Table>("plain_table", &plain_table_val);

    let mut reorder_table = plain_table;
    reorder_table.reorderable = true;
    let reorder_table_val = serde_json::to_value(&reorder_table).unwrap();
    assert_eq!(reorder_table_val["reorderable"], json!(true));
    assert!(errors(&validator(&root, "Table"), &reorder_table_val).is_empty());
    round_trip::<Table>("reorderable_table", &reorder_table_val);

    // ReorderRequest round-trip.
    let reorder_req = ReorderRequest {
        keys: vec!["12".to_owned(), "7".to_owned(), "19".to_owned()],
    };
    let reorder_req_val = serde_json::to_value(&reorder_req).unwrap();
    assert!(errors(&validator(&root, "ReorderRequest"), &reorder_req_val).is_empty());
    round_trip::<ReorderRequest>("reorder_request", &reorder_req_val);

    // ActionResult omits empty fill_form and round-trips populated fill_form byte-for-byte.
    let empty_action_res = ActionResult {
        notification: Notification {
            status: NotificationStatus::Success,
            title: "Đã lưu".to_owned(),
            body: None,
        },
        redirect: None,
        fill_form: serde_json::Map::new(),
    };
    let empty_action_val = serde_json::to_value(&empty_action_res).unwrap();
    assert!(empty_action_val.get("fill_form").is_none());
    assert!(errors(&validator(&root, "ActionResult"), &empty_action_val).is_empty());
    round_trip::<ActionResult>("empty_fill_form_action_result", &empty_action_val);

    let raw_fill_action = r#"{"notification":{"status":"success","title":"Đã điền"},"fill_form":{"big_id":9007199254740993,"option_groups":[{"code":"size","locked":true,"name":"Kích cỡ","values":[{"code":"20cm","label":"20 cm","locked":true}]},{"name":"Mới","values":[]}]}}"#;
    let fill_action_val: Value = serde_json::from_str(raw_fill_action).unwrap();
    assert!(errors(&validator(&root, "ActionResult"), &fill_action_val).is_empty());
    let parsed_fill: ActionResult = serde_json::from_str(raw_fill_action).unwrap();
    assert_eq!(serde_json::to_value(&parsed_fill).unwrap(), fill_action_val);

    // Record and RecordInput with 2-level repeater values, empty arrays, and exact large integers round-trip.
    let raw_record = r#"{"key":"1","data":{"big":9007199254740993,"empty_list":[],"option_groups":[{"code":"size","locked":true,"name":"Kích cỡ","tags":["moi"],"values":[{"code":"s","label":"Nhỏ","locked":true,"price":15000}]},{"name":"Trống","values":[]}],"ratio":2.5,"note":null},"can":{"update":true,"delete":false}}"#;
    let record_val: Value = serde_json::from_str(raw_record).unwrap();
    assert!(errors(&validator(&root, "Record"), &record_val).is_empty());
    round_trip::<Record>("record_with_2_level_repeater", &record_val);
    let record_input_val = record_val["data"].clone();
    assert!(errors(&validator(&root, "RecordInput"), &record_input_val).is_empty());
    round_trip::<RecordInput>("record_input_with_2_level_repeater", &record_input_val);

    // FieldValue accepts empty array, string array, and repeater item array, and rejects bare objects/mixed arrays.
    let fv_validator = validator(&root, "FieldValue");
    for valid in [
        json!(null),
        json!("x"),
        json!(42),
        json!(true),
        json!([]),
        json!(["a", "b"]),
        json!([{"label": "S", "tags": ["a"], "values": []}]),
    ] {
        assert!(errors(&fv_validator, &valid).is_empty(), "FieldValue rejected {valid}");
    }
    for invalid in [
        json!({"a": 1}),
        json!([1, 2]),
        json!([null]),
        json!(["a", {"label": "S"}]),
        json!([{"nested": {"bad": true}}]),
        json!([{"bad": [1, 2]}]),
    ] {
        assert!(
            !errors(&fv_validator, &invalid).is_empty(),
            "FieldValue accepted {invalid}"
        );
    }

    // Required JSON Schema rejection cases for v1.8.
    let one_sub = json!([{"type": "text", "name": "label", "label": "Nhãn"}]);
    let thirty_one_subs: Vec<Value> = (1..=31)
        .map(|i| json!({"type": "text", "name": format!("f_{i}"), "label": format!("F {i}")}))
        .collect();
    let keys_201: Vec<String> = (1..=201).map(|i| i.to_string()).collect();

    let reject_cases: &[(&str, Value, &str)] = &[
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục"}),
            "repeater missing fields",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": []}),
            "repeater empty fields",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": thirty_one_subs}),
            "repeater >30 fields",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "max_items": 0}),
            "repeater max_items 0",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "max_items": 201}),
            "repeater max_items 201",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "min_items": -1}),
            "repeater min_items -1",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "min_items": 201}),
            "repeater min_items 201",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "columns": 0}),
            "repeater columns 0",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "columns": 5}),
            "repeater columns 5",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "reorderable": false}),
            "repeater reorderable false",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "collapsible": false}),
            "repeater collapsible false",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "cloneable": false}),
            "repeater cloneable false",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "placeholder": "Không được có"}),
            "repeater with placeholder",
        ),
        (
            "Table",
            json!({"columns": [{"type": "text", "name": "name", "label": "Tên"}], "reorderable": false}),
            "table reorderable false",
        ),
        (
            "TextField",
            json!({"type": "text", "name": "note", "label": "Ghi chú", "visible_when": {"field": "status", "value": "archived"}}),
            "visible_when missing op on TextField",
        ),
        (
            "RepeaterField",
            json!({"type": "repeater", "name": "items", "label": "Mục", "fields": one_sub, "visible_when": {"field": "status"}}),
            "visible_when missing op on RepeaterField",
        ),
        ("ReorderRequest", json!({"keys": []}), "empty ReorderRequest"),
        (
            "ReorderRequest",
            json!({"keys": ["1", "2", "1"]}),
            "duplicate keys in ReorderRequest",
        ),
        (
            "ReorderRequest",
            json!({"keys": keys_201}),
            "201 keys in ReorderRequest",
        ),
        (
            "ActionResult",
            json!({"notification": {"status": "success", "title": "OK"}, "fill_form": []}),
            "fill_form array",
        ),
        (
            "ActionResult",
            json!({"notification": {"status": "success", "title": "OK"}, "fill_form": "text"}),
            "fill_form string",
        ),
        (
            "ActionResult",
            json!({"notification": {"status": "success", "title": "OK"}, "fill_form": null}),
            "fill_form null",
        ),
        (
            "ActionResult",
            json!({"notification": {"status": "success", "title": "OK"}, "fill_form": {"1bad": "x"}}),
            "fill_form invalid FieldName key",
        ),
        (
            "ActionResult",
            json!({"notification": {"status": "success", "title": "OK"}, "fill_form": {"specs": {"nested": 1}}}),
            "fill_form invalid FieldValue",
        ),
    ];
    for (def, body, why) in reject_cases {
        assert!(
            !errors(&validator(&root, def), body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_9_types_round_trip_omit_optionals_and_reject_invalid_shapes() {
    let root = root_schema();

    // SelectField and MultiSelectField omit options_from_server / depends_on when false / empty,
    // and round-trip when set.
    let plain_select = Field {
        name: "category_id".to_owned(),
        label: "Danh mục".to_owned(),
        required: false,
        disabled: false,
        disabled_when: None,
        visible_when: None,
        hint: None,
        placeholder: None,
        span: None,
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::Select {
            options: None,
            searchable: false,
            options_from_server: false,
            depends_on: Vec::new(),
        },
    };
    let plain_sel_val = serde_json::to_value(&plain_select).unwrap();
    assert!(plain_sel_val.get("options_from_server").is_none());
    assert!(plain_sel_val.get("depends_on").is_none());
    assert!(errors(&validator(&root, "SelectField"), &plain_sel_val).is_empty());
    round_trip::<Field>("plain_select_v19", &plain_sel_val);

    let dep_select = Field {
        name: "show_if_value".to_owned(),
        label: "Hiện khi chọn giá trị".to_owned(),
        required: false,
        disabled: false,
        disabled_when: None,
        visible_when: None,
        hint: None,
        placeholder: None,
        span: None,
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::Select {
            options: None,
            searchable: true,
            options_from_server: true,
            depends_on: vec!["show_if_group".to_owned()],
        },
    };
    let dep_sel_val = serde_json::to_value(&dep_select).unwrap();
    assert_eq!(dep_sel_val["options_from_server"], json!(true));
    assert_eq!(dep_sel_val["depends_on"], json!(["show_if_group"]));
    assert!(errors(&validator(&root, "SelectField"), &dep_sel_val).is_empty());
    round_trip::<Field>("dependent_select_v19", &dep_sel_val);

    let plain_multi = Field {
        name: "tag_ids".to_owned(),
        label: "Thẻ".to_owned(),
        required: false,
        disabled: false,
        disabled_when: None,
        visible_when: None,
        hint: None,
        placeholder: None,
        span: None,
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::MultiSelect {
            options: None,
            searchable: false,
            min_items: None,
            max_items: None,
            options_from_server: false,
            depends_on: Vec::new(),
        },
    };
    let plain_multi_val = serde_json::to_value(&plain_multi).unwrap();
    assert!(plain_multi_val.get("options_from_server").is_none());
    assert!(plain_multi_val.get("depends_on").is_none());
    assert!(errors(&validator(&root, "MultiSelectField"), &plain_multi_val).is_empty());
    round_trip::<Field>("plain_multi_select_v19", &plain_multi_val);

    let dep_multi = Field {
        name: "allowed_values".to_owned(),
        label: "Giá trị cho phép".to_owned(),
        required: false,
        disabled: false,
        disabled_when: None,
        visible_when: None,
        hint: None,
        placeholder: None,
        span: None,
        default: None,
        keep_on_create_another: false,
        kind: FieldKind::MultiSelect {
            options: None,
            searchable: true,
            min_items: Some(1),
            max_items: Some(5),
            options_from_server: true,
            depends_on: vec!["show_if_group".to_owned(), "display".to_owned()],
        },
    };
    let dep_multi_val = serde_json::to_value(&dep_multi).unwrap();
    assert_eq!(dep_multi_val["options_from_server"], json!(true));
    assert_eq!(dep_multi_val["depends_on"], json!(["show_if_group", "display"]));
    assert!(errors(&validator(&root, "MultiSelectField"), &dep_multi_val).is_empty());
    round_trip::<Field>("dependent_multi_select_v19", &dep_multi_val);

    // OptionsRequest minimal and populated round-trips.
    let minimal_opt_req = OptionsRequest::default();
    let min_opt_val = serde_json::to_value(&minimal_opt_req).unwrap();
    assert_eq!(min_opt_val, json!({"form": {}}));
    assert!(errors(&validator(&root, "OptionsRequest"), &min_opt_val).is_empty());
    round_trip::<OptionsRequest>("minimal_options_request", &min_opt_val);

    let full_opt_req = OptionsRequest {
        record: Some("1".to_owned()),
        action: Some("assign-variant".to_owned()),
        form: serde_json::Map::from_iter([
            ("name".to_owned(), json!("Bánh kem dâu")),
            ("big_id".to_owned(), json!(9007199254740993_u64)),
        ]),
        item: Some(serde_json::Map::new()),
        item_index: vec![2, 0],
        q: Some("dâu".to_owned()),
    };
    let full_opt_val = serde_json::to_value(&full_opt_req).unwrap();
    assert_eq!(full_opt_val["item"], json!({}));
    assert_eq!(full_opt_val["item_index"], json!([2, 0]));
    assert!(errors(&validator(&root, "OptionsRequest"), &full_opt_val).is_empty());
    round_trip::<OptionsRequest>("full_options_request", &full_opt_val);

    // Options now accepts 51..=200 choices (POST _options cap).
    let opts_51 = Options {
        data: (1..=51)
            .map(|i| Choice {
                value: i.to_string(),
                label: format!("Lựa chọn {i}"),
            })
            .collect(),
    };
    let opts_51_val = serde_json::to_value(&opts_51).unwrap();
    assert!(
        errors(&validator(&root, "Options"), &opts_51_val).is_empty(),
        "Options must accept 51 choices under v1.9"
    );
    round_trip::<Options>("options_51_choices", &opts_51_val);

    let opts_200 = json!({"data": vec![json!({"value": "1", "label": "a"}); 200]});
    assert!(
        errors(&validator(&root, "Options"), &opts_200).is_empty(),
        "Options must accept 200 choices under v1.9"
    );

    // TextColumn.link and TextEntry.link omit when None and round-trip for page and download.
    for (link, wire) in [(TextLink::Page, "page"), (TextLink::Download, "download")] {
        let col = Column {
            name: "code".to_owned(),
            label: "Mã đơn".to_owned(),
            sortable: false,
            searchable: false,
            hide_below: None,
            note: false,
            tile: false,
            kind: ColumnKind::Text {
                description: None,
                mono: true,
                copyable: false,
                limit: None,
                lines: None,
                min_width: None,
                link: Some(link),
                editable: None,
                masked: false,
                month: false,
            },
        };
        let col_val = serde_json::to_value(&col).unwrap();
        assert_eq!(col_val["link"], json!(wire));
        assert!(errors(&validator(&root, "TextColumn"), &col_val).is_empty());
        round_trip::<Column>("text_column_link", &col_val);

        let entry = Entry {
            name: "original_image".to_owned(),
            label: Some("Ảnh gốc".to_owned()),
            span: None,
            kind: EntryKind::Text {
                mono: false,
                copyable: false,
                placeholder: None,
                link: Some(link),
            },
        };
        let entry_val = serde_json::to_value(&entry).unwrap();
        assert_eq!(entry_val["link"], json!(wire));
        assert!(errors(&validator(&root, "TextEntry"), &entry_val).is_empty());
        round_trip::<Entry>("text_entry_link", &entry_val);
    }

    let plain_entry = Entry {
        name: "name".to_owned(),
        label: Some("Tên".to_owned()),
        span: None,
        kind: EntryKind::Text {
            mono: false,
            copyable: false,
            placeholder: None,
            link: None,
        },
    };
    let plain_entry_val = serde_json::to_value(&plain_entry).unwrap();
    assert!(plain_entry_val.get("link").is_none());
    assert!(errors(&validator(&root, "TextEntry"), &plain_entry_val).is_empty());
    round_trip::<Entry>("plain_text_entry_v19", &plain_entry_val);

    // Row._urls and InfolistRecord._urls omit when empty and accept valid safe relative URLs (including "/" and 2048 chars).
    let max_url = format!("/{}", "a".repeat(2047));
    assert_eq!(max_url.len(), 2048);
    let row_with_urls = Row {
        key: "1".to_owned(),
        can: RowCan {
            view: true,
            update: true,
            delete: false,
            ..RowCan::default()
        },
        media: BTreeMap::new(),
        urls: BTreeMap::from([
            ("code".to_owned(), "/admin/orders/1".to_owned()),
            ("root".to_owned(), "/".to_owned()),
            ("long_url".to_owned(), max_url.clone()),
        ]),
        action_urls: BTreeMap::new(),
        notes: BTreeMap::new(),
        tile: None,
        title: None,
        version: None,
        values: serde_json::Map::from_iter([("code".to_owned(), json!("10482"))]),
    };
    let row_urls_val = serde_json::to_value(&row_with_urls).unwrap();
    assert_eq!(row_urls_val["_urls"]["code"], json!("/admin/orders/1"));
    assert!(errors(&validator(&root, "Row"), &row_urls_val).is_empty());
    round_trip::<Row>("row_with_urls", &row_urls_val);

    let info_no_urls = InfolistRecord {
        key: "1".to_owned(),
        data: serde_json::Map::from_iter([("name".to_owned(), json!("Bánh"))]),
        urls: BTreeMap::new(),
        can: RowCan {
            view: true,
            update: false,
            delete: false,
            ..RowCan::default()
        },
        version: None,
        title: None,
        actions: Vec::new(),
        props: BTreeMap::new(),
        app_sections: BTreeMap::new(),
        tile: None,
        subtitle: None,
        notes: BTreeMap::new(),
        colors: BTreeMap::new(),
        sections: BTreeMap::new(),
    };
    let info_no_urls_val = serde_json::to_value(&info_no_urls).unwrap();
    assert!(info_no_urls_val.get("_urls").is_none());
    assert!(errors(&validator(&root, "InfolistRecord"), &info_no_urls_val).is_empty());
    round_trip::<InfolistRecord>("infolist_record_without_urls", &info_no_urls_val);

    let info_with_urls = InfolistRecord {
        key: "1".to_owned(),
        data: serde_json::Map::from_iter([("original_image".to_owned(), json!("banh.jpg"))]),
        urls: BTreeMap::from([
            (
                "original_image".to_owned(),
                "/admin/_files/products/1/image_path".to_owned(),
            ),
            ("customer.name".to_owned(), max_url),
        ]),
        can: RowCan {
            view: true,
            update: true,
            delete: false,
            ..RowCan::default()
        },
        version: None,
        title: None,
        actions: Vec::new(),
        props: BTreeMap::new(),
        app_sections: BTreeMap::new(),
        tile: None,
        subtitle: None,
        notes: BTreeMap::new(),
        colors: BTreeMap::new(),
        sections: BTreeMap::new(),
    };
    let info_urls_val = serde_json::to_value(&info_with_urls).unwrap();
    assert!(errors(&validator(&root, "InfolistRecord"), &info_urls_val).is_empty());
    round_trip::<InfolistRecord>("infolist_record_with_urls", &info_urls_val);

    // Required JSON Schema rejection cases for v1.9.
    let deps_11: Vec<String> = (1..=11).map(|i| format!("f_{i}")).collect();
    let q_101 = "a".repeat(101);
    let url_2049 = format!("/{}", "a".repeat(2048));
    let mut reject_cases: Vec<(&str, Value, &str)> = vec![
        (
            "SelectField",
            json!({"type": "select", "name": "v", "label": "V", "options_from_server": false}),
            "SelectField options_from_server false",
        ),
        (
            "SelectField",
            json!({"type": "select", "name": "v", "label": "V", "options_from_server": true, "depends_on": []}),
            "SelectField empty depends_on",
        ),
        (
            "SelectField",
            json!({"type": "select", "name": "v", "label": "V", "options_from_server": true, "depends_on": deps_11}),
            "SelectField 11 depends_on items",
        ),
        (
            "SelectField",
            json!({"type": "select", "name": "v", "label": "V", "options_from_server": true, "depends_on": ["a", "a"]}),
            "SelectField duplicate depends_on",
        ),
        (
            "MultiSelectField",
            json!({"type": "multi_select", "name": "v", "label": "V", "options_from_server": false}),
            "MultiSelectField options_from_server false",
        ),
        (
            "MultiSelectField",
            json!({"type": "multi_select", "name": "v", "label": "V", "options_from_server": true, "depends_on": []}),
            "MultiSelectField empty depends_on",
        ),
        (
            "MultiSelectField",
            json!({"type": "multi_select", "name": "v", "label": "V", "options_from_server": true, "depends_on": deps_11}),
            "MultiSelectField 11 depends_on items",
        ),
        ("OptionsRequest", json!({"q": "dâu"}), "OptionsRequest missing form"),
        ("OptionsRequest", json!({"form": []}), "OptionsRequest non-object form"),
        (
            "OptionsRequest",
            json!({"form": {}, "item_index": []}),
            "OptionsRequest empty item_index",
        ),
        (
            "OptionsRequest",
            json!({"form": {}, "item_index": [0, 1, 2]}),
            "OptionsRequest 3 item_index elements",
        ),
        (
            "OptionsRequest",
            json!({"form": {}, "item_index": [-1]}),
            "OptionsRequest negative item_index",
        ),
        (
            "OptionsRequest",
            json!({"form": {}, "q": q_101}),
            "OptionsRequest q > 100 chars",
        ),
        (
            "OptionsRequest",
            json!({"form": {}, "extra": true}),
            "OptionsRequest unknown property",
        ),
        (
            "Options",
            json!({"data": vec![json!({"value": "1", "label": "a"}); 201]}),
            "Options > 200 choices",
        ),
        (
            "TextColumn",
            json!({"type": "text", "name": "code", "label": "Mã", "link": "other"}),
            "TextColumn link other",
        ),
        (
            "TextEntry",
            json!({"type": "text", "name": "code", "label": "Mã", "link": "other"}),
            "TextEntry link other",
        ),
        (
            "Row",
            json!({"_key": "1", "_can": {"update": true, "delete": false}, "_urls": {"1bad": "/ok"}}),
            "Row _urls invalid FieldName key",
        ),
        (
            "InfolistRecord",
            json!({"key": "1", "data": {}, "_urls": {"1bad": "/ok"}, "can": {"update": true, "delete": false}}),
            "InfolistRecord _urls invalid FieldName key",
        ),
    ];

    for (bad_url, why) in [
        ("javascript:alert(1)", "javascript scheme"),
        ("//evil.example", "protocol-relative URL"),
        ("/a\\b", "backslash in URL"),
        ("/a b", "space in URL"),
        ("https://user:pass@x", "external URL with user info"),
        ("", "empty URL"),
        ("/a\tb", "tab in URL"),
        ("/a\nb", "newline in URL"),
        ("/a\u{0000}b", "null control char in URL"),
        ("/a\u{007f}b", "DEL control char in URL"),
        (url_2049.as_str(), "URL > 2048 chars"),
    ] {
        reject_cases.push((
            "Row",
            json!({"_key": "1", "_can": {"update": true, "delete": false}, "_urls": {"code": bad_url}}),
            why,
        ));
        reject_cases.push((
            "InfolistRecord",
            json!({"key": "1", "data": {}, "_urls": {"code": bad_url}, "can": {"update": true, "delete": false}}),
            why,
        ));
    }

    for (def, body, why) in reject_cases {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_10_types_round_trip_omit_optionals_and_reject_invalid_shapes() {
    let root = root_schema();

    // Brand omits chrome_color when None and round-trips when set.
    let plain_brand = Brand {
        name: "Tiệm bánh Lá".to_owned(),
        logo_url: None,
        color: Some("#0f766e".to_owned()),
        chrome_color: None,
        login_scene: false,
        login_hero: None,
        login_footer: None,
    };
    let plain_brand_val = serde_json::to_value(&plain_brand).unwrap();
    assert!(plain_brand_val.get("chrome_color").is_none());
    assert!(errors(&validator(&root, "Brand"), &plain_brand_val).is_empty());
    round_trip::<Brand>("brand_without_chrome_color", &plain_brand_val);

    let chrome_brand = Brand {
        name: "Bếp & Kho".to_owned(),
        logo_url: None,
        color: Some("#0f766e".to_owned()),
        chrome_color: Some("#134e4a".to_owned()),
        login_scene: false,
        login_hero: None,
        login_footer: None,
    };
    let chrome_brand_val = serde_json::to_value(&chrome_brand).unwrap();
    assert_eq!(chrome_brand_val["chrome_color"], json!("#134e4a"));
    assert!(errors(&validator(&root, "Brand"), &chrome_brand_val).is_empty());
    round_trip::<Brand>("brand_with_chrome_color", &chrome_brand_val);

    // CustomAction omits link/url/new_tab when unset and round-trips link actions via CustomAction and RowAction.
    let plain_action = CustomAction {
        name: "confirm-order".to_owned(),
        label: "Xác nhận".to_owned(),
        icon: Some(Icon::Check),
        color: Some(Color::Success),
        confirm: None,
        fields: Vec::new(),
        link: false,
        url: None,
        new_tab: false,
        external: false,
    };
    let plain_action_val = serde_json::to_value(&plain_action).unwrap();
    assert!(plain_action_val.get("link").is_none());
    assert!(plain_action_val.get("url").is_none());
    assert!(plain_action_val.get("new_tab").is_none());
    assert!(errors(&validator(&root, "CustomAction"), &plain_action_val).is_empty());
    round_trip::<CustomAction>("plain_custom_action_v110", &plain_action_val);

    let header_link_action = CustomAction {
        name: "view-category".to_owned(),
        label: "Xem danh mục".to_owned(),
        icon: Some(Icon::Tag),
        color: None,
        confirm: None,
        fields: Vec::new(),
        link: true,
        url: Some("/admin/categories/1/edit".to_owned()),
        new_tab: false,
        external: false,
    };
    let header_link_val = serde_json::to_value(&header_link_action).unwrap();
    assert_eq!(header_link_val["link"], json!(true));
    assert_eq!(header_link_val["url"], json!("/admin/categories/1/edit"));
    assert!(header_link_val.get("new_tab").is_none());
    assert!(errors(&validator(&root, "CustomAction"), &header_link_val).is_empty());
    round_trip::<CustomAction>("header_link_custom_action", &header_link_val);

    let row_link_action = RowAction::Custom(CustomAction {
        name: "view-customer".to_owned(),
        label: "Xem khách hàng".to_owned(),
        icon: Some(Icon::User),
        color: None,
        confirm: None,
        fields: Vec::new(),
        link: true,
        url: None,
        new_tab: true,
        external: false,
    });
    let row_link_val = serde_json::to_value(&row_link_action).unwrap();
    assert_eq!(row_link_val["link"], json!(true));
    assert_eq!(row_link_val["new_tab"], json!(true));
    assert!(row_link_val.get("url").is_none());
    assert!(errors(&validator(&root, "RowAction"), &row_link_val).is_empty());
    round_trip::<RowAction>("row_link_action", &row_link_val);

    // Row._action_urls omits when empty and accepts valid slug -> safe relative URLs (including "/" and 2048 chars).
    let max_url = format!("/{}", "a".repeat(2047));
    assert_eq!(max_url.len(), 2048);
    let row_with_action_urls = Row {
        key: "1".to_owned(),
        can: RowCan {
            view: true,
            update: true,
            delete: false,
            actions: BTreeMap::from([("view-customer".to_owned(), true)]),
            ..RowCan::default()
        },
        media: BTreeMap::new(),
        urls: BTreeMap::new(),
        action_urls: BTreeMap::from([
            ("view-customer".to_owned(), "/admin/customers/1".to_owned()),
            ("root".to_owned(), "/".to_owned()),
            ("long-link".to_owned(), max_url.clone()),
        ]),
        notes: BTreeMap::new(),
        tile: None,
        title: None,
        version: None,
        values: serde_json::Map::from_iter([("code".to_owned(), json!("10482"))]),
    };
    let row_action_urls_val = serde_json::to_value(&row_with_action_urls).unwrap();
    assert_eq!(
        row_action_urls_val["_action_urls"]["view-customer"],
        json!("/admin/customers/1")
    );
    assert!(errors(&validator(&root, "Row"), &row_action_urls_val).is_empty());
    round_trip::<Row>("row_with_action_urls", &row_action_urls_val);

    // EmptyState omits action when None and round-trips EmptyStateAction (including 60-char label and 2048-char URL).
    let plain_empty = EmptyState {
        title: "Chưa có dữ liệu".to_owned(),
        description: None,
        action: None,
    };
    let plain_empty_val = serde_json::to_value(&plain_empty).unwrap();
    assert!(plain_empty_val.get("action").is_none());
    assert!(errors(&validator(&root, "EmptyState"), &plain_empty_val).is_empty());
    round_trip::<EmptyState>("plain_empty_state", &plain_empty_val);

    let empty_with_action = EmptyState {
        title: "Sản phẩm chưa có nhãn".to_owned(),
        description: Some("Gắn nhãn để lọc sản phẩm nhanh hơn.".to_owned()),
        action: Some(EmptyStateAction {
            label: "a".repeat(60),
            url: max_url,
        }),
    };
    let empty_action_val = serde_json::to_value(&empty_with_action).unwrap();
    assert!(errors(&validator(&root, "EmptyState"), &empty_action_val).is_empty());
    round_trip::<EmptyState>("empty_state_with_action", &empty_action_val);

    // Required JSON Schema rejection cases for v1.10.
    let label_61 = "a".repeat(61);
    let url_2049 = format!("/{}", "a".repeat(2048));
    let mut reject_cases: Vec<(&str, Value, &str)> = vec![
        (
            "Brand",
            json!({"name": "Shop", "chrome_color": "#12345"}),
            "chrome_color 5 hex digits",
        ),
        (
            "Brand",
            json!({"name": "Shop", "chrome_color": "blue"}),
            "chrome_color named color",
        ),
        (
            "Brand",
            json!({"name": "Shop", "chrome_color": "#12345g"}),
            "chrome_color invalid hex char",
        ),
        (
            "Brand",
            json!({"name": "Shop", "chrome_color": "#1234567"}),
            "chrome_color 7 hex digits",
        ),
        (
            "CustomAction",
            json!({"type": "custom", "name": "go", "label": "Đi", "link": false}),
            "CustomAction link false",
        ),
        (
            "CustomAction",
            json!({"type": "custom", "name": "go", "label": "Đi", "new_tab": false}),
            "CustomAction new_tab false",
        ),
        (
            "CustomAction",
            json!({"type": "custom", "name": "go", "label": "Đi", "link": true, "new_tab": false}),
            "CustomAction link true with new_tab false",
        ),
        (
            "CustomAction",
            json!({
                "type": "custom",
                "name": "go",
                "label": "Đi",
                "link": true,
                "fields": [{"type": "text", "name": "note", "label": "Ghi chú"}]
            }),
            "CustomAction link with fields",
        ),
        (
            "CustomAction",
            json!({
                "type": "custom",
                "name": "go",
                "label": "Đi",
                "link": true,
                "confirm": {"kind": "confirm", "title": "Xác nhận?"}
            }),
            "CustomAction link with confirm",
        ),
        (
            "CustomAction",
            json!({"type": "custom", "name": "go", "label": "Đi", "url": "/admin/tags"}),
            "CustomAction url without link",
        ),
        (
            "CustomAction",
            json!({"type": "custom", "name": "go", "label": "Đi", "new_tab": true}),
            "CustomAction new_tab without link",
        ),
        (
            "Row",
            json!({"_key": "1", "_can": {"update": true, "delete": false}, "_action_urls": {"Bad_Slug": "/admin/x"}}),
            "Row _action_urls invalid Slug key",
        ),
        (
            "Row",
            json!({"_key": "1", "_can": {"update": true, "delete": false}, "_action_urls": {"-bad": "/admin/x"}}),
            "Row _action_urls leading hyphen key",
        ),
        (
            "EmptyStateAction",
            json!({"url": "/admin/tags"}),
            "EmptyStateAction missing label",
        ),
        (
            "EmptyStateAction",
            json!({"label": "", "url": "/admin/tags"}),
            "EmptyStateAction empty label",
        ),
        (
            "EmptyStateAction",
            json!({"label": label_61, "url": "/admin/tags"}),
            "EmptyStateAction label 61 chars",
        ),
        (
            "EmptyStateAction",
            json!({"label": "Xem danh sách nhãn"}),
            "EmptyStateAction missing url",
        ),
        (
            "EmptyStateAction",
            json!({"label": "Xem danh sách nhãn", "url": "/admin/tags", "new_tab": true}),
            "EmptyStateAction unknown property",
        ),
    ];

    for (bad_url, why) in [
        ("javascript:alert(1)", "javascript scheme"),
        ("//evil.example", "protocol-relative URL"),
        ("/a\\b", "backslash in URL"),
        ("/a b", "space in URL"),
        ("http://x", "absolute http URL"),
        ("", "empty URL"),
        ("/a\tb", "tab in URL"),
        ("/a\nb", "newline in URL"),
        ("/a\u{0000}b", "null control char in URL"),
        ("/a\u{007f}b", "DEL control char in URL"),
        (url_2049.as_str(), "URL > 2048 chars"),
    ] {
        reject_cases.push((
            "CustomAction",
            json!({"type": "custom", "name": "go", "label": "Đi", "link": true, "url": bad_url}),
            why,
        ));
        reject_cases.push((
            "Row",
            json!({"_key": "1", "_can": {"update": true, "delete": false}, "_action_urls": {"view-customer": bad_url}}),
            why,
        ));
        reject_cases.push(("EmptyStateAction", json!({"label": "Xem", "url": bad_url}), why));
    }

    for (def, body, why) in reject_cases {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_11_brand_login_scene_round_trips_omits_false_and_rejects_invalid_shapes() {
    let root = root_schema();

    let plain_brand = Brand {
        name: "Tiệm bánh Lá".to_owned(),
        logo_url: Some("/images/logo.svg".to_owned()),
        color: None,
        chrome_color: None,
        login_scene: false,
        login_hero: None,
        login_footer: None,
    };
    let plain_val = serde_json::to_value(&plain_brand).unwrap();
    assert!(plain_val.get("login_scene").is_none());
    assert!(errors(&validator(&root, "Brand"), &plain_val).is_empty());
    round_trip::<Brand>("brand_without_login_scene", &plain_val);

    let scene_brand = Brand {
        name: "Tiệm bánh Lá".to_owned(),
        logo_url: Some("/images/logo.svg".to_owned()),
        color: None,
        chrome_color: None,
        login_scene: true,
        login_hero: None,
        login_footer: None,
    };
    let scene_val = serde_json::to_value(&scene_brand).unwrap();
    assert_eq!(scene_val["login_scene"], json!(true));
    assert!(errors(&validator(&root, "Brand"), &scene_val).is_empty());
    round_trip::<Brand>("brand_with_login_scene", &scene_val);

    let boot_fixture = read_json(&schema_dir().join("fixtures/boot.shop-login-scene.json"));
    assert_eq!(boot_fixture["panel"]["brand"]["logo_url"], json!("/images/logo.svg"));
    assert_eq!(boot_fixture["panel"]["brand"]["login_scene"], json!(true));
    assert!(errors(&validator(&root, "Boot"), &boot_fixture).is_empty());
    round_trip::<Boot>("boot.shop-login-scene", &boot_fixture);

    for (body, why) in [
        (json!({"name": "Shop", "login_scene": false}), "login_scene false"),
        (json!({"name": "Shop", "login_scene": "true"}), "login_scene string"),
        (json!({"name": "Shop", "login_scene": null}), "login_scene null"),
    ] {
        assert!(
            !errors(&validator(&root, "Brand"), &body).is_empty(),
            "expected $defs/Brand to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_12_cluster_round_trips_omits_optionals_and_rejects_invalid_shapes() {
    let root = root_schema();

    let minimal_cluster = ClusterNav {
        slug: "cai-dat".to_owned(),
        label: "Cài đặt".to_owned(),
        icon: None,
        sections: vec![ClusterSection {
            label: None,
            items: vec![NavItem {
                label: "Nhãn".to_owned(),
                page: "tags".to_owned(),
                icon: None,
                badge: None,
                badge_color: None,
            }],
        }],
        layout: None,
    };
    let minimal_val = serde_json::to_value(&minimal_cluster).unwrap();
    assert!(minimal_val.get("icon").is_none());
    assert!(minimal_val["sections"][0].get("label").is_none());
    assert!(errors(&validator(&root, "ClusterNav"), &minimal_val).is_empty());
    round_trip::<ClusterNav>("cluster_minimal", &minimal_val);

    let full_cluster = ClusterNav {
        slug: "cai-dat".to_owned(),
        label: "Cài đặt".to_owned(),
        icon: Some(Icon::Gear),
        sections: vec![
            ClusterSection {
                label: Some("Phân loại".to_owned()),
                items: vec![NavItem {
                    label: "Nhãn".to_owned(),
                    page: "tags".to_owned(),
                    icon: Some(Icon::Tag),
                    badge: Some(3),
                    badge_color: None,
                }],
            },
            ClusterSection {
                label: Some("Cửa hàng".to_owned()),
                items: vec![NavItem {
                    label: "Nhân viên".to_owned(),
                    page: "staff".to_owned(),
                    icon: Some(Icon::Users),
                    badge: None,
                    badge_color: None,
                }],
            },
        ],
        layout: None,
    };
    let full_val = serde_json::to_value(&full_cluster).unwrap();
    assert_eq!(full_val["icon"], json!("gear"));
    assert_eq!(full_val["sections"][0]["label"], json!("Phân loại"));
    assert!(errors(&validator(&root, "ClusterNav"), &full_val).is_empty());
    round_trip::<ClusterNav>("cluster_full", &full_val);

    let page_without_cluster = Page {
        schema: SCHEMA_VERSION,
        panel: PanelInfo {
            id: "admin".to_owned(),
            path: "/admin".to_owned(),
            brand: Brand {
                name: "Tiệm bánh Lá".to_owned(),
                logo_url: None,
                color: None,
                chrome_color: None,
                login_scene: false,
                login_hero: None,
                login_footer: None,
            },
            appearance: None,
            locale: Locale::Vi,
            timezone: "Asia/Ho_Chi_Minh".to_owned(),
            area: None,
            environment_label: None,
            has_profile: false,
            compact_topbar: false,
            hide_staff_badge: false,
            single_locale: false,
            flush_tabs: false,
            empty_entry_text: None,
            context_picker: None,
        },
        navigation: vec![],
        page: PageMeta {
            kind: PageKind::Dashboard,
            title: "Tổng quan".to_owned(),
            resource: None,
            record_key: None,
            can: Can {
                create: false,
                update: false,
                delete: false,
            },
            trashed: false,
            layout: None,
        },
        table: None,
        form: None,
        infolist: None,
        actions: vec![],
        widgets: vec![],
        relations: vec![],
        app_sections: vec![],
        relation_counts: false,
        global_search: None,
        panels: vec![],
        notifications: None,
        profile: None,
        cluster: None,
        description: None,
        blocks: vec![],
        period: None,
        list_kpis: None,
        redirect: None,
    };
    let page_no_cluster_val = serde_json::to_value(&page_without_cluster).unwrap();
    assert!(page_no_cluster_val.get("cluster").is_none());
    assert!(errors(&validator(&root, "Page"), &page_no_cluster_val).is_empty());
    round_trip::<Page>("page_without_cluster", &page_no_cluster_val);

    let cluster_root_page = Page {
        page: PageMeta {
            kind: PageKind::Cluster,
            title: "Cài đặt".to_owned(),
            resource: None,
            record_key: None,
            can: Can {
                create: false,
                update: false,
                delete: false,
            },
            trashed: false,
            layout: None,
        },
        cluster: Some(full_cluster),
        ..page_without_cluster
    };
    let cluster_root_val = serde_json::to_value(&cluster_root_page).unwrap();
    assert_eq!(cluster_root_val["page"]["kind"], json!("cluster"));
    assert_eq!(cluster_root_val["cluster"]["slug"], json!("cai-dat"));
    assert!(errors(&validator(&root, "Page"), &cluster_root_val).is_empty());
    round_trip::<Page>("page_cluster_root", &cluster_root_val);

    let categories_fixture = read_json(&schema_dir().join("fixtures/page.shop-categories-list-in-cluster.json"));
    assert_eq!(categories_fixture["page"]["kind"], json!("list"));
    assert_eq!(categories_fixture["page"]["resource"]["slug"], json!("categories"));
    assert_eq!(categories_fixture["cluster"]["slug"], json!("cai-dat"));
    assert_eq!(categories_fixture["cluster"]["sections"].as_array().unwrap().len(), 2);
    assert!(errors(&validator(&root, "Page"), &categories_fixture).is_empty());
    round_trip::<Page>("page.shop-categories-list-in-cluster", &categories_fixture);

    let root_fixture = read_json(&schema_dir().join("fixtures/page.shop-cluster-root.json"));
    assert_eq!(root_fixture["page"]["kind"], json!("cluster"));
    assert!(root_fixture.get("table").is_none());
    assert!(root_fixture.get("form").is_none());
    assert_eq!(root_fixture["cluster"]["slug"], json!("cai-dat"));
    assert!(errors(&validator(&root, "Page"), &root_fixture).is_empty());
    round_trip::<Page>("page.shop-cluster-root", &root_fixture);

    let valid_item = json!({"label": "Nhãn", "page": "tags", "icon": "tag"});
    let valid_section = json!({"label": "Phân loại", "items": [valid_item]});
    for (def, body, why) in [
        (
            "ClusterNav",
            json!({"slug": "cai-dat", "label": "Cài đặt"}),
            "ClusterNav missing sections",
        ),
        (
            "ClusterNav",
            json!({"slug": "cai-dat", "label": "Cài đặt", "sections": []}),
            "ClusterNav empty sections",
        ),
        (
            "ClusterNav",
            json!({"slug": "cai-dat", "label": "Cài đặt", "sections": [{"label": "Phân loại", "items": []}]}),
            "ClusterNav with empty ClusterSection.items",
        ),
        (
            "ClusterSection",
            json!({"label": "Phân loại", "items": []}),
            "ClusterSection empty items",
        ),
        (
            "ClusterSection",
            json!({"label": "", "items": [{"label": "Nhãn", "page": "tags"}]}),
            "ClusterSection empty label",
        ),
        (
            "ClusterSection",
            json!({"items": [{"label": "Nhãn", "page": "tags"}], "extra": true}),
            "ClusterSection unknown key",
        ),
        (
            "ClusterNav",
            json!({"slug": "Cai_Dat", "label": "Cài đặt", "sections": [valid_section]}),
            "ClusterNav.slug with uppercase and underscore",
        ),
        (
            "ClusterNav",
            json!({"slug": "-cai-dat", "label": "Cài đặt", "sections": [valid_section]}),
            "ClusterNav.slug starting with hyphen",
        ),
        (
            "ClusterNav",
            json!({"slug": "", "label": "Cài đặt", "sections": [valid_section]}),
            "ClusterNav.slug empty",
        ),
        (
            "ClusterNav",
            json!({"slug": "a".repeat(65), "label": "Cài đặt", "sections": [valid_section]}),
            "ClusterNav.slug exceeding maxLength 64",
        ),
        (
            "ClusterNav",
            json!({"slug": "cai-dat", "label": "", "sections": [valid_section]}),
            "ClusterNav empty label",
        ),
        (
            "ClusterNav",
            json!({"slug": "cai-dat", "label": "Cài đặt", "icon": "not-an-icon", "sections": [valid_section]}),
            "ClusterNav unknown icon",
        ),
        (
            "ClusterNav",
            json!({"slug": "cai-dat", "label": "Cài đặt", "sections": [valid_section], "extra": true}),
            "ClusterNav unknown key",
        ),
        (
            "PageMeta",
            json!({"kind": "unknown", "title": "X", "can": {"create": false, "update": false, "delete": false}}),
            "PageMeta unknown kind",
        ),
    ] {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_13_compact_topbar_login_hero_and_context_picker_round_trip_and_reject_invalid_shapes() {
    let root = root_schema();

    let min_hero = LoginHero {
        image_url: "/images/hero.svg".to_owned(),
        label: None,
        title: None,
        text: None,
    };
    let min_hero_val = serde_json::to_value(&min_hero).unwrap();
    assert!(min_hero_val.get("label").is_none());
    assert!(min_hero_val.get("title").is_none());
    assert!(min_hero_val.get("text").is_none());
    assert!(errors(&validator(&root, "LoginHero"), &min_hero_val).is_empty());
    round_trip::<LoginHero>("login_hero_minimal", &min_hero_val);

    let full_hero = LoginHero {
        image_url: "/images/shop-login-hero.svg".to_owned(),
        label: Some("Không gian cửa hàng".to_owned()),
        title: Some("Quản lý đơn hàng và hàng hoá tại một nơi.".to_owned()),
        text: Some("Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng.".to_owned()),
    };
    let full_hero_val = serde_json::to_value(&full_hero).unwrap();
    assert!(errors(&validator(&root, "LoginHero"), &full_hero_val).is_empty());
    round_trip::<LoginHero>("login_hero_full", &full_hero_val);

    let picker = ContextPickerRef {
        label: "Cửa hàng làm việc".to_owned(),
        endpoint: "/shop/working-store".to_owned(),
    };
    let picker_val = serde_json::to_value(&picker).unwrap();
    assert!(errors(&validator(&root, "ContextPickerRef"), &picker_val).is_empty());
    round_trip::<ContextPickerRef>("context_picker_ref", &picker_val);

    let null_choices = ContextChoices {
        value: None,
        all_label: Some("Tất cả cửa hàng".to_owned()),
        options: vec![ContextOption {
            value: "quan-1".to_owned(),
            label: "Tiệm bánh Quận 1".to_owned(),
            note: None,
        }],
    };
    let null_choices_val = serde_json::to_value(&null_choices).unwrap();
    assert_eq!(null_choices_val["value"], Value::Null);
    assert!(null_choices_val["options"][0].get("note").is_none());
    assert!(errors(&validator(&root, "ContextChoices"), &null_choices_val).is_empty());
    round_trip::<ContextChoices>("context_choices_null_with_all_label", &null_choices_val);

    let selected_choices = ContextChoices {
        value: Some("quan-1".to_owned()),
        all_label: None,
        options: vec![],
    };
    let selected_choices_val = serde_json::to_value(&selected_choices).unwrap();
    assert!(selected_choices_val.get("all_label").is_none());
    assert_eq!(selected_choices_val["options"], json!([]));
    assert!(errors(&validator(&root, "ContextChoices"), &selected_choices_val).is_empty());
    round_trip::<ContextChoices>("context_choices_selected_without_all_label", &selected_choices_val);

    let boot_fixture = read_json(&schema_dir().join("fixtures/boot.shop-compact.json"));
    assert_eq!(boot_fixture["panel"]["compact_topbar"], json!(true));
    assert_eq!(
        boot_fixture["panel"]["brand"]["login_hero"]["image_url"],
        json!("/images/shop-login-hero.svg")
    );
    assert_eq!(
        boot_fixture["panel"]["context_picker"]["endpoint"],
        json!("/shop/working-store")
    );
    assert!(errors(&validator(&root, "Boot"), &boot_fixture).is_empty());
    round_trip::<Boot>("boot.shop-compact", &boot_fixture);

    let choices_fixture = read_json(&schema_dir().join("fixtures/context-choices.json"));
    assert!(errors(&validator(&root, "ContextChoices"), &choices_fixture).is_empty());
    round_trip::<ContextChoices>("context-choices", &choices_fixture);

    let url_2049 = format!("/{}", "a".repeat(2048));
    let mut reject_cases = vec![
        (
            "PanelInfo",
            json!({
                "id": "admin",
                "path": "/admin",
                "brand": {"name": "Shop"},
                "locale": "vi",
                "timezone": "Asia/Ho_Chi_Minh",
                "compact_topbar": false
            }),
            "PanelInfo compact_topbar false",
        ),
        ("LoginHero", json!({}), "LoginHero missing image_url"),
        (
            "LoginHero",
            json!({"image_url": "/hero.svg", "label": ""}),
            "LoginHero empty label",
        ),
        (
            "LoginHero",
            json!({"image_url": "/hero.svg", "label": "a".repeat(41)}),
            "LoginHero label > 40",
        ),
        (
            "LoginHero",
            json!({"image_url": "/hero.svg", "title": "a".repeat(121)}),
            "LoginHero title > 120",
        ),
        (
            "LoginHero",
            json!({"image_url": "/hero.svg", "text": "a".repeat(241)}),
            "LoginHero text > 240",
        ),
        (
            "LoginHero",
            json!({"image_url": "/hero.svg", "extra": true}),
            "LoginHero unknown key",
        ),
        (
            "ContextPickerRef",
            json!({"endpoint": "/ctx"}),
            "ContextPickerRef missing label",
        ),
        (
            "ContextPickerRef",
            json!({"label": "", "endpoint": "/ctx"}),
            "ContextPickerRef empty label",
        ),
        (
            "ContextPickerRef",
            json!({"label": "a".repeat(41), "endpoint": "/ctx"}),
            "ContextPickerRef label > 40",
        ),
        (
            "ContextPickerRef",
            json!({"label": "Đơn vị", "endpoint": "/ctx", "extra": true}),
            "ContextPickerRef unknown key",
        ),
        (
            "ContextChoices",
            json!({"value": null, "options": []}),
            "ContextChoices null value without all_label",
        ),
        (
            "ContextChoices",
            json!({"value": "", "options": []}),
            "ContextChoices empty string value",
        ),
        (
            "ContextChoices",
            json!({"value": "a".repeat(65), "options": []}),
            "ContextChoices value > 64",
        ),
        (
            "ContextChoices",
            json!({"value": "s1", "all_label": "", "options": []}),
            "ContextChoices empty all_label",
        ),
        (
            "ContextChoices",
            json!({"value": "s1", "all_label": "a".repeat(61), "options": []}),
            "ContextChoices all_label > 60",
        ),
        (
            "ContextChoices",
            json!({
                "value": "s1",
                "options": (0..501).map(|i| json!({"value": format!("v{i}"), "label": "Mục"})).collect::<Vec<_>>()
            }),
            "ContextChoices options > 500",
        ),
        (
            "ContextOption",
            json!({"value": "", "label": "Mục"}),
            "ContextOption empty value",
        ),
        (
            "ContextOption",
            json!({"value": "a".repeat(65), "label": "Mục"}),
            "ContextOption value > 64",
        ),
        (
            "ContextOption",
            json!({"value": "s1", "label": ""}),
            "ContextOption empty label",
        ),
        (
            "ContextOption",
            json!({"value": "s1", "label": "a".repeat(121)}),
            "ContextOption label > 120",
        ),
        (
            "ContextOption",
            json!({"value": "s1", "label": "Mục", "note": ""}),
            "ContextOption empty note",
        ),
        (
            "ContextOption",
            json!({"value": "s1", "label": "Mục", "note": "a".repeat(121)}),
            "ContextOption note > 120",
        ),
        (
            "ContextOption",
            json!({"value": "s1", "label": "Mục", "extra": true}),
            "ContextOption unknown key",
        ),
    ];

    for (bad_url, why) in [
        ("javascript:alert(1)", "javascript scheme"),
        ("//evil.example", "protocol-relative URL"),
        ("/a\\b", "backslash in URL"),
        ("/a b", "space in URL"),
        ("http://x", "absolute http URL"),
        ("", "empty URL"),
        ("/a\tb", "tab in URL"),
        ("/a\nb", "newline in URL"),
        ("/a\u{0000}b", "null control char in URL"),
        ("/a\u{007f}b", "DEL control char in URL"),
        (url_2049.as_str(), "URL > 2048 chars"),
    ] {
        reject_cases.push(("LoginHero", json!({"image_url": bad_url}), why));
        reject_cases.push(("ContextPickerRef", json!({"label": "Đơn vị", "endpoint": bad_url}), why));
    }

    for (def, body, why) in reject_cases {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_14_custom_page_blocks_round_trip_and_reject_invalid_shapes() {
    let root = root_schema();

    let shift_ops = read_json(&schema_dir().join("fixtures/page.shop-shift-ops-custom.json"));
    assert_eq!(shift_ops["page"]["kind"], json!("custom"));
    assert_eq!(shift_ops["blocks"].as_array().unwrap().len(), 3);
    assert!(errors(&validator(&root, "Page"), &shift_ops).is_empty());
    round_trip::<Page>("page.shop-shift-ops-custom", &shift_ops);

    let read_only_form = CustomPageBlock::Form(CustomPageFormBlock {
        id: "handover-note".to_owned(),
        title: "Sổ bàn giao ca".to_owned(),
        description: None,
        form: Form {
            columns: None,
            sections: vec![Section {
                title: None,
                description: None,
                aside: false,
                columns: None,
                fields: vec![Field {
                    name: "note".to_owned(),
                    label: "Ghi chú".to_owned(),
                    required: false,
                    disabled: false,
                    disabled_when: None,
                    visible_when: None,
                    hint: None,
                    placeholder: None,
                    span: None,
                    default: None,
                    keep_on_create_another: false,
                    kind: FieldKind::Text {
                        input: None,
                        max_length: None,
                        mono: false,
                        suffix: None,
                        vn_format: None,
                        phone_e164: false,
                        no_character_count: false,
                    },
                }],
                items: vec![],
            }],
            tabs: vec![],
            create_another: false,
            no_unsaved_warning: false,
            no_floating_save_bar: false,
        },
        submit_label: None,
        can_save: false,
    });
    let form_val = serde_json::to_value(&read_only_form).unwrap();
    assert_eq!(form_val["can_save"], json!(false));
    assert!(errors(&validator(&root, "CustomPageBlock"), &form_val).is_empty());
    round_trip::<CustomPageBlock>("custom_page_form_read_only", &form_val);

    for (def, body, why) in [
        (
            "CustomPageWidgetGroup",
            json!({"type": "widgets", "id": "kpis", "widgets": []}),
            "empty widgets list",
        ),
        (
            "CustomPageWidgetGroup",
            json!({"type": "widgets", "id": "kpis", "title": "", "widgets": [{"type": "stats", "id": "s1"}]}),
            "empty group title",
        ),
        (
            "CustomPageTableBlock",
            json!({"type": "table", "id": "BAD_SLUG", "title": "Đơn", "resource": "orders", "table": {"columns": []}}),
            "invalid table block slug",
        ),
        (
            "CustomPageFormBlock",
            json!({"type": "form", "id": "note", "title": "Sổ", "form": {"sections": []}}),
            "missing required can_save",
        ),
    ] {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_15_inline_cell_edit_round_trips_and_rejects_invalid_shapes() {
    let root = root_schema();

    let spec_money = EditableCellSpec {
        kind: EditableCellKind::Money,
        required: true,
        min: Some(serde_json::Number::from(0)),
        max: None,
        step: None,
        max_length: None,
        options: None,
    };
    let spec_val = serde_json::to_value(&spec_money).unwrap();
    assert_eq!(spec_val, json!({"kind": "money", "required": true, "min": 0}));
    assert!(errors(&validator(&root, "EditableCellSpec"), &spec_val).is_empty());
    round_trip::<EditableCellSpec>("editable_cell_spec_money", &spec_val);

    let req_null = CellUpdateRequest {
        column: "note".to_owned(),
        value: Value::Null,
        expected_version: None,
    };
    let req_null_val = serde_json::to_value(&req_null).unwrap();
    assert_eq!(req_null_val, json!({"column": "note", "value": null}));
    assert!(errors(&validator(&root, "CellUpdateRequest"), &req_null_val).is_empty());
    round_trip::<CellUpdateRequest>("cell_update_request_null", &req_null_val);

    for bad_req in [
        json!({"column": "price"}),
        json!({"value": 100}),
        json!({"column": "price", "value": [1, 2]}),
        json!({"column": "price", "value": {"a": 1}}),
        json!({"column": "price", "value": 100, "extra": true}),
    ] {
        assert!(
            serde_json::from_value::<CellUpdateRequest>(bad_req.clone()).is_err(),
            "CellUpdateRequest Rust type should reject {bad_req}"
        );
    }
    assert!(
        serde_json::from_value::<EditableCellSpec>(json!({"kind": "text", "required": false})).is_err(),
        "EditableCellSpec Rust type should reject required=false"
    );

    for (def, body, why) in [
        (
            "EditableCellSpec",
            json!({"kind": "date"}),
            "unsupported EditableCellKind",
        ),
        (
            "EditableCellSpec",
            json!({"kind": "text", "required": false}),
            "EditableCellSpec required=false",
        ),
        (
            "EditableCellSpec",
            json!({"kind": "number", "step": 0}),
            "EditableCellSpec step=0",
        ),
        (
            "EditableCellSpec",
            json!({"kind": "text", "max_length": 0}),
            "EditableCellSpec max_length=0",
        ),
        (
            "EditableCellSpec",
            json!({"kind": "select", "options": []}),
            "EditableCellSpec empty options",
        ),
        (
            "EditableCellSpec",
            json!({"kind": "text", "extra": 1}),
            "EditableCellSpec unknown key",
        ),
        (
            "CellUpdateRequest",
            json!({"column": "price"}),
            "CellUpdateRequest missing value",
        ),
        (
            "CellUpdateRequest",
            json!({"column": "1bad", "value": 10}),
            "CellUpdateRequest invalid FieldName",
        ),
        (
            "CellUpdateRequest",
            json!({"column": "price", "value": ["a"]}),
            "CellUpdateRequest array value",
        ),
        (
            "CellUpdateRequest",
            json!({"column": "price", "value": 10, "extra": true}),
            "CellUpdateRequest unknown key",
        ),
        (
            "RowCan",
            json!({"update": true, "delete": false, "editable_columns": []}),
            "RowCan empty editable_columns",
        ),
        (
            "RowCan",
            json!({"update": true, "delete": false, "editable_columns": ["1bad"]}),
            "RowCan invalid editable_columns item",
        ),
    ] {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_15_date_range_filter_and_filter_query_round_trip_and_reject_invalid_shapes() {
    let root = root_schema();

    let orders = read_json(&schema_dir().join("fixtures/page.shop-orders-advanced-filters.json"));
    assert!(errors(&validator(&root, "Page"), &orders).is_empty());
    round_trip::<Page>("page.shop-orders-advanced-filters", &orders);

    let fq = read_json(&schema_dir().join("fixtures/filter-query.orders.json"));
    assert!(errors(&validator(&root, "FilterQuery"), &fq).is_empty());
    round_trip::<FilterQuery>("filter-query.orders", &fq);

    let null_rule = json!({
        "match": "any",
        "rules": [
            { "field": "note", "op": "eq", "value": null },
            { "field": "total", "op": "between", "value": 100000, "value_to": 500000 }
        ]
    });
    assert!(errors(&validator(&root, "FilterQuery"), &null_rule).is_empty());
    round_trip::<FilterQuery>("filter_query_with_explicit_null", &null_rule);

    for (def, body, why) in [
        (
            "DateRangeFilter",
            json!({"type": "date_range", "name": "placed_at", "label": "Ngày đặt", "default_from": "22/12/2026"}),
            "non-ISO date format",
        ),
        (
            "DateRangeFilter",
            json!({"type": "date_range", "name": "placed_at", "label": "Ngày đặt", "presets": false}),
            "presets=false instead of const true",
        ),
        ("FilterQuery", json!({"match": "all", "rules": []}), "empty rules list"),
        (
            "FilterQuery",
            json!({"match": "xor", "rules": [{"field": "total", "op": "gt", "value": 0}]}),
            "unknown match mode",
        ),
        (
            "FilterRule",
            json!({"field": "total", "op": "in", "value": [1, 2]}),
            "unsupported op and array value",
        ),
    ] {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_15_table_customizable_and_preferences_round_trip_and_reject_invalid_shapes() {
    let root = root_schema();

    let orders = read_json(&schema_dir().join("fixtures/page.shop-orders-customizable.json"));
    assert_eq!(orders["table"]["customizable"]["persisted"], json!(true));
    assert!(errors(&validator(&root, "Page"), &orders).is_empty());
    round_trip::<Page>("page.shop-orders-customizable", &orders);

    let pref = read_json(&schema_dir().join("fixtures/table-preference.orders.json"));
    assert!(errors(&validator(&root, "TablePreferencePayload"), &pref).is_empty());
    round_trip::<TablePreferencePayload>("table-preference.orders", &pref);

    for (def, body, why) in [
        ("TableCustomizableSpec", json!({"persisted": false}), "persisted false"),
        (
            "TableCustomizableSpec",
            json!({"locked_columns": []}),
            "empty locked_columns",
        ),
        (
            "TableCustomizableSpec",
            json!({"default_hidden_columns": []}),
            "empty default_hidden_columns",
        ),
        (
            "TableCustomizableSpec",
            json!({"default_density": "dense"}),
            "invalid default_density",
        ),
        (
            "TablePreferencePayload",
            json!({"column_order": ["code"], "hidden_columns": [], "density": "wide"}),
            "invalid density enum",
        ),
        (
            "TablePreferencePayload",
            json!({"column_order": ["code", "code"], "hidden_columns": [], "density": "default"}),
            "duplicate column_order",
        ),
        (
            "TablePreferencePayload",
            json!({"column_order": ["code"], "hidden_columns": [], "density": "default", "extra": true}),
            "additionalProperties on payload",
        ),
    ] {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_18_appearance_round_trip_and_rejects_invalid_shapes() {
    let root = root_schema();

    let boot = read_json(&schema_dir().join("fixtures/boot.shop-appearance.json"));
    assert_eq!(
        boot["panel"]["appearance"],
        json!({"palette": "ocean", "font": "nunito", "corners": "soft", "user_choice": true})
    );
    assert!(errors(&validator(&root, "Boot"), &boot).is_empty());
    round_trip::<Boot>("boot.shop-appearance", &boot);

    let all_kinds = read_json(&schema_dir().join("fixtures/page.all-kinds.json"));
    assert_eq!(all_kinds["panel"]["appearance"]["palette"], json!("ocean"));
    assert_eq!(all_kinds["panel"]["appearance"]["user_choice"], json!(true));

    for (def, body, why) in [
        ("Appearance", json!({"palette": "crimson"}), "unknown palette"),
        ("Appearance", json!({"font": "lexend"}), "unknown font"),
        ("Appearance", json!({"corners": "sharp"}), "unknown corners"),
        (
            "Appearance",
            json!({"user_choice": false}),
            "user_choice false instead of const true",
        ),
        (
            "Appearance",
            json!({"extra": true}),
            "additionalProperties on Appearance",
        ),
    ] {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }
}

#[test]
fn v1_19_contract_round_trips_and_rejects_invalid_shapes() {
    let root = root_schema();
    let version = "v1:8f3c1e09b2a44d719c6e5a013b8f24d9".to_owned();

    // P10: RecordConflictError fixture and minimal shape (message + current_version only).
    let conflict = read_json(&schema_dir().join("fixtures/error.record-conflict.json"));
    assert!(errors(&validator(&root, "RecordConflictError"), &conflict).is_empty());
    round_trip::<RecordConflictError>("error.record-conflict", &conflict);

    let minimal_conflict = RecordConflictError {
        message: "Bản ghi đã thay đổi.".to_owned(),
        current_version: version.clone(),
        current_data: serde_json::Map::new(),
        current_labels: BTreeMap::new(),
        current_multi_labels: BTreeMap::new(),
        changed_fields: Vec::new(),
    };
    let minimal_val = serde_json::to_value(&minimal_conflict).unwrap();
    assert_eq!(
        minimal_val,
        json!({"message": "Bản ghi đã thay đổi.", "current_version": version})
    );
    assert!(errors(&validator(&root, "RecordConflictError"), &minimal_val).is_empty());
    round_trip::<RecordConflictError>("minimal_record_conflict", &minimal_val);

    // P10: optional version / _version / expected_version on Record, InfolistRecord, Row, CellUpdateRequest, ActionRequest.
    let versioned_record = Record {
        key: "1".to_owned(),
        data: serde_json::Map::from_iter([("name".to_owned(), json!("Cà phê"))]),
        labels: BTreeMap::new(),
        multi_labels: BTreeMap::new(),
        files: BTreeMap::new(),
        can: RowCan {
            update: true,
            delete: false,
            ..RowCan::default()
        },
        version: Some(version.clone()),
    };
    let vr_val = serde_json::to_value(&versioned_record).unwrap();
    assert_eq!(vr_val["version"], json!(version));
    assert!(errors(&validator(&root, "Record"), &vr_val).is_empty());
    round_trip::<Record>("versioned_record", &vr_val);

    let versioned_infolist = InfolistRecord {
        key: "1".to_owned(),
        data: serde_json::Map::from_iter([("name".to_owned(), json!("Cà phê"))]),
        urls: BTreeMap::new(),
        can: RowCan {
            view: true,
            update: true,
            delete: false,
            ..RowCan::default()
        },
        version: Some(version.clone()),
        title: None,
        actions: Vec::new(),
        props: BTreeMap::new(),
        app_sections: BTreeMap::new(),
        tile: None,
        subtitle: None,
        notes: BTreeMap::new(),
        colors: BTreeMap::new(),
        sections: BTreeMap::new(),
    };
    let vi_val = serde_json::to_value(&versioned_infolist).unwrap();
    assert_eq!(vi_val["version"], json!(version));
    assert!(errors(&validator(&root, "InfolistRecord"), &vi_val).is_empty());
    round_trip::<InfolistRecord>("versioned_infolist", &vi_val);

    let versioned_row = Row {
        key: "1".to_owned(),
        can: RowCan {
            update: true,
            delete: false,
            ..RowCan::default()
        },
        media: BTreeMap::new(),
        urls: BTreeMap::new(),
        action_urls: BTreeMap::new(),
        notes: BTreeMap::new(),
        tile: None,
        title: None,
        version: Some(version.clone()),
        values: serde_json::Map::from_iter([("name".to_owned(), json!("Cà phê"))]),
    };
    let vrow_val = serde_json::to_value(&versioned_row).unwrap();
    assert_eq!(vrow_val["_version"], json!(version));
    assert!(errors(&validator(&root, "Row"), &vrow_val).is_empty());
    round_trip::<Row>("versioned_row", &vrow_val);

    let cell_req = CellUpdateRequest {
        column: "price".to_owned(),
        value: json!(195000),
        expected_version: Some(version.clone()),
    };
    let cell_val = serde_json::to_value(&cell_req).unwrap();
    assert_eq!(cell_val["expected_version"], json!(version));
    assert!(errors(&validator(&root, "CellUpdateRequest"), &cell_val).is_empty());
    round_trip::<CellUpdateRequest>("versioned_cell_update", &cell_val);

    let action_req = ActionRequest {
        key: Some("1".to_owned()),
        expected_version: Some(version.clone()),
        ..ActionRequest::default()
    };
    let action_val = serde_json::to_value(&action_req).unwrap();
    assert_eq!(action_val["expected_version"], json!(version));
    assert!(errors(&validator(&root, "ActionRequest"), &action_val).is_empty());
    round_trip::<ActionRequest>("versioned_action_request", &action_val);

    // P12: VnTextFormat enum values all round-trip.
    for fmt in [
        VnTextFormat::TaxCode,
        VnTextFormat::EnterpriseTaxCode,
        VnTextFormat::Cccd,
        VnTextFormat::Phone,
        VnTextFormat::PhoneWithLandline,
    ] {
        let val = serde_json::to_value(fmt).unwrap();
        assert!(errors(&validator(&root, "VnTextFormat"), &val).is_empty());
        round_trip::<VnTextFormat>("vn_text_format", &val);
    }

    // P13: ChartVariant::Donut, table_view, csv_download, and Stat.sparkline.
    let donut = Widget {
        id: "orders-by-status".to_owned(),
        title: Some("Tỷ trọng đơn".to_owned()),
        span: Some(WidgetSpan::Side),
        kind: WidgetKind::Chart {
            subtitle: None,
            variant: ChartVariant::Donut,
            format: Some(ChartValueFormat::Number),
            currency: None,
            y_axis: false,
            highlight_last: false,
            every: None,
            ranges: Vec::new(),
            default_range: None,
            table_view: true,
            csv_download: true,
        },
    };
    let donut_val = serde_json::to_value(&donut).unwrap();
    assert_eq!(donut_val["variant"], json!("donut"));
    assert_eq!(donut_val["table_view"], json!(true));
    assert_eq!(donut_val["csv_download"], json!(true));
    assert!(errors(&validator(&root, "ChartWidget"), &donut_val).is_empty());
    round_trip::<Widget>("chart_donut_v19", &donut_val);

    let stat = Stat {
        label: "Doanh thu".to_owned(),
        value: serde_json::Number::from(140_570_000),
        format: StatFormat::Money,
        currency: Some("VND".to_owned()),
        decimals: None,
        description: None,
        badge: None,
        icon: Some(Icon::Coins),
        color: Some(Color::Success),
        previous_value: None,
        sparkline: vec![
            serde_json::Number::from(12_500_000),
            serde_json::Number::from(18_400_000),
            serde_json::Number::from(28_000_000),
        ],
    };
    let stat_val = serde_json::to_value(&stat).unwrap();
    assert_eq!(stat_val["sparkline"], json!([12_500_000, 18_400_000, 28_000_000]));
    assert!(errors(&validator(&root, "Stat"), &stat_val).is_empty());
    round_trip::<Stat>("stat_sparkline_v19", &stat_val);

    // Invalid shapes rejected by JSON Schema.
    for (def, body, why) in [
        (
            "RecordVersion",
            json!("v2:8f3c1e09b2a44d719c6e5a013b8f24d9"),
            "wrong version prefix",
        ),
        ("RecordVersion", json!("v1:8f3c1e09"), "short hex"),
        (
            "RecordVersion",
            json!("v1:8F3C1E09B2A44D719C6E5A013B8F24D9"),
            "uppercase hex",
        ),
        (
            "RecordConflictError",
            json!({"current_version": version}),
            "missing required message",
        ),
        (
            "RecordConflictError",
            json!({"message": "Conflict", "current_version": version, "extra": true}),
            "additionalProperties on RecordConflictError",
        ),
        ("VnTextFormat", json!("cmnd"), "unknown VnTextFormat"),
        (
            "MoneyColumn",
            json!({"type": "money", "name": "price", "label": "Giá", "currency": "VND", "in_words": false}),
            "in_words false instead of const true",
        ),
        (
            "DateField",
            json!({"type": "date", "name": "due_on", "label": "Ngày", "lunar": false}),
            "lunar false instead of const true",
        ),
        (
            "TextColumn",
            json!({"type": "text", "name": "phone", "label": "SĐT", "masked": false}),
            "masked false instead of const true",
        ),
        (
            "CsvExportSpec",
            json!({"max_rows": 1000, "can_export_unmasked": false}),
            "can_export_unmasked false instead of const true",
        ),
        (
            "ChartWidget",
            json!({"type": "chart", "id": "c1", "title": "C", "variant": "donut", "table_view": false}),
            "table_view false instead of const true",
        ),
        (
            "Stat",
            json!({"label": "A", "value": 1, "format": "number", "sparkline": [1]}),
            "sparkline with < 2 items",
        ),
        (
            "Stat",
            json!({"label": "A", "value": 1, "format": "number", "sparkline": vec![1; 61]}),
            "sparkline with > 60 items",
        ),
    ] {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }

    // Const-true fields rejected by Rust deserialization when explicitly false.
    assert!(
        serde_json::from_value::<Column>(json!({"type": "text", "name": "phone", "label": "SĐT", "masked": false}))
            .is_err()
    );
    assert!(
        serde_json::from_value::<CellUpdateRequest>(json!({"column": "price", "value": 100, "expected_version": 123}))
            .is_err()
    );
}

#[test]
fn v1_20_contract_validation_and_round_trip() {
    let root = root_schema();

    // P11: Form flags, ChoiceWithDescription icon/color, RadioField.buttons, no_character_count,
    // no_constraints_hint, and keep_on_create_another.
    let v20_form = Form {
        columns: Some(2),
        sections: vec![Section {
            title: Some("Sản phẩm".to_owned()),
            description: None,
            aside: false,
            columns: None,
            fields: vec![
                Field {
                    name: "display_mode".to_owned(),
                    label: "Kiểu hiển thị".to_owned(),
                    required: true,
                    disabled: false,
                    disabled_when: None,
                    visible_when: None,
                    hint: None,
                    placeholder: None,
                    span: None,
                    default: Some(json!("featured")),
                    keep_on_create_another: true,
                    kind: FieldKind::Radio {
                        options: vec![ChoiceWithDescription {
                            value: "featured".to_owned(),
                            label: "Nổi bật".to_owned(),
                            description: Some("Ưu tiên đầu danh sách".to_owned()),
                            icon: Some(Icon::Crown),
                            color: Some(Color::Warning),
                        }],
                        cards: false,
                        buttons: true,
                    },
                },
                Field {
                    name: "photos".to_owned(),
                    label: "Ảnh".to_owned(),
                    required: false,
                    disabled: false,
                    disabled_when: None,
                    visible_when: None,
                    hint: None,
                    placeholder: None,
                    span: None,
                    default: None,
                    keep_on_create_another: false,
                    kind: FieldKind::FileUpload {
                        image: true,
                        multiple: true,
                        max_files: Some(5),
                        max_kb: 5120,
                        accept: vec!["image/jpeg".to_owned(), "image/png".to_owned()],
                        no_constraints_hint: true,
                    },
                },
            ],
            items: Vec::new(),
        }],
        tabs: Vec::new(),
        create_another: true,
        no_unsaved_warning: true,
        no_floating_save_bar: true,
    };
    let form_val = serde_json::to_value(&v20_form).unwrap();
    assert_eq!(form_val["create_another"], json!(true));
    assert_eq!(form_val["no_unsaved_warning"], json!(true));
    assert_eq!(form_val["no_floating_save_bar"], json!(true));
    assert!(errors(&validator(&root, "Form"), &form_val).is_empty());
    round_trip::<Form>("v1_20_form", &form_val);

    // P14: ListKpisSpec and ListKpisData round-trip (ready + zero + error tile).
    let kpis_spec = ListKpisSpec {
        items: vec![
            ListKpiSpec {
                id: "pending".to_owned(),
                label: "Chờ xử lý".to_owned(),
                format: StatFormat::Number,
                currency: None,
                decimals: None,
                icon: Some(Icon::Clock),
                color: Some(Color::Warning),
                filter_tab: Some("pending".to_owned()),
            },
            ListKpiSpec {
                id: "paid-revenue".to_owned(),
                label: "Doanh thu".to_owned(),
                format: StatFormat::Money,
                currency: Some("VND".to_owned()),
                decimals: None,
                icon: Some(Icon::Coins),
                color: Some(Color::Success),
                filter_tab: None,
            },
        ],
        charts: vec![Widget {
            id: "orders-trend".to_owned(),
            title: Some("Xu hướng 14 ngày".to_owned()),
            span: None,
            kind: WidgetKind::Chart {
                subtitle: None,
                variant: ChartVariant::Line,
                format: Some(ChartValueFormat::Number),
                currency: None,
                y_axis: true,
                highlight_last: false,
                every: None,
                ranges: Vec::new(),
                default_range: None,
                table_view: false,
                csv_download: false,
            },
        }],
        charts_label: Some("Xem biểu đồ chi tiết".to_owned()),
    };
    let kpis_spec_val = serde_json::to_value(&kpis_spec).unwrap();
    assert!(errors(&validator(&root, "ListKpisSpec"), &kpis_spec_val).is_empty());
    round_trip::<ListKpisSpec>("list_kpis_spec", &kpis_spec_val);

    let kpis_data = ListKpisData {
        items: vec![
            ListKpiItemData {
                id: "pending".to_owned(),
                value: Some(serde_json::Number::from(0)),
                note: Some("Hôm nay: +3".to_owned()),
                error: false,
            },
            ListKpiItemData {
                id: "paid-revenue".to_owned(),
                value: None,
                note: None,
                error: true,
            },
        ],
    };
    let kpis_data_val = serde_json::to_value(&kpis_data).unwrap();
    assert_eq!(kpis_data_val["items"][0]["value"], json!(0));
    assert!(kpis_data_val["items"][0].get("error").is_none());
    assert_eq!(kpis_data_val["items"][1], json!({"id": "paid-revenue", "error": true}));
    assert!(errors(&validator(&root, "ListKpisData"), &kpis_data_val).is_empty());
    round_trip::<ListKpisData>("list_kpis_data", &kpis_data_val);

    // P15: InfolistRecord title + actions omitted when empty and round-tripped when set.
    let quick_infolist = InfolistRecord {
        key: "1".to_owned(),
        data: serde_json::Map::from_iter([("name".to_owned(), json!("Lan Nguyễn"))]),
        urls: BTreeMap::new(),
        can: RowCan {
            view: true,
            update: true,
            delete: false,
            ..RowCan::default()
        },
        version: Some("v1:8f3c1e09b2a44d719c6e5a013b8f24d9".to_owned()),
        title: Some("Lan Nguyễn".to_owned()),
        actions: vec![CustomAction {
            name: "upgrade-vip".to_owned(),
            label: "Nâng hạng".to_owned(),
            icon: Some(Icon::Crown),
            color: Some(Color::Success),
            confirm: None,
            fields: Vec::new(),
            link: false,
            url: None,
            new_tab: false,
            external: false,
        }],
        props: BTreeMap::new(),
        app_sections: BTreeMap::new(),
        tile: None,
        subtitle: None,
        notes: BTreeMap::new(),
        colors: BTreeMap::new(),
        sections: BTreeMap::new(),
    };
    let qi_val = serde_json::to_value(&quick_infolist).unwrap();
    assert_eq!(qi_val["title"], json!("Lan Nguyễn"));
    assert_eq!(qi_val["actions"].as_array().unwrap().len(), 1);
    assert!(errors(&validator(&root, "InfolistRecord"), &qi_val).is_empty());
    round_trip::<InfolistRecord>("infolist_record_quick_view", &qi_val);

    // Invalid v1.20 shapes rejected by JSON Schema.
    for (def, body, why) in [
        (
            "Form",
            json!({"sections": [{"fields": [{"type": "text", "name": "a", "label": "A"}]}], "create_another": false}),
            "Form.create_another false instead of const true",
        ),
        (
            "Form",
            json!({"sections": [{"fields": [{"type": "text", "name": "a", "label": "A"}]}], "no_unsaved_warning": false}),
            "Form.no_unsaved_warning false instead of const true",
        ),
        (
            "Form",
            json!({"sections": [{"fields": [{"type": "text", "name": "a", "label": "A"}]}], "no_floating_save_bar": false}),
            "Form.no_floating_save_bar false instead of const true",
        ),
        (
            "RadioField",
            json!({"type": "radio", "name": "r", "label": "R", "options": [{"value": "a", "label": "A"}], "buttons": false}),
            "RadioField.buttons false instead of const true",
        ),
        (
            "TextField",
            json!({"type": "text", "name": "t", "label": "T", "no_character_count": false}),
            "TextField.no_character_count false instead of const true",
        ),
        (
            "TextareaField",
            json!({"type": "textarea", "name": "t", "label": "T", "no_character_count": false}),
            "TextareaField.no_character_count false instead of const true",
        ),
        (
            "FileUploadField",
            json!({"type": "file_upload", "name": "f", "label": "F", "max_kb": 1024, "accept": ["image/png"], "keep_on_create_another": true}),
            "keep_on_create_another forbidden on FileUploadField",
        ),
        (
            "FileUploadField",
            json!({"type": "file_upload", "name": "f", "label": "F", "max_kb": 1024, "accept": ["image/png"], "no_constraints_hint": false}),
            "FileUploadField.no_constraints_hint false instead of const true",
        ),
        (
            "Table",
            json!({"columns": [{"type": "text", "name": "a", "label": "A"}], "quick_view": false}),
            "Table.quick_view false instead of const true",
        ),
        (
            "InfolistRecord",
            json!({"key": "1", "data": {}, "can": {"update": false, "delete": false}, "title": ""}),
            "empty InfolistRecord.title",
        ),
        (
            "ListKpiItemData",
            json!({"id": "pending"}),
            "ListKpiItemData missing both value and error",
        ),
        (
            "ListKpiItemData",
            json!({"id": "pending", "value": 1, "error": true}),
            "ListKpiItemData having both value and error",
        ),
        (
            "ListKpiItemData",
            json!({"id": "pending", "note": "x", "error": true}),
            "ListKpiItemData having note alongside error",
        ),
        (
            "ListKpiItemData",
            json!({"id": "pending", "value": 1, "error": false}),
            "ListKpiItemData error false",
        ),
        ("ListKpisSpec", json!({"items": []}), "empty ListKpisSpec.items"),
        (
            "ListKpisSpec",
            json!({"items": vec![json!({"id": "a", "label": "A", "format": "number"}); 7]}),
            "> 6 ListKpisSpec.items",
        ),
        ("ListKpisData", json!({"items": []}), "empty ListKpisData.items"),
        (
            "ListKpisData",
            json!({"items": vec![json!({"id": "a", "value": 1}); 7]}),
            "> 6 ListKpisData.items",
        ),
    ] {
        assert!(
            !errors(&validator(&root, def), &body).is_empty(),
            "expected $defs/{def} to reject {why}: {body}"
        );
    }

    // Const-true and chart-only constraints enforced by Rust deserialization.
    assert!(
        serde_json::from_value::<Form>(json!({
            "sections": [{"fields": [{"type": "text", "name": "a", "label": "A"}]}],
            "create_another": false
        }))
        .is_err()
    );
    assert!(
        serde_json::from_value::<Table>(json!({
            "columns": [{"type": "text", "name": "a", "label": "A"}],
            "quick_view": false
        }))
        .is_err()
    );
    assert!(
        serde_json::from_value::<ListKpisSpec>(json!({
            "items": [{"id": "a", "label": "A", "format": "number"}],
            "charts": [{"type": "stats", "id": "s1"}]
        }))
        .is_err()
    );
}
