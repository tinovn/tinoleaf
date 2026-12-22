<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

/** Computed value and optional short supporting note for one KPI tile in ListKpis. */
final readonly class ListKpiValue
{
    public function __construct(
        public int|float $value,
        public ?string $note = null,
    ) {}

    public static function of(int|float $value, ?string $note = null): self
    {
        return new self($value, $note);
    }
}
