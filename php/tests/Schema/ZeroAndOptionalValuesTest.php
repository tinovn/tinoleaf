<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Schema;

use PHPUnit\Framework\TestCase;
use stdClass;
use Tinoleaf\Schema\Brand;
use Tinoleaf\Schema\BuiltinBulkAction;
use Tinoleaf\Schema\BuiltinRowAction;
use Tinoleaf\Schema\BulkAction;
use Tinoleaf\Schema\Can;
use Tinoleaf\Schema\CellUpdateRequest;
use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Schema\Fieldset;
use Tinoleaf\Schema\Form;
use Tinoleaf\Schema\FormTab;
use Tinoleaf\Schema\GlobalSearchConfig;
use Tinoleaf\Schema\GlobalSearchResponse;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Infolist;
use Tinoleaf\Schema\InfolistRecord;
use Tinoleaf\Schema\InfolistSection;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\NumberField;
use Tinoleaf\Schema\OptionsRequest;
use Tinoleaf\Schema\Page;
use Tinoleaf\Schema\PageKind;
use Tinoleaf\Schema\PageMeta;
use Tinoleaf\Schema\PaginatorLink;
use Tinoleaf\Schema\PanelInfo;
use Tinoleaf\Schema\Record;
use Tinoleaf\Schema\RecordInput;
use Tinoleaf\Schema\RowAction;
use Tinoleaf\Schema\RowCan;
use Tinoleaf\Schema\Rows;
use Tinoleaf\Schema\SchemaException;
use Tinoleaf\Schema\SchemaVersion;
use Tinoleaf\Schema\Section;
use Tinoleaf\Schema\Table;
use Tinoleaf\Schema\TextColumn;
use Tinoleaf\Schema\TextField;
use Tinoleaf\Schema\ToggleField;
use Tinoleaf\Tests\Support\JsonSchema;

final class ZeroAndOptionalValuesTest extends TestCase
{
    public function test_page_empty_required_lists_emit_arrays_and_unset_optionals_omit_keys(): void
    {
        $page = new Page(
            schema: SchemaVersion::V1,
            panel: new PanelInfo(
                id: 'admin',
                path: '/admin',
                brand: new Brand(name: 'Shop'),
                locale: Locale::Vi,
                timezone: 'Asia/Ho_Chi_Minh',
            ),
            navigation: [],
            page: new PageMeta(
                kind: PageKind::List,
                title: 'Empty',
                can: new Can(create: false, update: false, delete: false),
            ),
            table: new Table(columns: []),
            form: new Form(sections: [new Section(fields: [])]),
        );

        $raw = Json::encode($page);
        /** @var stdClass $obj */
        $obj = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);

        $this->assertSame([], $obj->navigation);
        foreach (['widgets', 'relations', 'global_search', 'panels', 'notifications', 'profile', 'cluster', 'actions', 'infolist', 'description', 'blocks'] as $omitted) {
            $this->assertObjectNotHasProperty($omitted, $obj);
        }

        $this->assertSame([], $obj->table->columns);
        foreach (['filters', 'actions', 'bulk_actions', 'header_actions', 'default_sort', 'per_page', 'empty_state', 'soft_deletes', 'csv_export', 'csv_import', 'reorderable', 'advanced_filters'] as $omitted) {
            $this->assertObjectNotHasProperty($omitted, $obj->table);
        }

        $this->assertObjectNotHasProperty('trashed', $obj->page);
        $this->assertObjectNotHasProperty('tabs', $obj->form);
        $this->assertSame([], $obj->form->sections[0]->fields);
        foreach (['title', 'description', 'aside', 'columns', 'items'] as $omitted) {
            $this->assertObjectNotHasProperty($omitted, $obj->form->sections[0]);
        }
    }

    public function test_text_column_infolist_and_row_can_omit_false_flags_and_null_optionals(): void
    {
        $col = new TextColumn(name: 'name', label: 'Tên', sortable: false);
        $raw = Json::encode($col);
        JsonSchema::assert('TextColumn', $raw);
        /** @var stdClass $obj */
        $obj = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
        $this->assertSame('text', $obj->type);
        foreach (['sortable', 'searchable', 'hide_below', 'description', 'mono', 'copyable', 'limit', 'link', 'editable'] as $omitted) {
            $this->assertObjectNotHasProperty($omitted, $obj);
        }

        $inf = new Infolist(sections: [new InfolistSection(entries: [])]);
        /** @var stdClass $infObj */
        $infObj = json_decode(Json::encode($inf), false, 512, JSON_THROW_ON_ERROR);
        $this->assertObjectNotHasProperty('columns', $infObj);
        $this->assertSame([], $infObj->sections[0]->entries);

        /** @var stdClass $canObj */
        $canObj = json_decode(Json::encode(new RowCan(update: true, delete: false)), false, 512, JSON_THROW_ON_ERROR);
        foreach (['view', 'restore', 'force_delete', 'trashed', 'actions', 'editable_columns'] as $omitted) {
            $this->assertObjectNotHasProperty($omitted, $canObj);
        }

        $specRaw = Json::encode(new EditableCellSpec(kind: EditableCellKind::Money, required: true, min: 0));
        JsonSchema::assert('EditableCellSpec', $specRaw);
        JsonTreeAssert::assertSameJson($this, '{"kind":"money","required":true,"min":0}', $specRaw);

        $cellNullRaw = Json::encode(new CellUpdateRequest(column: 'note', value: null));
        JsonSchema::assert('CellUpdateRequest', $cellNullRaw);
        JsonTreeAssert::assertSameJson($this, '{"column":"note","value":null}', $cellNullRaw);

        foreach (['{"column":"price"}', '{"column":"price","value":[1]}', '{"column":"price","value":1,"extra":true}'] as $badReq) {
            try {
                Json::decode(CellUpdateRequest::class, $badReq);
                $this->fail("Expected CellUpdateRequest to reject {$badReq}");
            } catch (SchemaException) {
            }
        }
        try {
            Json::decode(EditableCellSpec::class, '{"kind":"text","required":false}');
            $this->fail('Expected EditableCellSpec to reject required=false');
        } catch (SchemaException) {
        }
    }

    public function test_rows_and_paginator_link_preserve_explicit_nulls_and_omit_absent_fields(): void
    {
        $rows = new Rows(current_page: 1, data: [], from: null, to: null, last_page: 1, per_page: 25, total: 0);
        $raw = Json::encode($rows);
        JsonSchema::assert('Rows', $raw);
        /** @var stdClass $obj */
        $obj = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
        $this->assertTrue(property_exists($obj, 'from') && $obj->from === null);
        $this->assertTrue(property_exists($obj, 'to') && $obj->to === null);
        $this->assertSame([], $obj->data);
        foreach (['path', 'first_page_url', 'last_page_url', 'next_page_url', 'prev_page_url', 'links'] as $omitted) {
            $this->assertObjectNotHasProperty($omitted, $obj);
        }

        $withNullPrev = new Rows(
            current_page: 1,
            data: [],
            from: null,
            to: null,
            last_page: 1,
            per_page: 25,
            total: 0,
            prev_page_url: null,
        );
        $withNullPrevRaw = Json::encode($withNullPrev);
        JsonSchema::assert('Rows', $withNullPrevRaw);
        /** @var stdClass $withNullPrevObj */
        $withNullPrevObj = json_decode($withNullPrevRaw, false, 512, JSON_THROW_ON_ERROR);
        $this->assertTrue(property_exists($withNullPrevObj, 'prev_page_url') && $withNullPrevObj->prev_page_url === null);
        $this->assertObjectNotHasProperty('next_page_url', $withNullPrevObj);

        $withoutPage = Json::decode(PaginatorLink::class, '{"url":null,"label":"Previous","active":false}');
        $withoutPageBack = Json::encode($withoutPage);
        JsonSchema::assert('PaginatorLink', $withoutPageBack);
        JsonTreeAssert::assertSameJson($this, '{"url":null,"label":"Previous","active":false}', $withoutPageBack);

        $withNullPage = new PaginatorLink(url: null, label: 'Next', active: false, page: null);
        $withNullPageRaw = Json::encode($withNullPage);
        JsonSchema::assert('PaginatorLink', $withNullPageRaw);
        JsonTreeAssert::assertSameJson($this, '{"url":null,"label":"Next","page":null,"active":false}', $withNullPageRaw);
    }

    public function test_field_defaults_keep_false_and_zero_while_omitting_unset(): void
    {
        $toggle = new ToggleField(name: 'on', label: 'On', default: false);
        $toggleRaw = Json::encode($toggle);
        JsonSchema::assert('ToggleField', $toggleRaw);
        JsonTreeAssert::assertSameJson($this, '{"type":"toggle","name":"on","label":"On","default":false}', $toggleRaw);

        $num = new NumberField(name: 'stock', label: 'Stock', default: 0);
        $numRaw = Json::encode($num);
        JsonSchema::assert('NumberField', $numRaw);
        JsonTreeAssert::assertSameJson($this, '{"type":"number","name":"stock","label":"Stock","default":0}', $numRaw);

        $unset = new ToggleField(name: 'on', label: 'On');
        /** @var stdClass $unsetObj */
        $unsetObj = json_decode(Json::encode($unset), false, 512, JSON_THROW_ON_ERROR);
        $this->assertObjectNotHasProperty('default', $unsetObj);
    }

    public function test_empty_maps_encode_as_json_objects_and_preserve_numeric_string_keys(): void
    {
        $this->assertSame('{}', Json::encode(new GlobalSearchConfig));
        $this->assertSame('{"hits":[]}', Json::encode(new GlobalSearchResponse(hits: [])));
        $this->assertSame('{}', Json::encode(new RecordInput));
        $this->assertSame('{"form":{}}', Json::encode(new OptionsRequest(form: [])));
        $this->assertSame('{"form":{},"item":{}}', Json::encode(new OptionsRequest(form: [], item: [])));

        $rec = new Record(
            key: '1',
            data: [],
            can: new RowCan(update: true, delete: false),
            multi_labels: ['tag_ids' => ['0' => 'Mặc định', '1' => 'Bán chạy']],
        );
        $recRaw = Json::encode($rec);
        JsonSchema::assert('Record', $recRaw);
        /** @var stdClass $recObj */
        $recObj = json_decode($recRaw, false, 512, JSON_THROW_ON_ERROR);
        $this->assertInstanceOf(stdClass::class, $recObj->data);
        $this->assertInstanceOf(stdClass::class, $recObj->multi_labels->tag_ids);
        $this->assertSame('Mặc định', $recObj->multi_labels->tag_ids->{'0'});

        $info = new InfolistRecord(key: '1', data: [], can: new RowCan(update: false, delete: false));
        $infoRaw = Json::encode($info);
        JsonSchema::assert('InfolistRecord', $infoRaw);
        JsonTreeAssert::assertSameJson($this, '{"key":"1","data":{},"can":{"update":false,"delete":false}}', $infoRaw);
    }

    public function test_section_form_and_field_span_round_trip_and_reject_invalid_values(): void
    {
        $fsSec = new Section(
            fields: [],
            title: 'Chi tiết',
            columns: 3,
            items: [
                new TextField(name: 'name', label: 'Tên', span: 2),
                new Fieldset(
                    title: 'Giá & Kho',
                    fields: [new TextField(name: 'sku', label: 'SKU', span: 1)],
                    columns: 3,
                ),
            ],
        );
        $fsRaw = Json::encode($fsSec);
        JsonSchema::assert('Section', $fsRaw);
        JsonTreeAssert::assertSameJson($this, $fsRaw, Json::encode(Json::decode(Section::class, $fsRaw)));

        $tabForm = new Form(
            sections: [],
            columns: 3,
            tabs: [new FormTab(id: 'thong-tin', label: 'Thông tin', sections: [$fsSec], icon: Icon::Cube)],
        );
        $tabRaw = Json::encode($tabForm);
        JsonSchema::assert('Form', $tabRaw);
        JsonTreeAssert::assertSameJson($this, $tabRaw, Json::encode(Json::decode(Form::class, $tabRaw)));

        foreach ([BuiltinRowAction::restore(), BuiltinRowAction::forceDelete()] as $act) {
            $actRaw = Json::encode($act);
            JsonSchema::assert('RowAction', $actRaw);
            JsonTreeAssert::assertSameJson($this, $actRaw, Json::encode(Json::decode(RowAction::class, $actRaw)));
        }
        foreach ([BuiltinBulkAction::bulkRestore(), BuiltinBulkAction::bulkForceDelete()] as $act) {
            $actRaw = Json::encode($act);
            JsonSchema::assert('BulkAction', $actRaw);
            JsonTreeAssert::assertSameJson($this, $actRaw, Json::encode(Json::decode(BulkAction::class, $actRaw)));
        }

        foreach (['"full"' => 'full', '1' => 1, '2' => 2, '3' => 3, '4' => 4] as $jsonSpan => $phpSpan) {
            /** @var 'full'|1|2|3|4 $phpSpan */
            $f = new TextField(name: 'a', label: 'A', span: $phpSpan);
            $fRaw = Json::encode($f);
            $this->assertStringContainsString('"span":'.$jsonSpan, $fRaw);
            $this->assertSame($phpSpan, Json::decode(TextField::class, $fRaw)->span);
        }

        foreach (['0', '5', '1.5', '"half"', 'true', 'null'] as $badSpan) {
            try {
                Json::decode(TextField::class, '{"type":"text","name":"a","label":"A","span":'.$badSpan.'}');
                $this->fail("Expected FieldSpan to reject {$badSpan}");
            } catch (SchemaException) {
            }
        }
    }
}
