<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Tinoleaf\Schema\Color;

/** Payload returned by a ChartWidget::load() callback. */
final class ChartData
{
    /** @var list<ChartSeries> */
    private array $series = [];

    private ?string $summary = null;

    private ?string $delta = null;

    private ?Color $deltaTone = null;

    /** @param  list<string>  $labels */
    private function __construct(
        private readonly array $labels,
    ) {}

    /** @param  array<int, string>  $labels */
    public static function make(array $labels = []): self
    {
        return new self(array_values($labels));
    }

    public function series(ChartSeries ...$series): self
    {
        foreach ($series as $item) {
            $this->series[] = $item;
        }

        return $this;
    }

    public function summary(string $text): self
    {
        $this->summary = $text;

        return $this;
    }

    public function delta(string $text): self
    {
        $this->delta = $text;

        return $this;
    }

    public function deltaTone(Color $tone): self
    {
        $this->deltaTone = $tone;

        return $this;
    }

    /** @return list<string> */
    public function getLabels(): array
    {
        return $this->labels;
    }

    /** @return list<ChartSeries> */
    public function getSeries(): array
    {
        return $this->series;
    }

    public function getSummary(): ?string
    {
        return $this->summary;
    }

    public function getDelta(): ?string
    {
        return $this->delta;
    }

    public function getDeltaTone(): ?Color
    {
        return $this->deltaTone;
    }
}
