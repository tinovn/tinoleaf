<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists\Entries;

use Tinoleaf\Schema\NumberEntry as SchemaNumberEntry;

/** Displays a read-only numeric attribute with optional decimal digits and suffix. */
final class NumberEntry extends Entry
{
    private ?int $decimals = null;

    private ?string $suffix = null;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Sets the number of digits shown after the decimal separator (0..6). */
    public function decimals(int $decimals): self
    {
        $this->decimals = $decimals;

        return $this;
    }

    /** Sets the unit shown after the number, such as "món" or "kg". */
    public function suffix(string $suffix): self
    {
        $this->suffix = $suffix !== '' ? $suffix : null;

        return $this;
    }

    public function getDecimals(): ?int
    {
        return $this->decimals;
    }

    public function getSuffix(): ?string
    {
        return $this->suffix;
    }

    public function toSchema(): SchemaNumberEntry
    {
        return new SchemaNumberEntry(
            name: $this->name(),
            label: $this->resolvedLabel(),
            decimals: $this->decimals,
            suffix: $this->suffix,
            span: $this->span,
        );
    }
}
