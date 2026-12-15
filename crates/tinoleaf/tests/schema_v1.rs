//! Schema v1 conformance. The JSON Schema in `schema/v1/` is the contract shared by every server language:
//! each fixture must pass it, and the Rust types must read each fixture and write it back unchanged.

use std::collections::BTreeSet;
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
        "Rows" => round_trip::<Rows>(name, value),
        "Record" => round_trip::<Record>(name, value),
        "InfolistRecord" => round_trip::<InfolistRecord>(name, value),
        "Saved" => round_trip::<Saved>(name, value),
        "Options" => round_trip::<Options>(name, value),
        "ActionResult" => round_trip::<ActionResult>(name, value),
        "ActionRequest" => round_trip::<ActionRequest>(name, value),
        "Me" => round_trip::<Me>(name, value),
        "Error" => round_trip::<ErrorBody>(name, value),
        "ValidationError" => round_trip::<ValidationError>(name, value),
        "StatsData" => round_trip::<StatsData>(name, value),
        "TableWidgetData" => round_trip::<TableWidgetData>(name, value),
        "LoginRequest" => round_trip::<LoginRequest>(name, value),
        "BulkActionRequest" => round_trip::<BulkActionRequest>(name, value),
        "RecordInput" => round_trip::<RecordInput>(name, value),
        other => panic!("{name}: no Rust type for $defs/{other}"),
    }
}

/// `page.shop-products-list` → `Page`: the file name starts with the `$defs` name in kebab case.
fn def_of(file_stem: &str) -> String {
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
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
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

#[test]
fn the_all_kinds_fixture_has_every_node_type_and_the_rust_types_know_them() {
    let root = root_schema();
    let page = read_json(&schema_dir().join("fixtures/page.all-kinds.json"));
    let mut used = BTreeSet::new();
    used.extend(types_of(&page["table"]["columns"], "column"));
    used.extend(types_of(&page["table"]["filters"], "filter"));
    used.extend(types_of(&page["table"]["actions"], "action"));
    used.extend(types_of(&page["table"]["bulk_actions"], "bulk_action"));
    for section in page["form"]["sections"].as_array().unwrap() {
        used.extend(types_of(&section["fields"], "field"));
    }
    for section in page["infolist"]["sections"].as_array().unwrap() {
        used.extend(types_of(&section["entries"], "entry"));
    }
    used.extend(types_of(&page["widgets"], "widget"));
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
            json!({"type": "image", "name": "photo", "label": "Ảnh"}),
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
            json!({"data": vec![json!({"value": "1", "label": "a"}); 51]}),
            "more than 50 choices",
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
            json!({"type": "image", "name": "photo", "label": "Ảnh"}),
            "unknown entry type",
        ),
        (
            "CustomAction",
            json!({"type": "custom", "name": "Bad Slug", "label": "Run"}),
            "invalid custom action slug",
        ),
        (
            "ActionConfirm",
            json!({"kind": "reason", "title": "Huỷ", "min_reason": 0}),
            "min_reason below 1",
        ),
        (
            "ActionConfirm",
            json!({"kind": "reason", "title": "Huỷ", "min_reason": 501}),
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
