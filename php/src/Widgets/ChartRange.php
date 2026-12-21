<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Tinoleaf\Schema\ChartRangeOption;

/** One selectable time-range option on a ChartWidget. */
final readonly class ChartRange
{
    public function __construct(
        public string $key,
        public string $label,
    ) {}

    public static function make(string $key, string $label): self
    {
        return new self($key, $label);
    }

    public function toSchema(): ChartRangeOption
    {
        return new ChartRangeOption(key: $this->key, label: $this->label);
    }
}
