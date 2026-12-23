<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Infolists;

use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use stdClass;
use Tinoleaf\Infolists\Entries\BadgeEntry;
use Tinoleaf\Infolists\Entries\BooleanEntry;
use Tinoleaf\Infolists\Entries\DateEntry;
use Tinoleaf\Infolists\Entries\Entry;
use Tinoleaf\Infolists\Entries\ImageEntry;
use Tinoleaf\Infolists\Entries\JsonEntry;
use Tinoleaf\Infolists\Entries\MoneyEntry;
use Tinoleaf\Infolists\Entries\NumberEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\EntrySpan;
use Tinoleaf\Schema\Json;
use Tinoleaf\Tests\Schema\JsonTreeAssert;
use Tinoleaf\Tests\Support\JsonSchema;

final class InfolistBuilderTest extends TestCase
{
    public function test_compiled_infolist_matches_all_kinds_fixture(): void
    {
        $fixture = $this->loadFixture('page.all-kinds.json');

        $infolist = Infolist::make()
            ->columns(2)
            ->section(
                InfolistSection::make('All entries')
                    ->description('One of each.')
                    ->columns(2)
                    ->entry(
                        TextEntry::make('title')
                            ->mono()
                            ->copyable()
                            ->placeholder('Untitled')
                            ->url(static fn (object $item): string => '/admin/items/1/download')
                            ->download(),
                    )
                    ->entry(NumberEntry::make('weight')->decimals(2)->suffix('kg'))
                    ->entry(MoneyEntry::make('amount')->currency('USD')->decimals(2)->inWords())
                    ->entry(BadgeEntry::make('state')->option('on', 'On', Color::Success))
                    ->entry(BooleanEntry::make('enabled')->trueLabel('Yes')->falseLabel('No'))
                    ->entry(DateEntry::make('due_on')->label('Due')->date()->columnSpanFull()->lunar())
                    ->entry(ImageEntry::make('photo')->multiple()->columnSpanFull())
                    ->entry(JsonEntry::make('metadata')->columnSpanFull()->placeholder('Empty')),
            )
            ->section(
                InfolistSection::make('Meta')
                    ->aside()
                    ->entry(DateEntry::make('starts_at')->label('Starts')),
            );

        $schema = $infolist->toSchema();
        $this->assertNotNull($schema);

        $json = Json::encode($schema);
        JsonSchema::assert('Infolist', $json);
        // The v1.21 app entry has no PHP builder.
        /** @var array{sections: list<array{entries: list<array{type: string}>}>} $expected */
        $expected = $fixture['infolist'];
        foreach ($expected['sections'] as $i => $section) {
            $expected['sections'][$i]['entries'] = array_values(array_filter(
                $section['entries'],
                static fn (array $entry): bool => $entry['type'] !== 'app',
            ));
        }
        JsonTreeAssert::assertSameJson($this, $this->encode($expected), $json, 'all-kinds infolist');
    }

    public function test_compiled_infolist_matches_shop_order_view_fixture(): void
    {
        $fixture = $this->loadFixture('page.shop-order-view.json');

        $infolist = Infolist::make()
            ->columns(2)
            ->section(
                InfolistSection::make('Thông tin đơn hàng')
                    ->columns(2)
                    ->entry(TextEntry::make('code')->label('Mã đơn')->mono()->copyable())
                    ->entry(
                        TextEntry::make('customer_id')
                            ->label('Khách hàng')
                            ->relationship('customer', 'name')
                            ->placeholder('Khách lẻ'),
                    )
                    ->entry(
                        BadgeEntry::make('status')
                            ->label('Trạng thái')
                            ->option('new', 'Chờ xử lý', Color::Warning)
                            ->option('ship', 'Đang giao', Color::Info)
                            ->option('done', 'Hoàn tất', Color::Success)
                            ->option('cancel', 'Đã huỷ', Color::Danger),
                    )
                    ->entry(
                        BooleanEntry::make('paid')
                            ->label('Thanh toán')
                            ->trueLabel('Đã thanh toán')
                            ->falseLabel('Chưa thanh toán'),
                    )
                    ->entry(DateEntry::make('placed_at')->label('Đặt lúc')->columnSpanFull()),
            )
            ->section(
                InfolistSection::make('Giá trị đơn')
                    ->aside()
                    ->entry(NumberEntry::make('items_count')->label('Số món')->suffix('món'))
                    ->entry(MoneyEntry::make('total')->label('Tổng tiền')),
            );

        $schema = $infolist->toSchema();
        $this->assertNotNull($schema);

        $json = Json::encode($schema);
        JsonSchema::assert('Infolist', $json);
        JsonTreeAssert::assertSameJson($this, $this->encode($fixture['infolist']), $json, 'shop-order-view infolist');
    }

    public function test_compiled_infolist_matches_shop_product_view_download_fixture(): void
    {
        $fixture = $this->loadFixture('page.shop-product-view-download.json');

        $infolist = Infolist::make()
            ->columns(2)
            ->section(
                InfolistSection::make('Thông tin sản phẩm')
                    ->columns(2)
                    ->entry(TextEntry::make('name')->label('Tên sản phẩm'))
                    ->entry(TextEntry::make('sku')->label('Mã sản phẩm')->mono()->copyable())
                    ->entry(MoneyEntry::make('price')->label('Giá bán'))
                    ->entry(
                        TextEntry::make('original_image')
                            ->label('Ảnh gốc')
                            ->placeholder('Chưa có tệp')
                            ->url(static fn (object $p): string => '/admin/_files/products/1/image_path')
                            ->download(),
                    ),
            );

        $schema = $infolist->toSchema();
        $this->assertNotNull($schema);

        $json = Json::encode($schema);
        JsonSchema::assert('Infolist', $json);
        JsonTreeAssert::assertSameJson($this, $this->encode($fixture['infolist']), $json, 'shop-product-view-download');
    }

    public function test_compiled_infolist_matches_shop_product_view_json_fixture(): void
    {
        $fixture = $this->loadFixture('page.shop-product-view-json.json');

        $infolist = Infolist::make()
            ->columns(2)
            ->section(
                InfolistSection::make('Thông tin sản phẩm')
                    ->columns(2)
                    ->entry(TextEntry::make('name')->label('Tên sản phẩm'))
                    ->entry(TextEntry::make('sku')->label('Mã sản phẩm')->mono()->copyable())
                    ->entry(MoneyEntry::make('price')->label('Giá bán'))
                    ->entry(
                        JsonEntry::make('specs')
                            ->label('Thuộc tính kỹ thuật')
                            ->columnSpanFull()
                            ->placeholder('Chưa khai báo thuộc tính'),
                    )
                    ->entry(
                        JsonEntry::make('extra_metadata')
                            ->label('Dữ liệu mở rộng')
                            ->columnSpanFull()
                            ->placeholder('Trống'),
                    ),
            );

        $schema = $infolist->toSchema();
        $this->assertNotNull($schema);

        $json = Json::encode($schema);
        JsonSchema::assert('Infolist', $json);
        JsonTreeAssert::assertSameJson($this, $this->encode($fixture['infolist']), $json, 'shop-product-view-json');
    }

    public function test_entry_builder_defaults_and_omitted_optionals(): void
    {
        $cases = [
            ['TextEntry', TextEntry::make('title'), ['type' => 'text', 'name' => 'title', 'label' => 'Title']],
            ['TextEntry', TextEntry::make('customer_id')->relationship(stdClass::class, 'name'), ['type' => 'text', 'name' => 'customer.name', 'label' => 'Customer']],
            ['NumberEntry', NumberEntry::make('stock'), ['type' => 'number', 'name' => 'stock', 'label' => 'Stock']],
            ['MoneyEntry', MoneyEntry::make('amount'), ['type' => 'money', 'name' => 'amount', 'label' => 'Amount', 'currency' => 'VND']],
            ['MoneyEntry', MoneyEntry::make('amount')->decimals(0), ['type' => 'money', 'name' => 'amount', 'label' => 'Amount', 'currency' => 'VND', 'decimals' => 0]],
            ['BooleanEntry', BooleanEntry::make('enabled'), ['type' => 'boolean', 'name' => 'enabled', 'label' => 'Enabled']],
            ['DateEntry', DateEntry::make('due_on')->date(), ['type' => 'date', 'name' => 'due_on', 'label' => 'Due on', 'format' => 'date']],
            ['DateEntry', DateEntry::make('published_at'), ['type' => 'date', 'name' => 'published_at', 'label' => 'Published at', 'format' => 'datetime']],
            ['ImageEntry', ImageEntry::make('image_path'), ['type' => 'image', 'name' => 'image_path', 'label' => 'Image path']],
            ['JsonEntry', JsonEntry::make('specs'), ['type' => 'json', 'name' => 'specs', 'label' => 'Specs']],
        ];

        foreach ($cases as [$def, $entry, $want]) {
            $json = Json::encode($entry->toSchema());
            JsonSchema::assert($def, $json);
            JsonSchema::assert('Entry', $json);
            JsonTreeAssert::assertSameJson($this, $this->encode($want), $json, $def);
        }

        $badgeEmpty = Json::encode(BadgeEntry::make('status')->toSchema());
        $this->assertSame(['type' => 'badge', 'name' => 'status', 'label' => 'Status', 'options' => []], $this->decode($badgeEmpty));

        $badge = BadgeEntry::make('status')->options([
            new BadgeOption(value: 'new', label: 'Mới', color: Color::Warning),
        ]);
        JsonSchema::assert('BadgeEntry', Json::encode($badge->toSchema()));
        $this->assertCount(1, $badge->getOptions());
    }

    public function test_infolist_empty_and_section_auto_grouping(): void
    {
        $empty = Infolist::make();
        $this->assertTrue($empty->isEmpty());
        $this->assertNull($empty->toSchema());

        $emptySection = Infolist::make()->section(InfolistSection::make('Empty'));
        $this->assertTrue($emptySection->isEmpty());
        $this->assertNull($emptySection->toSchema());

        // Consecutive top-level entries group into a single untitled section.
        $grouped = Infolist::make()
            ->entry(TextEntry::make('name'))
            ->entry(TextEntry::make('sku'))
            ->section(InfolistSection::make('Meta')->aside()->entry(DateEntry::make('created_at')))
            ->entries([
                NumberEntry::make('stock'),
                MoneyEntry::make('price'),
            ]);

        $this->assertFalse($grouped->isEmpty());
        $sections = $grouped->getSections();
        $this->assertCount(3, $sections);
        $this->assertNull($sections[0]->getTitle());
        $this->assertCount(2, $sections[0]->getEntries());
        $this->assertSame('Meta', $sections[1]->getTitle());
        $this->assertTrue($sections[1]->isAside());
        $this->assertNull($sections[2]->getTitle());
        $this->assertCount(2, $sections[2]->getEntries());
        $this->assertCount(5, $grouped->allEntries());

        $schema = $grouped->toSchema();
        $this->assertNotNull($schema);
        JsonSchema::assert('Infolist', Json::encode($schema));
    }

    public function test_infolist_and_entry_metadata_getters(): void
    {
        $date = DateEntry::make('placed_at');
        $this->assertSame(DateFormat::Datetime, $date->getFormat());
        $this->assertFalse($date->hasExplicitFormat());
        $date->date();
        $this->assertSame(DateFormat::Date, $date->getFormat());
        $this->assertTrue($date->hasExplicitFormat());
        $date->datetime();
        $this->assertSame(DateFormat::Datetime, $date->getFormat());

        $text = TextEntry::make('customer_id')
            ->label('Khách hàng')
            ->mono()
            ->copyable()
            ->placeholder('Khách lẻ')
            ->relationship('customer', 'name')
            ->columnSpanFull();

        $this->assertSame('customer_id', $text->column());
        $this->assertSame('customer.name', $text->name());
        $this->assertSame('Khách hàng', $text->resolvedLabel());
        $this->assertTrue($text->isMono());
        $this->assertTrue($text->isCopyable());
        $this->assertSame('Khách lẻ', $text->getPlaceholder());
        $this->assertSame('customer', $text->getRelationship()?->target);
        $this->assertSame(EntrySpan::Full, $text->getSpan());

        // Out-of-range column counts stay readable on getters for PanelChecker.
        $this->assertSame(4, Infolist::make()->columns(4)->getColumns());
        $this->assertSame(5, InfolistSection::make('Main')->columns(5)->getColumns());
    }

    public function test_text_entry_url_and_download_modes(): void
    {
        $pageEntry = TextEntry::make('code')->url(static fn (object $r): string => '/admin/orders/1');
        $this->assertNotNull($pageEntry->getUrlResolver());
        $this->assertFalse($pageEntry->isDownload());
        $pageJson = Json::encode($pageEntry->toSchema());
        JsonSchema::assert('TextEntry', $pageJson);
        $this->assertSame('page', $this->decode($pageJson)['link']);

        $dlEntry = TextEntry::make('image_path')
            ->url(static fn (object $r): string => '/admin/_files/products/1/image_path')
            ->download();
        $this->assertTrue($dlEntry->isDownload());
        $dlJson = Json::encode($dlEntry->toSchema());
        JsonSchema::assert('TextEntry', $dlJson);
        $this->assertSame('download', $this->decode($dlJson)['link']);

        // Download without URL does not emit link in schema, while preserving isDownload() for PanelChecker.
        $dlOnly = TextEntry::make('image_path')->download();
        $this->assertTrue($dlOnly->isDownload());
        $this->assertNull($dlOnly->getUrlResolver());
        $this->assertArrayNotHasKey('link', $this->decode(Json::encode($dlOnly->toSchema())));
    }

    /** @return iterable<string, array{?string, ?string}> */
    public static function linkUrlCases(): iterable
    {
        yield 'ok_order' => ['/admin/orders/1', '/admin/orders/1'];
        yield 'ok_root' => ['/', '/'];
        yield 'ok_max_len' => ['/'.str_repeat('a', 2047), '/'.str_repeat('a', 2047)];
        yield 'null_url' => [null, null];
        yield 'empty_url' => ['', null];
        yield 'bad_js' => ['javascript:alert(1)', null];
        yield 'bad_proto_rel' => ['//evil.example', null];
        yield 'bad_backslash' => ['/a\\b', null];
        yield 'bad_space' => ['/a b', null];
        yield 'bad_http' => ['http://x', null];
        yield 'bad_too_long' => ['/'.str_repeat('a', 2048), null];
        yield 'bad_tab' => ["/a\tb", null];
        yield 'bad_newline' => ["/a\nb", null];
        yield 'bad_nul' => ["/a\x00b", null];
        yield 'bad_del' => ["/a\x7fb", null];
    }

    #[DataProvider('linkUrlCases')]
    public function test_text_entry_resolve_safe_url_enforces_url_rule(?string $raw, ?string $expected): void
    {
        $entry = TextEntry::make('title')->url(static fn (object $record): ?string => $raw);
        $record = new stdClass;

        $this->assertSame($raw === '' ? null : $raw, $entry->resolveUrl($record));
        $this->assertSame($expected, $entry->resolveSafeUrl($record));
    }

    public function test_entry_builders_reject_empty_names(): void
    {
        $factories = [
            static fn (): Entry => TextEntry::make(''),
            static fn (): Entry => NumberEntry::make('   '),
            static fn (): Entry => MoneyEntry::make(''),
            static fn (): Entry => BadgeEntry::make(''),
            static fn (): Entry => BooleanEntry::make(''),
            static fn (): Entry => DateEntry::make(''),
            static fn (): Entry => ImageEntry::make(''),
            static fn (): Entry => JsonEntry::make(''),
            static fn (): Entry => TextEntry::make('customer_id')->relationship('', 'name'),
        ];

        foreach ($factories as $i => $factory) {
            try {
                $factory();
                $this->fail("Expected InvalidArgumentException for entry factory #{$i}");
            } catch (InvalidArgumentException) {
                $this->addToAssertionCount(1);
            }
        }
    }

    /** @return array<string, mixed> */
    private function loadFixture(string $filename): array
    {
        $raw = (string) file_get_contents(JsonSchema::schemaDirectory().'/fixtures/'.$filename);

        /** @var array<string, mixed> */
        return json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    }

    /** @return array<string, mixed> */
    private function decode(string $json): array
    {
        /** @var array<string, mixed> */
        return json_decode($json, true, 512, JSON_THROW_ON_ERROR);
    }

    /** @param  array<string, mixed>  $data */
    private function encode(array $data): string
    {
        return json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }
}
