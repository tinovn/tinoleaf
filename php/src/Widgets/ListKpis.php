<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use RuntimeException;
use Throwable;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Schema\ChartWidget as SchemaChartWidget;
use Tinoleaf\Schema\ListKpiItemData;
use Tinoleaf\Schema\ListKpisData;
use Tinoleaf\Schema\ListKpiSpec;
use Tinoleaf\Schema\ListKpisSpec;
use Tinoleaf\Schema\Table as SchemaTable;

/**
 * Resource list header KPI strip (1..=6 ListKpi tiles) plus optional collapsed detail charts (0..=2)
 * (`schema/v1` 1.20).
 */
final class ListKpis
{
    public const int MAX_ITEMS = 6;

    public const int MAX_CHARTS = 2;

    /** @var list<ListKpi> */
    private array $items = [];

    /** @var (Closure(WidgetContext): array<string, ListKpiValue|Throwable>)|null */
    private ?Closure $batchLoader = null;

    /** @var list<ChartWidget> */
    private array $charts = [];

    private ?string $chartsLabel = null;

    private bool $hasChartsLabel = false;

    private function __construct() {}

    public static function make(): self
    {
        return new self;
    }

    public function kpi(ListKpi $item): self
    {
        $this->items[] = $item;

        return $this;
    }

    /** @param  list<ListKpi>  $items */
    public function kpis(array $items): self
    {
        foreach ($items as $item) {
            $this->kpi($item);
        }

        return $this;
    }

    /**
     * Single-query batch loader returning `array<string, ListKpiValue|Throwable>`.
     * If the batch loader itself throws, the error is reported once and every tile renders `error: true`.
     *
     * @param  Closure(WidgetContext): array<string, ListKpiValue|Throwable>  $loader
     */
    public function loadBatch(Closure $loader): self
    {
        $this->batchLoader = $loader;

        return $this;
    }

    public function chart(ChartWidget $chart): self
    {
        $this->charts[] = $chart;

        return $this;
    }

    /** @param  list<ChartWidget>  $charts */
    public function charts(array $charts): self
    {
        foreach ($charts as $chart) {
            $this->chart($chart);
        }

        return $this;
    }

    public function chartsLabel(string $label): self
    {
        $this->chartsLabel = $label;
        $this->hasChartsLabel = true;

        return $this;
    }

    /** @return list<ListKpi> */
    public function getItems(): array
    {
        return $this->items;
    }

    public function hasBatchLoader(): bool
    {
        return $this->batchLoader !== null;
    }

    /** @return list<ChartWidget> */
    public function getCharts(): array
    {
        return $this->charts;
    }

    public function hasChartsLabel(): bool
    {
        return $this->hasChartsLabel;
    }

    public function getChartsLabel(): ?string
    {
        return $this->chartsLabel;
    }

    /**
     * Emits `Page.list_kpis` filtered for `$user` and the user-visible `$table->tabs`.
     */
    public function toSchemaForUser(Authenticatable $user, SchemaTable $table): ListKpisSpec
    {
        $visibleNonAllTabs = [];
        foreach ($table->tabs as $tab) {
            if (! $tab->is_all) {
                $visibleNonAllTabs[$tab->slug] = true;
            }
        }

        $items = [];
        foreach ($this->items as $item) {
            $tabSlug = $item->getFilterTab();
            $filterTab = ($tabSlug !== null && isset($visibleNonAllTabs[$tabSlug])) ? $tabSlug : null;
            $items[] = new ListKpiSpec(
                id: $item->getId(),
                label: $item->getLabel(),
                format: $item->getFormat(),
                currency: $item->getCurrency(),
                decimals: $item->getDecimals(),
                icon: $item->getIcon(),
                color: $item->getColor(),
                filter_tab: $filterTab,
            );
        }

        /** @var list<SchemaChartWidget> $charts */
        $charts = [];
        foreach ($this->charts as $chart) {
            $canView = $chart->getCanView();
            if ($canView !== null && ! RecordScope::evalAbility($canView, $user)) {
                continue;
            }
            $charts[] = $chart->toSchema();
        }

        $label = $charts === [] ? null : $this->chartsLabel;

        return new ListKpisSpec(
            items: $items,
            charts: $charts,
            charts_label: $label,
        );
    }

    /**
     * Evaluates batch and per-tile loaders, returning `200 ListKpisData` with every error isolated
     * to `error: true` and reported once via `report()`.
     */
    public function loadData(WidgetContext $context, string $panelId, string $resourceSlug): ListKpisData
    {
        /** @var array<string, mixed> $batchMap */
        $batchMap = [];
        if ($this->batchLoader !== null) {
            try {
                /** @var mixed $raw */
                $raw = ($this->batchLoader)($context);
                if (! is_array($raw)) {
                    throw new RuntimeException('loadBatch must return an associative array.');
                }
                $batchMap = $raw;
            } catch (Throwable $e) {
                self::reportFailure($panelId, $resourceSlug, null, $e);

                return new ListKpisData(
                    items: array_map(
                        static fn (ListKpi $item): ListKpiItemData => new ListKpiItemData(id: $item->getId(), error: true),
                        $this->items,
                    ),
                );
            }
        }

        $out = [];
        foreach ($this->items as $item) {
            $id = $item->getId();
            if (array_key_exists($id, $batchMap)) {
                $entry = $batchMap[$id];
                if ($entry instanceof Throwable) {
                    self::reportFailure($panelId, $resourceSlug, $id, $entry);
                    $out[] = new ListKpiItemData(id: $id, error: true);
                } elseif ($entry instanceof ListKpiValue) {
                    $out[] = self::resolveValue($panelId, $resourceSlug, $id, $entry);
                } else {
                    self::reportFailure(
                        $panelId,
                        $resourceSlug,
                        $id,
                        new RuntimeException('loadBatch entry must be ListKpiValue or Throwable.'),
                    );
                    $out[] = new ListKpiItemData(id: $id, error: true);
                }

                continue;
            }

            $loader = $item->getLoader();
            if ($loader !== null) {
                try {
                    /** @var mixed $val */
                    $val = $loader($context);
                    if (! $val instanceof ListKpiValue) {
                        throw new RuntimeException('KPI loader must return ListKpiValue.');
                    }
                    $out[] = self::resolveValue($panelId, $resourceSlug, $id, $val);
                } catch (Throwable $e) {
                    self::reportFailure($panelId, $resourceSlug, $id, $e);
                    $out[] = new ListKpiItemData(id: $id, error: true);
                }

                continue;
            }

            self::reportFailure(
                $panelId,
                $resourceSlug,
                $id,
                new RuntimeException(sprintf('KPI `%s` missing from loadBatch output.', $id)),
            );
            $out[] = new ListKpiItemData(id: $id, error: true);
        }

        return new ListKpisData(items: $out);
    }

    private static function resolveValue(
        string $panelId,
        string $resourceSlug,
        string $id,
        ListKpiValue $val,
    ): ListKpiItemData {
        $raw = $val->value;
        if (is_float($raw) && ! is_finite($raw)) {
            self::reportFailure(
                $panelId,
                $resourceSlug,
                $id,
                new RuntimeException(sprintf('KPI `%s` is not a finite number.', $id)),
            );

            return new ListKpiItemData(id: $id, error: true);
        }

        $normalized = $raw;
        if (is_float($normalized) && $normalized == 0.0) {
            $normalized = 0;
        }
        $note = ($val->note !== null && $val->note !== '') ? $val->note : null;

        return new ListKpiItemData(
            id: $id,
            value: $normalized,
            note: $note,
        );
    }

    private static function reportFailure(string $panelId, string $resourceSlug, ?string $kpiId, Throwable $e): void
    {
        $label = $kpiId !== null
            ? sprintf('Tinoleaf list KPI `%s.%s` on panel `%s`: %s', $resourceSlug, $kpiId, $panelId, $e->getMessage())
            : sprintf('Tinoleaf list KPIs `%s` batch on panel `%s`: %s', $resourceSlug, $panelId, $e->getMessage());

        report(new RuntimeException($label, 0, $e));
    }
}
