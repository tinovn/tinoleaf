<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Schema;

use PHPUnit\Framework\TestCase;
use Tinoleaf\Schema\ActionRequest;
use Tinoleaf\Schema\ActionResult;
use Tinoleaf\Schema\AttachRequest;
use Tinoleaf\Schema\Brand;
use Tinoleaf\Schema\BulkAction;
use Tinoleaf\Schema\BulkActionRequest;
use Tinoleaf\Schema\CellUpdateRequest;
use Tinoleaf\Schema\ChartVariant;
use Tinoleaf\Schema\ChartWidget;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\ChoiceWithDescription;
use Tinoleaf\Schema\ClusterNav;
use Tinoleaf\Schema\ClusterSection;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Column;
use Tinoleaf\Schema\ConditionOp;
use Tinoleaf\Schema\ContextChoices;
use Tinoleaf\Schema\ContextOption;
use Tinoleaf\Schema\CsvExportSpec;
use Tinoleaf\Schema\CsvImportColumn;
use Tinoleaf\Schema\CsvImportSpec;
use Tinoleaf\Schema\CustomAction;
use Tinoleaf\Schema\DateRangeFilter;
use Tinoleaf\Schema\DetachRequest;
use Tinoleaf\Schema\EmptyState;
use Tinoleaf\Schema\EmptyStateAction;
use Tinoleaf\Schema\Entry;
use Tinoleaf\Schema\Field;
use Tinoleaf\Schema\FieldCondition;
use Tinoleaf\Schema\Fieldset;
use Tinoleaf\Schema\FileItem;
use Tinoleaf\Schema\FileUploadField;
use Tinoleaf\Schema\Filter;
use Tinoleaf\Schema\FilterQuery;
use Tinoleaf\Schema\FilterRule;
use Tinoleaf\Schema\FilterRuleOp;
use Tinoleaf\Schema\Form;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\InfolistRecord;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\ListKpiItemData;
use Tinoleaf\Schema\ListKpisData;
use Tinoleaf\Schema\ListKpiSpec;
use Tinoleaf\Schema\ListKpisSpec;
use Tinoleaf\Schema\LoginHero;
use Tinoleaf\Schema\Me;
use Tinoleaf\Schema\NavItem;
use Tinoleaf\Schema\Notification;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Schema\Options;
use Tinoleaf\Schema\OptionsRequest;
use Tinoleaf\Schema\RadioField;
use Tinoleaf\Schema\Record;
use Tinoleaf\Schema\RecordConflictError;
use Tinoleaf\Schema\RecordInput;
use Tinoleaf\Schema\ReorderRequest;
use Tinoleaf\Schema\RepeaterField;
use Tinoleaf\Schema\RepeaterItem;
use Tinoleaf\Schema\Row;
use Tinoleaf\Schema\RowAction;
use Tinoleaf\Schema\RowCan;
use Tinoleaf\Schema\Saved;
use Tinoleaf\Schema\SchemaException;
use Tinoleaf\Schema\Section;
use Tinoleaf\Schema\SectionItem;
use Tinoleaf\Schema\SelectFilter;
use Tinoleaf\Schema\Stat;
use Tinoleaf\Schema\StatFormat;
use Tinoleaf\Schema\Table;
use Tinoleaf\Schema\TernaryFilter;
use Tinoleaf\Schema\TextColumn;
use Tinoleaf\Schema\TextEntry;
use Tinoleaf\Schema\TextField;
use Tinoleaf\Schema\TextLink;
use Tinoleaf\Schema\VnTextFormat;
use Tinoleaf\Schema\Widget;
use Tinoleaf\Tests\Support\JsonSchema;

final class VersionFeaturesAndErrorsTest extends TestCase
{
    public function test_scalars_and_field_values_preserve_large_64bit_integers_and_reject_invalid_shapes(): void
    {
        $bigInt = 9007199254740993; // 2^53 + 1

        $row = new Row(
            _key: '1',
            _can: new RowCan(update: true, delete: false),
            values: [
                'big' => $bigInt,
                'ratio' => 2.5,
                'label' => 'Bánh',
                'active' => true,
                'empty' => null,
            ],
        );
        $rowRaw = Json::encode($row);
        JsonSchema::assert('Row', $rowRaw);
        $decodedRow = Json::decode(Row::class, $rowRaw);
        $this->assertSame($bigInt, $decodedRow->values['big']);
        $this->assertSame(2.5, $decodedRow->values['ratio']);
        $this->assertNull($decodedRow->values['empty']);

        foreach (['[1, 2]', '{"a": 1}'] as $badScalar) {
            try {
                Json::decode(Row::class, '{"_key":"1","_can":{"update":true,"delete":false},"bad":'.$badScalar.'}');
                $this->fail("Expected Row Scalar to reject {$badScalar}");
            } catch (SchemaException) {
            }
        }

        try {
            Json::encode(new Row(_key: '1', _can: new RowCan(update: true, delete: false), values: ['nan' => NAN]));
            $this->fail('Expected non-finite float to fail encoding');
        } catch (SchemaException) {
        }

        $rawRecord = '{"key":"1","data":{"big":9007199254740993,"empty_list":[],"option_groups":[{"code":"size","locked":true,"name":"Kích cỡ","tags":["moi"],"values":[{"code":"s","label":"Nhỏ","locked":true,"price":15000}]},{"name":"Trống","values":[]}],"ratio":2.5,"note":null},"can":{"update":true,"delete":false}}';
        $rec = Json::decode(Record::class, $rawRecord);
        $this->assertSame($bigInt, $rec->data['big']);
        $recBack = Json::encode($rec);
        JsonSchema::assert('Record', $recBack);
        JsonTreeAssert::assertSameJson($this, $rawRecord, $recBack);

        foreach ([
            '{"a":1}',
            '[1,2]',
            '[null]',
            '["a",null]',
            '["a",{"label":"S"}]',
            '[{"label":"S"},null]',
            '[{"nested":{"bad":true}}]',
            '[{"bad":[1,2]}]',
        ] as $badFv) {
            try {
                Json::decode(RecordInput::class, '{"f":'.$badFv.'}');
                $this->fail("Expected FieldValue to reject {$badFv}");
            } catch (SchemaException) {
            }
        }
    }

    public function test_numeric_record_keys_are_rejected_by_codec_and_json_schema(): void
    {
        foreach ([
            [Me::class, 'Me', '{"id":1,"name":"A","email":"a@example.vn"}'],
            [Saved::class, 'Saved', '{"key":12}'],
            [Row::class, 'Row', '{"_key":1,"_can":{"update":true,"delete":false}}'],
            [BulkActionRequest::class, 'BulkActionRequest', '{"ids":[1,2]}'],
        ] as [$class, $def, $badJson]) {
            $this->assertNotSame([], JsonSchema::check($def, $badJson));
            try {
                Json::decode($class, $badJson);
                $this->fail("Expected {$def} to reject numeric record key");
            } catch (SchemaException) {
            }
        }
    }

    public function test_unknown_and_mismatched_node_types_fail_naming_the_type(): void
    {
        $cases = [
            [Column::class, '{"type":"chart","name":"rev","label":"Revenue"}', 'chart'],
            [Table::class, '{"columns":[{"type":"chart","name":"rev","label":"Revenue"}]}', 'chart'],
            [TextColumn::class, '{"type":"chart","name":"rev","label":"Revenue"}', 'chart'],
            [Filter::class, '{"type":"geo_fence","name":"at","label":"At"}', 'geo_fence'],
            [Field::class, '{"type":"file","name":"photo","label":"Photo"}', 'file'],
            [SectionItem::class, '{"type":"file","name":"photo","label":"Photo"}', 'file'],
            [Fieldset::class, '{"type":"text","title":"Giá","fields":[]}', 'text'],
            [Entry::class, '{"type":"sparkline","name":"trend","label":"Xu hướng"}', 'sparkline'],
            [Widget::class, '{"type":"calendar","id":"rev"}', 'calendar'],
            [RowAction::class, '{"type":"archive"}', 'archive'],
            [BulkAction::class, '{"type":"bulk_archive"}', 'bulk_archive'],
            [CustomAction::class, '{"type":"edit","name":"x","label":"X"}', 'edit'],
        ];

        foreach ($cases as [$target, $json, $expectedType]) {
            try {
                Json::decode($target, $json);
                $this->fail("Expected {$target} to fail on type {$expectedType}");
            } catch (SchemaException $e) {
                $this->assertStringContainsString($expectedType, $e->getMessage());
            }
        }
    }

    public function test_v1_4_to_v1_13_types_round_trip_and_preserve_edge_values(): void
    {
        $condCases = [
            [new FieldCondition('on_sale', ConditionOp::Eq, value: false), '{"field":"on_sale","op":"eq","value":false}'],
            [new FieldCondition('price', ConditionOp::Neq, value: 0), '{"field":"price","op":"neq","value":0}'],
            [new FieldCondition('big_id', ConditionOp::Eq, value: 9007199254740993), '{"field":"big_id","op":"eq","value":9007199254740993}'],
            [new FieldCondition('ratio', ConditionOp::Eq, value: 2.5), '{"field":"ratio","op":"eq","value":2.5}'],
            [new FieldCondition('status', ConditionOp::In, values: ['archived', 1, true]), '{"field":"status","op":"in","values":["archived",1,true]}'],
            [new FieldCondition('note', ConditionOp::Filled), '{"field":"note","op":"filled"}'],
            [new FieldCondition('note', ConditionOp::Blank), '{"field":"note","op":"blank"}'],
        ];
        foreach ($condCases as [$cond, $want]) {
            $raw = Json::encode($cond);
            $this->assertSame($want, $raw);
            JsonSchema::assert('FieldCondition', $raw);
            $this->assertSame($want, Json::encode(Json::decode(FieldCondition::class, $raw)));
        }

        foreach (['null', '[1]', '{"a":1}'] as $badCondVal) {
            try {
                Json::decode(FieldCondition::class, '{"field":"x","op":"eq","value":'.$badCondVal.'}');
                $this->fail("Expected FieldCondition.value to reject {$badCondVal}");
            } catch (SchemaException) {
            }
        }

        $rep = new RepeaterField(
            name: 'values',
            label: 'Giá trị',
            fields: [new TextField(name: 'label', label: 'Nhãn', required: true, max_length: 40)],
            visible_when: new FieldCondition('display', ConditionOp::In, values: ['buttons', 'dropdown']),
            span: 'full',
            default: [new RepeaterItem(['label' => '20 cm'])],
            add_label: 'Thêm giá trị',
            item_key: 'code',
            item_label: 'label',
            lock_field: 'locked',
            reorderable: true,
            min_items: 0,
            max_items: 30,
            columns: 2,
        );
        $repRaw = Json::encode($rep);
        JsonSchema::assert('RepeaterField', $repRaw);
        JsonTreeAssert::assertSameJson($this, $repRaw, Json::encode(Json::decode(RepeaterField::class, $repRaw)));

        $zeroFile = new FileItem(value: 'docs/empty.txt', url: '/admin/_files/docs/1/file', size: 0);
        $zeroFileRaw = Json::encode($zeroFile);
        JsonSchema::assert('FileItem', $zeroFileRaw);
        $this->assertSame(0, Json::decode(FileItem::class, $zeroFileRaw)->size);

        $opts200 = new Options(data: array_map(
            static fn (int $i): Choice => new Choice((string) $i, 'Mục '.$i),
            range(1, 200),
        ));
        JsonSchema::assert('Options', Json::encode($opts200));

        $fullOptsReq = new OptionsRequest(
            form: ['name' => 'Bánh kem dâu', 'big_id' => 9007199254740993, 'nested' => (object) ['a' => [1, true, null]]],
            record: '1',
            action: 'assign-variant',
            item: [],
            item_index: [2, 0],
            q: 'dâu',
        );
        $fullOptsRaw = Json::encode($fullOptsReq);
        JsonSchema::assert('OptionsRequest', $fullOptsRaw);
        JsonTreeAssert::assertSameJson($this, $fullOptsRaw, Json::encode(Json::decode(OptionsRequest::class, $fullOptsRaw)));

        $samples = [
            ['AttachRequest', new AttachRequest(id: '42')],
            ['DetachRequest', new DetachRequest(ids: ['1', '2'])],
            ['ReorderRequest', new ReorderRequest(keys: ['12', '7', '19'])],
            ['CsvExportSpec', new CsvExportSpec(max_rows: 10000)],
            ['CsvImportSpec', new CsvImportSpec(max_rows: 1000, max_kb: 2048, columns: [
                new CsvImportColumn('sku', 'SKU', required: true),
                new CsvImportColumn('stock', 'Tồn kho'),
            ])],
            ['SelectFilter', new SelectFilter(name: 'status', label: 'Trạng thái', default: 'pending')],
            ['TernaryFilter', new TernaryFilter(name: 'paid', label: 'Thanh toán', default: false)],
            ['DateRangeFilter', new DateRangeFilter(name: 'placed_at', label: 'Ngày đặt', presets: true)],
            ['FilterQuery', new FilterQuery(match: 'any', rules: [
                new FilterRule(field: 'total', op: FilterRuleOp::Gte, value: 200000),
                new FilterRule(field: 'note', op: FilterRuleOp::IsEmpty),
            ])],
            ['TextColumn', new TextColumn(name: 'code', label: 'Mã', mono: true, limit: 40, link: TextLink::Page)],
            ['TextEntry', new TextEntry(name: 'file', label: 'Tệp', link: TextLink::Download)],
            ['CustomAction', new CustomAction(name: 'go', label: 'Đi', icon: Icon::Tag, color: Color::Info, link: true, url: '/admin/tags')],
            ['EmptyState', new EmptyState(title: 'Trống', action: new EmptyStateAction(label: 'Xem nhãn', url: '/admin/tags'))],
            ['Brand', new Brand(name: 'Bếp & Kho', logo_url: '/logo.svg', color: '#0f766e', chrome_color: '#134e4a', login_scene: true)],
            ['LoginHero', new LoginHero(image_url: '/images/hero.svg')],
            ['ClusterNav', new ClusterNav(slug: 'cai-dat', label: 'Cài đặt', sections: [
                new ClusterSection(items: [new NavItem(label: 'Nhãn', page: 'tags', badge: 0)]),
            ])],
            ['ContextChoices', new ContextChoices(value: null, options: [new ContextOption('q1', 'Quận 1')], all_label: 'Tất cả')],
            ['ContextChoices', new ContextChoices(value: 'q1', options: [])],
            ['ActionResult', new ActionResult(
                notification: new Notification(NotificationStatus::Success, 'Đã điền'),
                fill_form: ['big_id' => 9007199254740993, 'tags' => ['a', 'b']],
            )],
            ['RecordConflictError', new RecordConflictError(
                message: 'Bản ghi đã thay đổi.',
                current_version: 'v1:8f3c1e09b2a44d719c6e5a013b8f24d9',
            )],
            ['Record', new Record(
                key: '1',
                data: ['name' => 'Cà phê'],
                can: new RowCan(update: true, delete: false),
                version: 'v1:8f3c1e09b2a44d719c6e5a013b8f24d9',
            )],
            ['InfolistRecord', new InfolistRecord(
                key: '1',
                data: ['name' => 'Cà phê'],
                can: new RowCan(view: true, update: true, delete: false),
                version: 'v1:8f3c1e09b2a44d719c6e5a013b8f24d9',
            )],
            ['Row', new Row(
                _key: '1',
                _can: new RowCan(update: true, delete: false),
                values: ['name' => 'Cà phê'],
                _version: 'v1:8f3c1e09b2a44d719c6e5a013b8f24d9',
            )],
            ['CellUpdateRequest', new CellUpdateRequest(
                column: 'price',
                value: 195000,
                expected_version: 'v1:8f3c1e09b2a44d719c6e5a013b8f24d9',
            )],
            ['ActionRequest', new ActionRequest(
                key: '1',
                expected_version: 'v1:8f3c1e09b2a44d719c6e5a013b8f24d9',
            )],
            ['TextField', new TextField(
                name: 'phone',
                label: 'SĐT',
                vn_format: VnTextFormat::Phone,
                phone_e164: true,
            )],
            ['ChartWidget', new ChartWidget(
                id: 'orders-by-status',
                title: 'Tỷ trọng đơn',
                variant: ChartVariant::Donut,
                table_view: true,
                csv_download: true,
            )],
            ['Stat', new Stat(
                label: 'Doanh thu',
                value: 140570000,
                format: StatFormat::Money,
                currency: 'VND',
                sparkline: [12500000, 18400000, 28000000],
            )],
        ];

        foreach ($samples as [$def, $instance]) {
            $raw = Json::encode($instance);
            JsonSchema::assert($def, $raw);
            JsonTreeAssert::assertSameJson($this, $raw, Json::encode(Json::decode($def, $raw)), $def);
        }
    }

    public function test_v1_20_contract_types_round_trip_and_reject_invalid_payloads(): void
    {
        $samples = [
            ['Form', new Form(
                sections: [
                    new Section(
                        fields: [
                            new RadioField(
                                name: 'display_mode',
                                label: 'Kiểu hiển thị',
                                options: [
                                    new ChoiceWithDescription(
                                        value: 'featured',
                                        label: 'Nổi bật',
                                        description: 'Ưu tiên đầu danh sách',
                                        icon: Icon::Crown,
                                        color: Color::Warning,
                                    ),
                                ],
                                buttons: true,
                                keep_on_create_another: true,
                            ),
                            new FileUploadField(
                                name: 'photos',
                                label: 'Ảnh',
                                max_kb: 5120,
                                accept: ['image/jpeg', 'image/png'],
                                no_constraints_hint: true,
                            ),
                        ],
                        title: 'Sản phẩm',
                    ),
                ],
                columns: 2,
                create_another: true,
                no_unsaved_warning: true,
                no_floating_save_bar: true,
            )],
            ['ListKpisSpec', new ListKpisSpec(
                items: [
                    new ListKpiSpec(
                        id: 'pending',
                        label: 'Chờ xử lý',
                        format: StatFormat::Number,
                        icon: Icon::Clock,
                        color: Color::Warning,
                        filter_tab: 'pending',
                    ),
                    new ListKpiSpec(
                        id: 'cancel-rate',
                        label: 'Tỷ lệ huỷ',
                        format: StatFormat::Percent,
                        decimals: 1,
                    ),
                ],
                charts: [
                    new ChartWidget(
                        id: 'orders-trend',
                        title: 'Xu hướng',
                        variant: ChartVariant::Line,
                    ),
                ],
                charts_label: 'Xem biểu đồ chi tiết',
            )],
            ['ListKpisData', new ListKpisData(
                items: [
                    new ListKpiItemData(id: 'pending', value: 0, note: 'Hôm nay: +3'),
                    new ListKpiItemData(id: 'cancel-rate', error: true),
                ],
            )],
            ['Table', new Table(
                columns: [new TextColumn(name: 'name', label: 'Tên')],
                quick_view: true,
            )],
            ['InfolistRecord', new InfolistRecord(
                key: '1',
                data: ['name' => 'Lan Nguyễn'],
                can: new RowCan(update: true, delete: false, view: true),
                title: 'Lan Nguyễn',
                actions: [
                    new CustomAction(
                        name: 'upgrade-vip',
                        label: 'Nâng hạng',
                        icon: Icon::Crown,
                        color: Color::Success,
                    ),
                ],
            )],
        ];

        foreach ($samples as [$def, $instance]) {
            $raw = Json::encode($instance);
            JsonSchema::assert($def, $raw);
            JsonTreeAssert::assertSameJson($this, $raw, Json::encode(Json::decode($def, $raw)), $def);
        }

        // Invalid v1.20 payloads rejected by JSON Schema.
        $invalid = [
            ['Form', '{"sections":[{"fields":[{"type":"text","name":"a","label":"A"}]}],"create_another":false}'],
            ['RadioField', '{"type":"radio","name":"r","label":"R","options":[{"value":"a","label":"A"}],"buttons":false}'],
            ['FileUploadField', '{"type":"file_upload","name":"f","label":"F","max_kb":1024,"accept":["image/png"],"keep_on_create_another":true}'],
            ['Table', '{"columns":[{"type":"text","name":"a","label":"A"}],"quick_view":false}'],
            ['ListKpiItemData', '{"id":"pending"}'],
            ['ListKpiItemData', '{"id":"pending","value":1,"error":true}'],
            ['ListKpiItemData', '{"id":"pending","note":"x","error":true}'],
            ['ListKpisData', '{"items":[]}'],
        ];
        foreach ($invalid as [$def, $json]) {
            $this->assertNotSame([], JsonSchema::check($def, $json), "Expected \$defs/{$def} to reject {$json}");
        }

        // Const-true rejection in PHP decoder.
        $this->expectException(SchemaException::class);
        Json::decode(Form::class, '{"sections":[{"fields":[{"type":"text","name":"a","label":"A"}]}],"create_another":false}');
    }
}
