<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Tinoleaf\Schema\DateColumn as SchemaDateColumn;
use Tinoleaf\Schema\DateFormat;

/** Displays a calendar date or timestamp in the panel timezone (defaults to datetime). */
final class DateColumn extends Column
{
    private DateFormat $format = DateFormat::Datetime;

    private bool $formatExplicit = false;

    private bool $lunar = false;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Formats values as calendar dates (YYYY-MM-DD, format: "date"). */
    public function date(): self
    {
        $this->format = DateFormat::Date;
        $this->formatExplicit = true;

        return $this;
    }

    /** Formats values as timestamps in the panel timezone (format: "datetime"). */
    public function datetime(): self
    {
        $this->format = DateFormat::Datetime;
        $this->formatExplicit = true;

        return $this;
    }

    public function getFormat(): DateFormat
    {
        return $this->format;
    }

    public function hasExplicitFormat(): bool
    {
        return $this->formatExplicit;
    }

    /** Shows the Vietnamese lunar date (`UTC+7`) beside the Gregorian date (`schema/v1` 1.19). */
    public function lunar(bool $lunar = true): self
    {
        $this->lunar = $lunar;

        return $this;
    }

    public function isLunar(): bool
    {
        return $this->lunar;
    }

    public function toSchema(): SchemaDateColumn
    {
        return new SchemaDateColumn(
            name: $this->name(),
            label: $this->resolvedLabel(),
            format: $this->format,
            sortable: $this->sortable,
            searchable: false,
            hide_below: $this->hideBelow,
            lunar: $this->lunar,
        );
    }
}
