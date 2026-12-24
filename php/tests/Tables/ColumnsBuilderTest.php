<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Tables;

use InvalidArgumentException;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use stdClass;
use Tinoleaf\Infolists\Entries\BadgeEntry;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\ImageRounded;
use Tinoleaf\Schema\Json;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tests\Schema\JsonTreeAssert;
use Tinoleaf\Tests\Support\JsonSchema;

final class ColumnsBuilderTest extends TestCase
{
    public function test_all_kinds_fixture_columns_match_contract(): void
    {
        $fixture = $this->loadFixture('page.all-kinds.json');
        /** @var list<array<string, mixed>> $fixtureColumns */
        $fixtureColumns = $fixture['table']['columns'];
        $wantColumns = array_values(array_map(
            static function (array $col): array {
                unset($col['editable']);

                return $col;
            },
            array_filter(
                $fixtureColumns,
                static fn (array $col): bool => $col['type'] !== 'image',
            ),
        ));

        $cases = [
            [
                'TextColumn',
                TextColumn::make('title')
                    ->sortable()
                    ->searchable()
                    ->hideBelow(Breakpoint::Md)
                    ->description('subtitle')
                    ->mono()
                    ->copyable()
                    ->limit(60)
                    ->url(static fn (object $r): string => '/admin/items/1'),
            ],
            [
                'TextColumn',
                TextColumn::make('phone')->hideBelow(Breakpoint::Xl)->mono()->maskVnPhone(),
            ],
            [
                'NumberColumn',
                NumberColumn::make('weight')->decimals(2)->suffix('kg')->sum()->min()->max(),
            ],
            [
                'MoneyColumn',
                MoneyColumn::make('amount')->currency('USD')->decimals(2)->sum()->avg()->inWords(),
            ],
            [
                'BadgeColumn',
                BadgeColumn::make('state')->option('on', 'On', Color::Success),
            ],
            [
                'ToggleColumn',
                ToggleColumn::make('enabled'),
            ],
            [
                'DateColumn',
                DateColumn::make('due_on')->label('Due')->date()->lunar(),
            ],
        ];

        $this->assertCount(count($wantColumns), $cases);

        foreach ($cases as $i => [$def, $builder]) {
            $json = Json::encode($builder->toSchema());
            JsonSchema::assert($def, $json);
            JsonSchema::assert('Column', $json);
            JsonTreeAssert::assertSameJson($this, $this->encode($wantColumns[$i]), $json, "column {$i} ({$def}) mismatch");
        }
    }

    public function test_shop_products_list_fixture_columns_match_exactly(): void
    {
        $fixture = $this->loadFixture('page.shop-products-list.json');
        /** @var list<array<string, mixed>> $wantColumns */
        $wantColumns = $fixture['table']['columns'];

        $builders = [
            TextColumn::make('name')->label('Sản phẩm')->description('sku')->sortable()->searchable(),
            TextColumn::make('sku')->label('Mã sản phẩm')->mono()->copyable()->searchable()->hideBelow(Breakpoint::Lg),
            TextColumn::make('category_id')->label('Danh mục')->relationship('category', 'name')->hideBelow(Breakpoint::Md),
            MoneyColumn::make('price')->label('Giá bán')->sortable(),
            NumberColumn::make('stock')->label('Tồn kho')->suffix('cái')->sortable(),
            ToggleColumn::make('visible')->label('Hiện'),
        ];

        $this->assertCount(count($wantColumns), $builders);

        foreach ($builders as $i => $builder) {
            $json = Json::encode($builder->toSchema());
            JsonSchema::assert('Column', $json);
            JsonTreeAssert::assertSameJson($this, $this->encode($wantColumns[$i]), $json, "shop-products column {$i} mismatch");
        }
    }

    public function test_shop_orders_link_column_fixture_columns_match_exactly(): void
    {
        $fixture = $this->loadFixture('page.shop-orders-link-column.json');
        /** @var list<array<string, mixed>> $wantColumns */
        $wantColumns = $fixture['table']['columns'];

        $builders = [
            TextColumn::make('code')
                ->label('Mã đơn')
                ->sortable()
                ->searchable()
                ->mono()
                ->url(static fn (object $order): string => '/admin/orders/1'),
            TextColumn::make('customer_id')
                ->label('Khách hàng')
                ->relationship('customer', 'name'),
            BadgeColumn::make('status')
                ->label('Trạng thái')
                ->option('new', 'Chờ xử lý', Color::Warning)
                ->option('done', 'Hoàn tất', Color::Success),
            MoneyColumn::make('total')
                ->label('Tổng tiền')
                ->sortable(),
        ];

        $this->assertCount(count($wantColumns), $builders);

        foreach ($builders as $i => $builder) {
            $json = Json::encode($builder->toSchema());
            JsonSchema::assert('Column', $json);
            JsonTreeAssert::assertSameJson($this, $this->encode($wantColumns[$i]), $json, "shop-orders column {$i} mismatch");
        }
    }

    public function test_defaults_and_omitted_optional_flags(): void
    {
        $textJson = Json::encode(TextColumn::make('title')->toSchema());
        JsonSchema::assert('TextColumn', $textJson);
        $this->assertSame(['type' => 'text', 'name' => 'title', 'label' => 'Title'], $this->decode($textJson));

        $relJson = Json::encode(TextColumn::make('category_id')->relationship(stdClass::class, 'name')->toSchema());
        JsonSchema::assert('TextColumn', $relJson);
        $this->assertSame(['type' => 'text', 'name' => 'category.name', 'label' => 'Category'], $this->decode($relJson));

        $numJson = Json::encode(NumberColumn::make('stock')->toSchema());
        JsonSchema::assert('NumberColumn', $numJson);
        $this->assertSame(['type' => 'number', 'name' => 'stock', 'label' => 'Stock'], $this->decode($numJson));

        $moneyDefault = Json::encode(MoneyColumn::make('compare_at_price')->toSchema());
        JsonSchema::assert('MoneyColumn', $moneyDefault);
        $this->assertSame([
            'type' => 'money',
            'name' => 'compare_at_price',
            'label' => 'Compare at price',
            'currency' => 'VND',
        ], $this->decode($moneyDefault));

        $moneyZeroDecimals = Json::encode(MoneyColumn::make('amount')->decimals(0)->toSchema());
        JsonSchema::assert('MoneyColumn', $moneyZeroDecimals);
        $this->assertSame([
            'type' => 'money',
            'name' => 'amount',
            'label' => 'Amount',
            'currency' => 'VND',
            'decimals' => 0,
        ], $this->decode($moneyZeroDecimals));

        $plain = [
            'type' => 'badge',
            'name' => 'state',
            'label' => 'State',
            'options' => [['value' => 'on', 'label' => 'On', 'color' => 'neutral']],
            'plain' => true,
        ];
        $plainColumn = Json::encode(BadgeColumn::make('state')->option('on', 'On', Color::Neutral)->plain()->toSchema());
        JsonSchema::assert('BadgeColumn', $plainColumn);
        $this->assertSame($plain, $this->decode($plainColumn));
        $plainEntry = Json::encode(BadgeEntry::make('state')->option('on', 'On', Color::Neutral)->plain()->toSchema());
        JsonSchema::assert('BadgeEntry', $plainEntry);
        $this->assertSame($plain, $this->decode($plainEntry));

        // BadgeColumn with no options marshals empty array (checked by PanelChecker at boot).
        $badgeEmpty = Json::encode(BadgeColumn::make('owner_id')->toSchema());
        $this->assertSame([
            'type' => 'badge',
            'name' => 'owner_id',
            'label' => 'Owner',
            'options' => [],
        ], $this->decode($badgeEmpty));

        $badgeOptions = BadgeColumn::make('status')->options([
            new BadgeOption(value: 'new', label: 'Mới', color: Color::Warning),
            new BadgeOption(value: 'done', label: 'Xong', color: Color::Success),
        ]);
        $badgeJson = Json::encode($badgeOptions->toSchema());
        JsonSchema::assert('BadgeColumn', $badgeJson);
        $this->assertCount(2, $badgeOptions->getOptions());

        $toggleJson = Json::encode(ToggleColumn::make('enabled')->toSchema());
        JsonSchema::assert('ToggleColumn', $toggleJson);
        $this->assertSame(['type' => 'toggle', 'name' => 'enabled', 'label' => 'Enabled'], $this->decode($toggleJson));

        $dateDefault = DateColumn::make('created_at');
        $this->assertSame(DateFormat::Datetime, $dateDefault->getFormat());
        $this->assertFalse($dateDefault->hasExplicitFormat());
        $dateDefaultJson = Json::encode($dateDefault->toSchema());
        JsonSchema::assert('DateColumn', $dateDefaultJson);
        $this->assertSame([
            'type' => 'date',
            'name' => 'created_at',
            'label' => 'Created at',
            'format' => 'datetime',
        ], $this->decode($dateDefaultJson));

        $dateOnly = DateColumn::make('due_on')->date();
        $this->assertSame(DateFormat::Date, $dateOnly->getFormat());
        $this->assertTrue($dateOnly->hasExplicitFormat());
        $dateOnlyJson = Json::encode($dateOnly->toSchema());
        JsonSchema::assert('DateColumn', $dateOnlyJson);
        $this->assertSame('date', $this->decode($dateOnlyJson)['format']);

        $dateExplicitDatetime = DateColumn::make('published_at')->date()->datetime();
        $this->assertSame(DateFormat::Datetime, $dateExplicitDatetime->getFormat());
        $this->assertTrue($dateExplicitDatetime->hasExplicitFormat());
    }

    public function test_image_column_circular_and_non_sortable(): void
    {
        $plain = ImageColumn::make('image_path')->label('Ảnh');
        $this->assertFalse($plain->isCircular());
        $this->assertNull($plain->getRounded());
        $this->assertFalse($plain->isSortable());

        $plainJson = Json::encode($plain->toSchema());
        JsonSchema::assert('ImageColumn', $plainJson);
        $this->assertSame(['type' => 'image', 'name' => 'image_path', 'label' => 'Ảnh'], $this->decode($plainJson));

        $avatar = ImageColumn::make('avatar')->label('Ảnh đại diện')->circular()->hideBelow(Breakpoint::Md);
        $this->assertTrue($avatar->isCircular());
        $this->assertSame(ImageRounded::Full, $avatar->getRounded());

        $avatarJson = Json::encode($avatar->toSchema());
        JsonSchema::assert('ImageColumn', $avatarJson);
        $this->assertSame([
            'type' => 'image',
            'name' => 'avatar',
            'label' => 'Ảnh đại diện',
            'hide_below' => 'md',
            'rounded' => 'full',
        ], $this->decode($avatarJson));

        // Disabling sortable explicitly is a no-op; enabling it throws.
        $avatar->sortable(false);
        $this->assertFalse($avatar->isSortable());

        $this->expectException(LogicException::class);
        $avatar->sortable();
    }

    public function test_text_column_limit_and_metadata_getters(): void
    {
        $col = TextColumn::make('note')
            ->label('Ghi chú')
            ->limit(20)
            ->lines(3)
            ->minWidth(280)
            ->searchable()
            ->sortable()
            ->mono()
            ->copyable()
            ->description('sub_note')
            ->hideBelow(Breakpoint::Lg);

        $this->assertSame('note', $col->column());
        $this->assertSame('note', $col->name());
        $this->assertSame('Ghi chú', $col->resolvedLabel());
        $this->assertSame(20, $col->getLimit());
        $this->assertTrue($col->isSearchable());
        $this->assertTrue($col->isSortable());
        $this->assertTrue($col->isMono());
        $this->assertTrue($col->isCopyable());
        $this->assertSame('sub_note', $col->getDescriptionColumn());
        $this->assertSame(Breakpoint::Lg, $col->getHideBelow());

        $json = Json::encode($col->toSchema());
        JsonSchema::assert('TextColumn', $json);
        $this->assertSame(20, $this->decode($json)['limit']);
        $this->assertSame(3, $this->decode($json)['lines']);
        $this->assertSame(280, $this->decode($json)['min_width']);

        // Out-of-range limits stay recorded on the builder so PanelChecker reports a structured boot error.
        $this->assertSame(0, TextColumn::make('title')->limit(0)->getLimit());
        $this->assertSame(501, TextColumn::make('title')->limit(501)->getLimit());
    }

    public function test_text_column_url_and_download_modes(): void
    {
        $pageCol = TextColumn::make('code')->url(static fn (object $r): string => '/admin/orders/1');
        $this->assertNotNull($pageCol->getUrlResolver());
        $this->assertFalse($pageCol->isDownload());
        $pageJson = Json::encode($pageCol->toSchema());
        JsonSchema::assert('TextColumn', $pageJson);
        $this->assertSame('page', $this->decode($pageJson)['link']);

        $dlCol = TextColumn::make('file_name')
            ->url(static fn (object $r): string => '/admin/_files/orders/1/file')
            ->download();
        $this->assertTrue($dlCol->isDownload());
        $dlJson = Json::encode($dlCol->toSchema());
        JsonSchema::assert('TextColumn', $dlJson);
        $this->assertSame('download', $this->decode($dlJson)['link']);

        $external = TextColumn::make('link')->url(static fn (object $r): string => 'https://example.com')->externalUrl();
        $externalJson = Json::encode($external->toSchema());
        JsonSchema::assert('TextColumn', $externalJson);
        $this->assertSame('external', $this->decode($externalJson)['link']);
        $this->assertSame('https://example.com', $external->resolveSafeUrl((object) []));
        $this->assertFalse($external->allowsUrl('http://example.com'));
        $this->assertArrayNotHasKey('url', $external->droppedUrlContext('https://user:pass@example.com'));
        $this->assertTrue($external->externalUrlWithHttp()->allowsUrl('http://example.com'));

        // Download without URL does not emit link in schema, while preserving isDownload() for PanelChecker.
        $dlOnly = TextColumn::make('file_name')->download();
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
    public function test_text_column_resolve_safe_url_enforces_url_rule(?string $raw, ?string $expected): void
    {
        $col = TextColumn::make('title')->url(static fn (object $record): ?string => $raw);
        $record = new stdClass;

        $this->assertSame($raw === '' ? null : $raw, $col->resolveUrl($record));
        $this->assertSame($expected, $col->resolveSafeUrl($record));
    }

    public function test_column_builders_reject_empty_names(): void
    {
        $factories = [
            static fn (): Column => TextColumn::make(''),
            static fn (): Column => NumberColumn::make('   '),
            static fn (): Column => MoneyColumn::make(''),
            static fn (): Column => BadgeColumn::make(''),
            static fn (): Column => ToggleColumn::make(''),
            static fn (): Column => DateColumn::make(''),
            static fn (): Column => ImageColumn::make(''),
            static fn (): Column => TextColumn::make('title')->description(''),
            static fn (): Column => TextColumn::make('owner_id')->relationship('', 'name'),
        ];

        foreach ($factories as $i => $factory) {
            try {
                $factory();
                $this->fail("Expected InvalidArgumentException for factory #{$i}");
            } catch (InvalidArgumentException) {
                $this->addToAssertionCount(1);
            }
        }
    }

    public function test_editable_and_editable_options_builders_serialize_schema_v115(): void
    {
        $text = TextColumn::make('title')->editable();
        $this->assertTrue($text->isEditable());
        $textJson = Json::encode($text->toSchema());
        JsonSchema::assert('TextColumn', $textJson);
        $this->assertSame(['kind' => 'text'], $this->decode($textJson)['editable']);

        $number = NumberColumn::make('stock')->editable();
        $numberJson = Json::encode($number->toSchema());
        JsonSchema::assert('NumberColumn', $numberJson);
        $this->assertSame(['kind' => 'number'], $this->decode($numberJson)['editable']);

        $money = MoneyColumn::make('price')->editable();
        $moneyJson = Json::encode($money->toSchema());
        JsonSchema::assert('MoneyColumn', $moneyJson);
        $this->assertSame(['kind' => 'money'], $this->decode($moneyJson)['editable']);

        $badge = BadgeColumn::make('status')
            ->option('new', 'Mới', Color::Info)
            ->option('done', 'Xong', Color::Success)
            ->option('cancel', 'Hủy', Color::Danger)
            ->editableOptions([
                new Choice('new', 'Mới'),
                'done' => 'Xong',
            ]);
        $this->assertTrue($badge->isEditable());
        $this->assertTrue($badge->hasEditableOptions());
        $badgeJson = Json::encode($badge->toSchema());
        JsonSchema::assert('BadgeColumn', $badgeJson);
        $this->assertSame([
            'kind' => 'select',
            'options' => [
                ['value' => 'new', 'label' => 'Mới'],
                ['value' => 'done', 'label' => 'Xong'],
            ],
        ], $this->decode($badgeJson)['editable']);

        $stripped = $badge->withoutEditable();
        $this->assertFalse($stripped->isEditable());
        $this->assertFalse($stripped->hasEditableOptions());
        $this->assertArrayNotHasKey('editable', $this->decode(Json::encode($stripped->toSchema())));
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
