<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Widgets;

use App\Models\Customer;
use App\Models\Order;
use App\Policies\OrderPolicy;
use App\Tinoleaf\Admin\Resources\CustomerResource;
use App\Tinoleaf\Admin\Resources\OrderResource;
use App\Tinoleaf\Admin\Resources\ProductResource;
use Carbon\CarbonImmutable;
use Carbon\CarbonTimeZone;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use RoundingMode;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartSeries;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;
use Tinoleaf\Widgets\TableWidget;
use Tinoleaf\Widgets\WidgetContext;

final class DashboardWidgets
{
    private const int LOW_STOCK = 10;

    // docs:start dashboard-widgets

    public static function numbers(): StatsWidget
    {
        return StatsWidget::make('so-lieu')
            ->span(WidgetSpan::Full)
            ->canView(static fn (Authenticatable $user): bool => OrderResource::canViewAny($user)
                && CustomerResource::canViewAny($user)
                && ProductResource::canViewAny($user))
            ->stat(
                Stat::money('Doanh thu', static function (WidgetContext $ctx): StatValue {
                    [$current, $previous] = self::activeWindows($ctx);
                    /** @var Collection<int, Order> $rows */
                    $rows = OrderResource::query($ctx->user)
                        ->where('placed_at', '>=', $current[0])
                        ->where('placed_at', '<', $current[1])
                        ->whereIn('status', [Order::STATUS_NEW, Order::STATUS_SHIP, Order::STATUS_PAID])
                        ->get(['placed_at', 'total']);

                    $now = 0;
                    $points = [];
                    foreach ($rows as $row) {
                        $amount = (int) $row->total;
                        $now += $amount;
                        if ($row->placed_at !== null) {
                            $points[] = [$row->placed_at->copy()->setTimezone($ctx->timezone)->format('Y-m-d'), $amount];
                        }
                    }

                    $val = StatValue::of($now)->sparkline(self::bucketSparkline($current, $ctx->timezone, $points));
                    if ($previous !== null) {
                        $before = (int) OrderResource::query($ctx->user)
                            ->where('placed_at', '>=', $previous[0])
                            ->where('placed_at', '<', $previous[1])
                            ->whereIn('status', [Order::STATUS_NEW, Order::STATUS_SHIP, Order::STATUS_PAID])
                            ->sum('total');
                        $val = $val->comparePrevious($now, $before);
                    }

                    return $val;
                })->icon(Icon::Coins)->color(Color::Success),
            )
            ->stat(
                Stat::number('Đơn hàng', static function (WidgetContext $ctx): StatValue {
                    [$current, $previous] = self::activeWindows($ctx);
                    $count = static fn (array $period): int => OrderResource::query($ctx->user)
                        ->where('placed_at', '>=', $period[0])
                        ->where('placed_at', '<', $period[1])
                        ->count();

                    $now = $count($current);
                    $waiting = OrderResource::query($ctx->user)
                        ->where('placed_at', '>=', $current[0])
                        ->where('placed_at', '<', $current[1])
                        ->where('status', Order::STATUS_NEW)
                        ->count();

                    $val = StatValue::of($now)->description(sprintf('%d chờ xử lý', $waiting));
                    if ($previous !== null) {
                        $before = $count($previous);
                        $val = $val->comparePrevious($now, $before);
                    }

                    return $val;
                })->icon(Icon::Clipboard)->color(Color::Info),
            )
            ->stat(
                Stat::money('Giá trị đơn trung bình', static function (WidgetContext $ctx): StatValue {
                    [$current, $previous] = self::activeWindows($ctx);
                    /** @var Collection<int, Order> $rows */
                    $rows = OrderResource::query($ctx->user)
                        ->where('placed_at', '>=', $current[0])
                        ->where('placed_at', '<', $current[1])
                        ->whereIn('status', [Order::STATUS_NEW, Order::STATUS_SHIP, Order::STATUS_PAID])
                        ->get(['placed_at', 'total']);

                    $sum = 0;
                    $points = [];
                    foreach ($rows as $row) {
                        $amount = (int) $row->total;
                        $sum += $amount;
                        if ($row->placed_at !== null) {
                            $points[] = [$row->placed_at->copy()->setTimezone($ctx->timezone)->format('Y-m-d'), $amount];
                        }
                    }

                    $now = $rows->isEmpty() ? 0 : intdiv($sum, $rows->count());
                    $val = StatValue::of($now)->sparkline(self::bucketAverageSparkline($current, $ctx->timezone, $points));
                    if ($previous !== null) {
                        $prevBase = OrderResource::query($ctx->user)
                            ->where('placed_at', '>=', $previous[0])
                            ->where('placed_at', '<', $previous[1])
                            ->whereIn('status', [Order::STATUS_NEW, Order::STATUS_SHIP, Order::STATUS_PAID]);
                        $prevCount = (clone $prevBase)->count();
                        $before = $prevCount === 0 ? 0 : intdiv((int) $prevBase->sum('total'), $prevCount);
                        $val = $val->comparePrevious($now, $before);
                    }

                    return $val;
                })->icon(Icon::Card)->color(Color::Neutral),
            )
            ->stat(
                Stat::number('Sắp hết hàng', static function (WidgetContext $ctx): StatValue {
                    $low = ProductResource::query($ctx->user)->where('stock', '<', self::LOW_STOCK)->count();
                    $out = ProductResource::query($ctx->user)->where('stock', '<=', 0)->count();

                    $value = StatValue::of($low)->description(sprintf('%d hết hẳn', $out));
                    if ($low > 0) {
                        $value = $value->badge('Cần nhập', Color::Warning);
                    }

                    return $value;
                })->icon(Icon::Cube)->color(Color::Warning),
            );
    }

    public static function latestOrders(): TableWidget
    {
        return TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
            TextColumn::make('code')->label('Đơn')->mono(),
            TextColumn::make('customer_id')->label('Khách')->relationship(Customer::class, 'name'),
            MoneyColumn::make('total')->label('Tổng'),
            OrderResource::statusBadge(),
            DateColumn::make('placed_at')->label('Lúc đặt'),
        ])
            ->title('Đơn mới nhất')
            ->span(WidgetSpan::Full)
            ->queryWithContext(static function (Builder $query, WidgetContext $ctx): Builder {
                if ($ctx->period !== null) {
                    $appTz = (string) config('app.timezone', 'UTC');

                    return $query
                        ->where('placed_at', '>=', $ctx->period->start->setTimezone($appTz))
                        ->where('placed_at', '<', $ctx->period->end->setTimezone($appTz));
                }

                return $query;
            });
    }

    // docs:start pending-orders-widget

    public static function pendingOrders(): TableWidget
    {
        return TableWidget::make('don-cho-xac-nhan', OrderResource::class, 5, static fn (): array => [
            TextColumn::make('code')->label('Đơn')->mono(),
            TextColumn::make('customer_id')->label('Khách')->relationship(Customer::class, 'name'),
            TextColumn::make('note')->label('Ghi chú')->limit(40),
            MoneyColumn::make('total')->label('Tổng'),
            DateColumn::make('placed_at')->label('Lúc đặt'),
        ])
            ->title('Đơn chờ xử lý')
            ->span(WidgetSpan::Full)
            ->query(static fn (Builder $query, Authenticatable $user): Builder => $query->where('status', Order::STATUS_NEW));
    }

    // docs:end
    // docs:end

    // docs:start chart-widget

    public static function revenueChart(): ChartWidget
    {
        return ChartWidget::make('revenue-chart', 'Doanh thu theo ngày')
            ->subtitle('Đơn đã thanh toán theo múi giờ cửa hàng')
            ->bar()
            ->span(WidgetSpan::Main)
            ->money('VND')
            ->yAxis(true)
            ->highlightLast(true)
            ->every(2)
            ->tableView()
            ->csvDownload()
            ->canView([OrderPolicy::class, 'viewAny'])
            ->load(static function (WidgetContext $ctx): ChartData {
                $appTz = (string) config('app.timezone', 'UTC');
                $prevStart = null;
                $prevEnd = null;

                if ($ctx->period !== null) {
                    $start = $ctx->period->start->setTimezone($ctx->timezone);
                    $end = $ctx->period->end->setTimezone($ctx->timezone);
                    $days = $ctx->period->days;
                    if ($ctx->period->previousStart !== null && $ctx->period->previousEnd !== null) {
                        $prevStart = $ctx->period->previousStart;
                        $prevEnd = $ctx->period->previousEnd;
                    }
                } else {
                    $days = 14;
                    $now = CarbonImmutable::now($ctx->timezone);
                    $todayStart = $now->startOfDay();
                    $start = $todayStart->subDays($days - 1);
                    $end = $todayStart->addDay();
                    $prevStart = $start->subDays($days);
                    $prevEnd = $start;
                }

                $labels = [];
                $indexByDate = [];
                for ($i = 0; $i < $days; $i++) {
                    $day = $start->addDays($i);
                    $labels[] = $day->format('d/m');
                    $indexByDate[$day->format('Y-m-d')] = $i;
                }

                /** @var Collection<int, Order> $paidOrders */
                $paidOrders = OrderResource::query($ctx->user)
                    ->where('status', Order::STATUS_PAID)
                    ->where('placed_at', '>=', $start->setTimezone($appTz))
                    ->where('placed_at', '<', $end->setTimezone($appTz))
                    ->get();

                $totals = array_fill(0, $days, 0.0);
                $total = 0;
                foreach ($paidOrders as $item) {
                    if ($item->placed_at === null) {
                        continue;
                    }
                    $key = $item->placed_at->copy()->setTimezone($ctx->timezone)->format('Y-m-d');
                    if (isset($indexByDate[$key])) {
                        $totals[$indexByDate[$key]] += (float) $item->total;
                        $total += (int) $item->total;
                    }
                }

                $data = ChartData::make($labels)
                    ->summary(self::formatVnd($total))
                    ->series(ChartSeries::make('Doanh thu', $totals)->color(Color::Success));

                if ($prevStart !== null && $prevEnd !== null) {
                    $previous = (int) OrderResource::query($ctx->user)
                        ->where('status', Order::STATUS_PAID)
                        ->where('placed_at', '>=', $prevStart->setTimezone($appTz))
                        ->where('placed_at', '<', $prevEnd->setTimezone($appTz))
                        ->sum('total');

                    $delta = self::formatDelta($total, $previous);
                    if ($delta !== null) {
                        $data = $data->delta($delta[0])->deltaTone($delta[1]);
                    }
                }

                return $data;
            });
    }

    public static function ordersByStatus(): ChartWidget
    {
        return ChartWidget::make('orders-by-status', 'Tỷ trọng đơn theo trạng thái')
            ->donut()
            ->span(WidgetSpan::Side)
            ->number()
            ->tableView()
            ->csvDownload()
            ->canView([OrderPolicy::class, 'viewAny'])
            ->load(static function (WidgetContext $ctx): ChartData {
                [$current] = self::activeWindows($ctx);
                $grouped = OrderResource::query($ctx->user)
                    ->where('placed_at', '>=', $current[0])
                    ->where('placed_at', '<', $current[1])
                    ->selectRaw('status, COUNT(*) as aggregate')
                    ->groupBy('status')
                    ->pluck('aggregate', 'status');

                $statuses = [
                    Order::STATUS_PAID => 'Đã thanh toán',
                    Order::STATUS_SHIP => 'Đang giao',
                    Order::STATUS_NEW => 'Chờ xử lý',
                    Order::STATUS_CANCEL => 'Đã huỷ',
                    Order::STATUS_REFUND => 'Hoàn tiền',
                ];

                $labels = [];
                $counts = [];
                $total = 0;
                foreach ($statuses as $key => $label) {
                    $count = (int) ($grouped[$key] ?? 0);
                    $labels[] = $label;
                    $counts[] = $count;
                    $total += $count;
                }

                return ChartData::make($labels)
                    ->summary(self::formatGrouped($total))
                    ->series(ChartSeries::make('Số đơn', $counts));
            });
    }

    // docs:end

    private static function formatGrouped(int $amount): string
    {
        return number_format($amount, 0, ',', '.');
    }

    private static function formatVnd(int $amount): string
    {
        return self::formatGrouped($amount).' đ';
    }

    /**
     * @param  array{0: CarbonImmutable, 1: CarbonImmutable}  $window
     * @param  list<array{0: string, 1: int}>  $items
     * @return list<int>
     */
    private static function bucketSparkline(array $window, CarbonTimeZone $timezone, array $items): array
    {
        $startLocal = $window[0]->setTimezone($timezone)->startOfDay();
        $endDate = $window[1]->setTimezone($timezone)->format('Y-m-d');
        $indexByDate = [];
        $cursor = $startLocal;
        $days = 0;
        while ($cursor->format('Y-m-d') < $endDate && $days < 732) {
            $indexByDate[$cursor->format('Y-m-d')] = $days;
            $days++;
            $cursor = $cursor->addDay();
        }
        if ($days < 2) {
            return [];
        }
        $bucketSize = max(1, intdiv($days + 59, 60));
        $bucketCount = intdiv($days + $bucketSize - 1, $bucketSize);
        $buckets = array_fill(0, $bucketCount, 0);
        foreach ($items as [$dateKey, $amount]) {
            if (isset($indexByDate[$dateKey])) {
                $buckets[intdiv($indexByDate[$dateKey], $bucketSize)] += $amount;
            }
        }

        return $buckets;
    }

    /**
     * @param  array{0: CarbonImmutable, 1: CarbonImmutable}  $window
     * @param  list<array{0: string, 1: int}>  $items
     * @return list<int>
     */
    private static function bucketAverageSparkline(array $window, CarbonTimeZone $timezone, array $items): array
    {
        $startLocal = $window[0]->setTimezone($timezone)->startOfDay();
        $endDate = $window[1]->setTimezone($timezone)->format('Y-m-d');
        $indexByDate = [];
        $cursor = $startLocal;
        $days = 0;
        while ($cursor->format('Y-m-d') < $endDate && $days < 732) {
            $indexByDate[$cursor->format('Y-m-d')] = $days;
            $days++;
            $cursor = $cursor->addDay();
        }
        if ($days < 2) {
            return [];
        }
        $bucketSize = max(1, intdiv($days + 59, 60));
        $bucketCount = intdiv($days + $bucketSize - 1, $bucketSize);
        $sums = array_fill(0, $bucketCount, 0);
        $counts = array_fill(0, $bucketCount, 0);
        foreach ($items as [$dateKey, $amount]) {
            if (isset($indexByDate[$dateKey])) {
                $bucket = intdiv($indexByDate[$dateKey], $bucketSize);
                $sums[$bucket] += $amount;
                $counts[$bucket]++;
            }
        }
        $points = [];
        for ($i = 0; $i < $bucketCount; $i++) {
            if ($counts[$i] > 0) {
                $points[] = intdiv($sums[$i], $counts[$i]);
            }
        }

        return $points;
    }

    /**
     * @return array{0: string, 1: Color}|null
     */
    private static function formatDelta(int $now, int $before): ?array
    {
        if ($before <= 0) {
            return null;
        }

        $percent = (($now - $before) / $before) * 100.0;
        $rounded = round($percent, 1, RoundingMode::HalfAwayFromZero);
        if ($rounded == 0.0) {
            $rounded = 0.0;
        }

        $sign = $rounded > 0.0 ? '+' : '';
        $label = str_replace('.', ',', sprintf('%s%.1f%%', $sign, $rounded));
        $tone = match (true) {
            $rounded > 0.0 => Color::Success,
            $rounded < 0.0 => Color::Danger,
            default => Color::Neutral,
        };

        return [$label, $tone];
    }

    /**
     * @return array{0: array{0: CarbonImmutable, 1: CarbonImmutable}, 1: ?array{0: CarbonImmutable, 1: CarbonImmutable}}
     */
    private static function activeWindows(WidgetContext $ctx): array
    {
        $appTz = (string) config('app.timezone', 'UTC');
        if ($ctx->period !== null) {
            $current = [
                $ctx->period->start->setTimezone($appTz),
                $ctx->period->end->setTimezone($appTz),
            ];
            $previous = ($ctx->period->previousStart !== null && $ctx->period->previousEnd !== null)
                ? [
                    $ctx->period->previousStart->setTimezone($appTz),
                    $ctx->period->previousEnd->setTimezone($appTz),
                ]
                : null;

            return [$current, $previous];
        }

        [$thisMonth, $lastMonth] = self::months($ctx->timezone);

        return [$thisMonth, $lastMonth];
    }

    /**
     * Returns this month [start, next month) and the same days of last month [start of last month, a month ago)
     * in the database timezone, computed in the panel's timezone.
     *
     * @return array{0: array{0: CarbonImmutable, 1: CarbonImmutable}, 1: array{0: CarbonImmutable, 1: CarbonImmutable}}
     */
    private static function months(CarbonTimeZone $timezone): array
    {
        $appTz = (string) config('app.timezone', 'UTC');
        $now = CarbonImmutable::now($timezone);
        $start = $now->startOfMonth();
        $nextMonth = $start->addMonthNoOverflow();
        $previous = $start->subMonthNoOverflow();
        $day = min($now->day, $previous->daysInMonth);
        $aMonthAgo = $previous->setDate($previous->year, $previous->month, $day)
            ->setTime($now->hour, $now->minute, $now->second, $now->microsecond);

        return [
            [$start->setTimezone($appTz), $nextMonth->setTimezone($appTz)],
            [$previous->setTimezone($appTz), $aMonthAgo->setTimezone($appTz)],
        ];
    }
}
