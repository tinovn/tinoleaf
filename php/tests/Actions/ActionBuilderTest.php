<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Actions;

use Carbon\CarbonTimeZone;
use Illuminate\Auth\GenericUser;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use stdClass;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Schema\BadgeColumn;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Field as SchemaField;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\MoneyColumn;
use Tinoleaf\Schema\RepeaterField;
use Tinoleaf\Schema\TextColumn;
use Tinoleaf\Schema\TextField;
use Tinoleaf\Schema\ToggleField;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;

final class ActionBuilderTest extends TestCase
{
    public function test_actions_match_shop_orders_actions_fixture(): void
    {
        $allow = static fn (): bool => true;
        $noop = static fn (): ActionOutcome => ActionOutcome::success('OK');

        $confirmOrder = Action::make('confirm-order', 'Xác nhận & giao')
            ->icon(Icon::Check)
            ->color(Color::Success)
            ->confirm('Xác nhận đơn hàng?', 'Đơn sẽ chuyển sang trạng thái Đang giao.')
            ->canRun($allow)
            ->handle($noop);

        // Mix a Schema\Field directly and a builder object exposing toSchema(): Schema\Field.
        $toggleBuilder = new class
        {
            public function toSchema(): SchemaField
            {
                return new ToggleField(name: 'restock', label: 'Hoàn tồn kho', default: true);
            }
        };

        $cancelOrder = Action::make('cancel-order', 'Huỷ đơn')
            ->icon(Icon::Warning)
            ->color(Color::Danger)
            ->confirmReason('Huỷ đơn hàng', 'Nhập lý do để lưu lịch sử xử lý.', 10)
            ->confirmLabel('Huỷ đơn')
            ->cancelLabel('Đóng')
            ->field(new TextField(name: 'tracking_code', label: 'Mã vận đơn', mono: true))
            ->field($toggleBuilder)
            ->rules(['tracking_code' => ['nullable', 'string', 'max:64']])
            ->canRun($allow)
            ->handle($noop);

        $markPaid = BulkAction::make('mark-paid', 'Đánh dấu đã thanh toán')
            ->icon(Icon::Check)
            ->color(Color::Success)
            ->confirm('Đánh dấu các đơn đã chọn là đã thanh toán?')
            ->canRun($allow)
            ->handle($noop);

        $recalcStock = HeaderAction::make('recalculate-stock', 'Đồng bộ tồn kho')
            ->icon(Icon::Bolt)
            ->color(Color::Info)
            ->confirmTypeName('Đồng bộ tồn kho toàn cửa hàng')
            ->canRun($allow)
            ->handle($noop);

        $table = Table::make()
            ->columns([
                new TextColumn(name: 'code', label: 'Mã đơn', sortable: true, searchable: true, mono: true),
                new TextColumn(name: 'customer.name', label: 'Khách hàng'),
                new BadgeColumn(
                    name: 'status',
                    label: 'Trạng thái',
                    options: [
                        new BadgeOption('new', 'Chờ xử lý', Color::Warning),
                        new BadgeOption('ship', 'Đang giao', Color::Info),
                        new BadgeOption('cancel', 'Đã huỷ', Color::Danger),
                    ],
                ),
                new MoneyColumn(name: 'total', label: 'Tổng tiền', currency: 'VND', sortable: true),
            ])
            ->viewAction()
            ->editAction()
            ->deleteAction()
            ->action($confirmOrder)
            ->action($cancelOrder)
            ->bulkDeleteAction()
            ->bulkAction($markPaid)
            ->headerAction($recalcStock)
            ->defaultSort('code', SortDirection::Desc);

        $table->validate('orders');
        $json = Json::encode($table->toSchema());
        JsonSchema::assert('Table', $json);

        $rawFixture = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/page.shop-orders-actions.json');
        $this->assertIsString($rawFixture);
        /** @var array{table: array<string, mixed>} $fixtureDoc */
        $fixtureDoc = json_decode($rawFixture, true, 512, JSON_THROW_ON_ERROR);
        $this->assertEquals($fixtureDoc['table'], json_decode($json, true));
        $this->assertSame(['tracking_code' => ['nullable', 'string', 'max:64']], $cancelOrder->getRules());
    }

    public function test_row_link_action_matches_fixture_and_resolves_urls(): void
    {
        $viewCustomer = Action::make('view-customer', 'Xem khách hàng')
            ->icon(Icon::User)
            ->canRun(static fn (): bool => true)
            ->url(static fn (object $order): ?string => isset($order->url) && is_string($order->url) ? $order->url : null)
            ->newTab();

        $viewCustomer->validate('orders');

        $table = Table::make()
            ->columns([
                new TextColumn(name: 'code', label: 'Mã đơn', sortable: true, searchable: true, mono: true),
                new TextColumn(name: 'customer.name', label: 'Khách hàng'),
                new BadgeColumn(
                    name: 'status',
                    label: 'Trạng thái',
                    options: [
                        new BadgeOption('new', 'Chờ xử lý', Color::Warning),
                        new BadgeOption('done', 'Hoàn tất', Color::Success),
                    ],
                ),
                new MoneyColumn(name: 'total', label: 'Tổng tiền', currency: 'VND', sortable: true),
            ])
            ->viewAction()
            ->editAction()
            ->action($viewCustomer)
            ->defaultSort('code', SortDirection::Desc);

        $json = Json::encode($table->toSchema());
        JsonSchema::assert('Table', $json);

        $rawFixture = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/page.shop-orders-row-link-action.json');
        $this->assertIsString($rawFixture);
        /** @var array{table: array<string, mixed>} $fixtureDoc */
        $fixtureDoc = json_decode($rawFixture, true, 512, JSON_THROW_ON_ERROR);
        $this->assertEquals($fixtureDoc['table'], json_decode($json, true));

        // Page header schema includes safe resolved URL.
        $record = (object) ['url' => '/admin/customers/42'];
        $safeUrl = $viewCustomer->resolveUrl($record);
        $this->assertSame('/admin/customers/42', $safeUrl);
        $pageActionJson = Json::encode($viewCustomer->toSchema($safeUrl));
        JsonSchema::assert('CustomAction', $pageActionJson);
        $this->assertSame([
            'type' => 'custom',
            'name' => 'view-customer',
            'label' => 'Xem khách hàng',
            'icon' => 'user',
            'link' => true,
            'url' => '/admin/customers/42',
            'new_tab' => true,
        ], json_decode($pageActionJson, true));

        // Unsafe URLs are rejected by resolveUrl().
        foreach (['javascript:alert(1)', '//evil.example', '/a\\b', '/a b', 'http://x', '/'.str_repeat('a', 2048), ''] as $bad) {
            $this->assertNull($viewCustomer->resolveUrl((object) ['url' => $bad]));
        }
    }

    public function test_action_context_and_outcome_with_fill_form(): void
    {
        $user = new GenericUser(['id' => 7, 'name' => 'Admin']);
        $tz = new CarbonTimeZone('Asia/Ho_Chi_Minh');
        $ctx = new ActionContext(user: $user, locale: Locale::Vi, timezone: $tz, reason: 'Khách yêu cầu huỷ');

        $this->assertSame($user, $ctx->user);
        $this->assertSame(Locale::Vi, $ctx->locale);
        $this->assertSame('Asia/Ho_Chi_Minh', $ctx->timezone->getName());
        $this->assertSame('Khách yêu cầu huỷ', $ctx->reason);

        $outcome = ActionOutcome::success('Đã điền mô tả mẫu')
            ->withBody('Kiểm tra nội dung rồi bấm Lưu để áp dụng.')
            ->withRedirect('products')
            ->fillForm([
                'description' => 'Mô tả mẫu',
                'price' => 120_000,
                'ignored_nan' => NAN,
                'ignored_inf' => INF,
                'unknown_field' => 'secret',
            ]);

        $fullJson = Json::encode($outcome->toSchema());
        JsonSchema::assert('ActionResult', $fullJson);
        $decoded = json_decode($fullJson, true);
        $this->assertArrayNotHasKey('ignored_nan', $decoded['fill_form']);
        $this->assertArrayNotHasKey('ignored_inf', $decoded['fill_form']);
        $this->assertSame('Mô tả mẫu', $decoded['fill_form']['description']);

        // Filtered to declared form fields drops unknown keys.
        $filteredJson = Json::encode($outcome->toSchema(['description', 'price']));
        JsonSchema::assert('ActionResult', $filteredJson);
        $filtered = json_decode($filteredJson, true);
        $this->assertSame(['description' => 'Mô tả mẫu', 'price' => 120_000], $filtered['fill_form']);

        // Bulk/list header actions pass empty allowlist to omit fill_form completely.
        $strippedJson = Json::encode($outcome->toSchema([]));
        JsonSchema::assert('ActionResult', $strippedJson);
        $this->assertArrayNotHasKey('fill_form', json_decode($strippedJson, true));

        // Warning / Danger / Info constructors.
        $this->assertSame('warning', ActionOutcome::warning('W')->getStatus()->value);
        $this->assertSame('danger', ActionOutcome::danger('D')->getStatus()->value);
        $this->assertSame('info', ActionOutcome::info('I')->getStatus()->value);
    }

    /** @return iterable<string, array{callable(): void, string}> */
    public static function invalidActionCases(): iterable
    {
        $allow = static fn (): bool => true;
        $noop = static fn (): ActionOutcome => ActionOutcome::success('ok');
        $validUrl = static fn (object $r): string => '/admin/orders/1';

        yield 'missing row canRun' => [
            static fn () => Action::make('publish', 'Đăng')->handle($noop)->validate('products'),
            'missing canRun',
        ];
        yield 'missing header canRun' => [
            static fn () => HeaderAction::make('sync', 'Đồng bộ')->handle($noop)->validate('products'),
            'missing canRun',
        ];
        yield 'missing bulk canRun' => [
            static fn () => BulkAction::make('bulk-sync', 'Đồng bộ')->handle($noop)->validate('products'),
            'missing canRun',
        ];
        yield 'missing handle' => [
            static fn () => Action::make('publish', 'Đăng')->canRun($allow)->validate('products'),
            'missing handle',
        ];
        yield 'reserved bulk_delete' => [
            static fn () => BulkAction::make('bulk_delete', 'Xoá')->canRun($allow)->handle($noop)->validate('products'),
            'reserved action name',
        ];
        yield 'reserved edit' => [
            static fn () => Action::make('edit', 'Sửa')->canRun($allow)->handle($noop)->validate('products'),
            'reserved action name',
        ];
        yield 'bad slug' => [
            static fn () => Action::make('Bad_Slug', 'Lỗi')->canRun($allow)->handle($noop)->validate('products'),
            'must use lowercase',
        ];
        yield 'empty label' => [
            static fn () => Action::make('publish', '   ')->canRun($allow)->handle($noop)->validate('products'),
            'label cannot be empty',
        ];
        yield 'min_reason 0' => [
            static fn () => Action::make('cancel', 'Huỷ')->confirmReason('Huỷ?', '', 0)->canRun($allow)->handle($noop)->validate('products'),
            'min_reason(0)',
        ];
        yield 'min_reason 501' => [
            static fn () => Action::make('cancel', 'Huỷ')->confirmReason('Huỷ?', '', 501)->canRun($allow)->handle($noop)->validate('products'),
            'min_reason(501)',
        ];
        yield 'duplicate dialog field' => [
            static fn () => Action::make('cancel', 'Huỷ')
                ->field(new TextField(name: 'reason', label: 'Lý do 1'))
                ->field(new TextField(name: 'reason', label: 'Lý do 2'))
                ->canRun($allow)
                ->handle($noop)
                ->validate('products'),
            'duplicate dialog field `reason`',
        ];
        yield 'repeater in action dialog' => [
            static fn () => Action::make('cancel', 'Huỷ')
                ->field(new RepeaterField(name: 'items', label: 'Mục', fields: [new TextField(name: 'k', label: 'K')]))
                ->canRun($allow)
                ->handle($noop)
                ->validate('products'),
            'Repeater',
        ];
        yield 'url with handle' => [
            static fn () => Action::make('go', 'Mở')->canRun($allow)->url($validUrl)->handle($noop)->validate('cakes'),
            'cannot also set handle',
        ];
        yield 'url with field' => [
            static fn () => Action::make('go', 'Mở')->canRun($allow)->url($validUrl)->field(new TextField(name: 'note', label: 'Ghi chú'))->validate('cakes'),
            'cannot declare dialog field',
        ];
        yield 'url with confirm' => [
            static fn () => Action::make('go', 'Mở')->canRun($allow)->url($validUrl)->confirm('Chắc?', 'Mô tả')->validate('cakes'),
            'cannot configure confirm',
        ];
        yield 'url with confirmTypeName' => [
            static fn () => Action::make('go', 'Mở')->canRun($allow)->url($validUrl)->confirmTypeName('Gõ tên')->validate('cakes'),
            'cannot configure confirm',
        ];
        yield 'url with confirmReason' => [
            static fn () => Action::make('go', 'Mở')->canRun($allow)->url($validUrl)->confirmReason('Lý do', '', 5)->validate('cakes'),
            'cannot configure confirm',
        ];
        yield 'url with confirmLabel' => [
            static fn () => Action::make('go', 'Mở')->canRun($allow)->url($validUrl)->confirmLabel('Đi')->validate('cakes'),
            'cannot configure confirm',
        ];
        yield 'url with cancelLabel' => [
            static fn () => Action::make('go', 'Mở')->canRun($allow)->url($validUrl)->cancelLabel('Thôi')->validate('cakes'),
            'cannot configure confirm',
        ];
        yield 'newTab without url' => [
            static fn () => Action::make('go', 'Mở')->canRun($allow)->handle($noop)->newTab()->validate('cakes'),
            'sets newTab() without url',
        ];
        yield 'url without canRun' => [
            static fn () => Action::make('go', 'Mở')->url($validUrl)->validate('cakes'),
            'missing canRun',
        ];
        yield 'invalid field object' => [
            static fn () => Action::make('go', 'Mở')->field(new stdClass),
            'field builder',
        ];
    }

    #[DataProvider('invalidActionCases')]
    public function test_invalid_action_configurations_are_rejected(callable $run, string $expected): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage($expected);
        $run();
    }

    public function test_table_rejects_duplicate_and_cross_slot_action_names(): void
    {
        $allow = static fn (): bool => true;
        $noop = static fn (): ActionOutcome => ActionOutcome::success('ok');

        $dupRow = Table::make()
            ->column(new TextColumn(name: 'name', label: 'Tên'))
            ->action(Action::make('publish', 'Đăng')->canRun($allow)->handle($noop))
            ->action(Action::make('publish', 'Đăng 2')->canRun($allow)->handle($noop));

        try {
            $dupRow->validate('products');
            $this->fail('Expected duplicate row action exception');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('two row actions use the name `publish`', $e->getMessage());
        }

        $collision = Table::make()
            ->column(new TextColumn(name: 'name', label: 'Tên'))
            ->action(Action::make('publish', 'Đăng')->canRun($allow)->handle($noop))
            ->bulkAction(BulkAction::make('publish', 'Đăng hàng loạt')->canRun($allow)->handle($noop));

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('collides');
        $collision->validate('products');
    }
}
