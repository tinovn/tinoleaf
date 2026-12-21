<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Tinoleaf\Schema\Color;

/** One named numeric series inside ChartData. */
final class ChartSeries
{
    private ?Color $color = null;

    /** @param  list<int|float>  $values */
    private function __construct(
        private readonly string $name,
        private readonly array $values,
    ) {}

    /** @param  array<int, int|float>  $values */
    public static function make(string $name, array $values): self
    {
        return new self($name, array_values($values));
    }

    public function color(Color $color): self
    {
        $this->color = $color;

        return $this;
    }

    public function getName(): string
    {
        return $this->name;
    }

    /** @return list<int|float> */
    public function getValues(): array
    {
        return $this->values;
    }

    public function getColor(): ?Color
    {
        return $this->color;
    }
}
