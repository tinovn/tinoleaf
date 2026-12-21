<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\StatsData;
use Tinoleaf\Schema\StatsWidget as SchemaStatsWidget;

/** Row of KPI statistics cards loaded from GET {path}/_widgets/{id}. */
final class StatsWidget extends Widget
{
    /** @var list<Stat> */
    private array $stats = [];

    public static function make(string $id): self
    {
        return new self($id);
    }

    public function stat(Stat $stat): self
    {
        $this->stats[] = $stat;

        return $this;
    }

    /** @param  list<Stat>  $stats */
    public function stats(array $stats): self
    {
        foreach ($stats as $stat) {
            $this->stat($stat);
        }

        return $this;
    }

    /** @return list<Stat> */
    public function getStats(): array
    {
        return $this->stats;
    }

    public function toSchema(): SchemaStatsWidget
    {
        return new SchemaStatsWidget(
            id: $this->id,
            title: ($this->title !== null && $this->title !== '') ? $this->title : null,
            span: $this->span,
        );
    }

    /** Evaluates every stat callback in declaration order and returns StatsData. */
    public function load(WidgetContext $context, Locale $locale = Locale::Vi): StatsData
    {
        $items = [];
        foreach ($this->stats as $stat) {
            $items[] = $stat->load($context, $locale);
        }

        return new StatsData(stats: $items);
    }
}
