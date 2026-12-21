<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Pages;

use App\Models\Customer;
use App\Models\Order;
use App\Policies\AdminPanelPolicy;
use App\Policies\OrderPolicy;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\Section;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageForm;
use Tinoleaf\Pages\PageFormContext;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;
use Tinoleaf\Widgets\WidgetContext;

final class ShiftOpsPage
{
    private const int LOW_STOCK = 10;

    private const string CACHE_KEY = 'shop:shift_handover';

    // docs:start custom-page-shift-ops

    public static function make(): CustomPage
    {
        return CustomPage::make('shift-ops', 'Vận hành ca')
            ->icon(Icon::Activity)
            ->description('Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.')
            ->canAccess([AdminPanelPolicy::class, 'viewPanel'])
            ->navigationBadge(static function (Authenticatable $user): ?int {
                if (! OrderResource::canViewAny($user)) {
                    return null;
                }
                $pending = OrderResource::query($user)
                    ->where('status', Order::STATUS_NEW)
                    ->count();

                return $pending > 0 ? $pending : null;
            })
            ->headerAction(
                HeaderAction::make('ping-kitchen', 'Nhắc bếp nhận đơn')
                    ->icon(Icon::Bell)
                    ->color(Color::Info)
                    ->canRun([OrderPolicy::class, 'viewAny'])
                    ->handle(static fn (ActionContext $ctx): ActionOutcome => ActionOutcome::success('Đã gửi nhắc nhở tới quầy bếp')),
            )
            ->widgets('shift-kpis', [self::shiftSummaryWidget()])
            ->table(
                PageTable::make('urgent-orders', 'Đơn chờ xác nhận', OrderResource::class)
                    ->description('Chỉ hiện đơn ở trạng thái Chờ xử lý thuộc phạm vi của bạn.')
                    ->narrow(static fn (Builder $query, Authenticatable $user): Builder => $query->where('status', Order::STATUS_NEW))
                    ->table(static fn (Table $table): Table => $table
                        ->columns([
                            TextColumn::make('code')->label('Mã đơn')->mono(),
                            TextColumn::make('customer_id')->label('Khách hàng')->belongsTo(Customer::class, 'name'),
                            MoneyColumn::make('total')->label('Tổng')->vnd(),
                        ])
                        ->viewAction()
                        ->perPage(10)),
            )
            ->form(
                PageForm::make('handover-note', 'Sổ bàn giao ca')
                    ->submitLabel('Lưu bàn giao')
                    ->canSave([OrderPolicy::class, 'viewAny'])
                    ->form(static fn (Form $form): Form => $form->section(
                        Section::make('Ghi chú ca hiện tại')
                            ->columns(2)
                            ->fields([
                                Select::make('shift')
                                    ->label('Ca trực')
                                    ->options([
                                        'morning' => 'Ca sáng',
                                        'evening' => 'Ca tối',
                                    ])
                                    ->required(),
                                Textarea::make('note')
                                    ->label('Nội dung bàn giao')
                                    ->rows(3)
                                    ->maxLength(500)
                                    ->required(),
                            ]),
                    ))
                    ->rules([
                        'shift' => ['required', 'string', 'in:morning,evening'],
                        'note' => ['required', 'string', 'max:500'],
                    ])
                    ->fill(static function (PageFormContext $ctx): array {
                        $saved = Cache::get(self::CACHE_KEY);
                        if (is_array($saved)) {
                            return [
                                'shift' => is_string($saved['shift'] ?? null) ? $saved['shift'] : 'morning',
                                'note' => is_string($saved['note'] ?? null) ? $saved['note'] : '',
                            ];
                        }

                        return [
                            'shift' => 'morning',
                            'note' => '',
                        ];
                    })
                    ->save(static function (PageFormContext $ctx, array $data): ActionOutcome {
                        Cache::put(
                            self::CACHE_KEY,
                            [
                                'shift' => (string) ($data['shift'] ?? 'morning'),
                                'note' => (string) ($data['note'] ?? ''),
                            ],
                            now()->addDay(),
                        );

                        return ActionOutcome::success('Đã lưu sổ bàn giao ca');
                    }),
            );
    }

    // docs:end

    public static function shiftSummaryWidget(): StatsWidget
    {
        return StatsWidget::make('shift-summary')
            ->span(WidgetSpan::Full)
            ->canView(static fn (Authenticatable $user): bool => OrderResource::canViewAny($user)
                && ProductResource::canViewAny($user))
            ->stat(
                Stat::number('Đơn mới trong ca', static fn (WidgetContext $ctx): StatValue => StatValue::of(
                    OrderResource::query($ctx->user)
                        ->where('status', Order::STATUS_NEW)
                        ->count(),
                ))->icon(Icon::Clipboard)->color(Color::Info),
            )
            ->stat(
                Stat::number('Tồn kho sắp hết', static fn (WidgetContext $ctx): StatValue => StatValue::of(
                    ProductResource::query($ctx->user)
                        ->where('stock', '<', self::LOW_STOCK)
                        ->count(),
                ))->icon(Icon::Cube)->color(Color::Warning),
            )
            ->stat(
                Stat::money('Doanh thu hôm nay', static function (WidgetContext $ctx): StatValue {
                    $appTz = (string) config('app.timezone', 'UTC');
                    $todayStart = CarbonImmutable::now($ctx->timezone)->startOfDay();
                    $tomorrowStart = $todayStart->addDay();
                    $sum = (int) OrderResource::query($ctx->user)
                        ->where('placed_at', '>=', $todayStart->setTimezone($appTz))
                        ->where('placed_at', '<', $tomorrowStart->setTimezone($appTz))
                        ->whereIn('status', [Order::STATUS_NEW, Order::STATUS_SHIP, Order::STATUS_PAID])
                        ->sum('total');

                    return StatValue::of($sum);
                })->icon(Icon::Coins)->color(Color::Success),
            );
    }
}
