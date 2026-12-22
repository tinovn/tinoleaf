<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Schema\NumberColumn as SchemaNumberColumn;
use Tinoleaf\Schema\SummaryKind;

/** Displays a numeric model attribute with optional decimal digits and suffix. */
final class NumberColumn extends Column
{
    private ?int $decimals = null;

    private ?string $suffix = null;

    /** @var list<SummaryKind> */
    private array $summaries = [];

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

    /** Sets the unit shown after the number, such as "cái" or "kg". */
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

    /**
     * Adds one aggregate summary (`sum`, `avg`, `min`, or `max`) computed across all filtered records
     * on the server and instantly over selected rows in the browser (`schema/v1` 1.17).
     */
    public function summarize(SummaryKind $kind): self
    {
        if (! in_array($kind, $this->summaries, true)) {
            $this->summaries[] = $kind;
        }

        return $this;
    }

    /** Summarizes the sum across all filtered records (and selected rows). */
    public function sum(): self
    {
        return $this->summarize(SummaryKind::Sum);
    }

    /** Summarizes the arithmetic average across all filtered records (and selected rows). */
    public function avg(): self
    {
        return $this->summarize(SummaryKind::Avg);
    }

    /** Summarizes the minimum value across all filtered records (and selected rows). */
    public function min(): self
    {
        return $this->summarize(SummaryKind::Min);
    }

    /** Summarizes the maximum value across all filtered records (and selected rows). */
    public function max(): self
    {
        return $this->summarize(SummaryKind::Max);
    }

    /** @return list<SummaryKind> */
    public function getSummaries(): array
    {
        return $this->summaries;
    }

    public function toSchema(): SchemaNumberColumn
    {
        return new SchemaNumberColumn(
            name: $this->name(),
            label: $this->resolvedLabel(),
            sortable: $this->sortable,
            searchable: false,
            hide_below: $this->hideBelow,
            decimals: $this->decimals,
            suffix: $this->suffix,
            editable: $this->resolvedEditable ?? ($this->editable
                ? new EditableCellSpec(kind: EditableCellKind::Number)
                : null),
            summaries: $this->summaries,
        );
    }
}
