<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Schema\MoneyColumn as SchemaMoneyColumn;
use Tinoleaf\Schema\SummaryKind;

/** Displays an integer minor-unit money amount (VND by default, omitting decimals when unset). */
final class MoneyColumn extends Column
{
    private string $currency = 'VND';

    private ?int $decimals = null;

    /** @var list<SummaryKind> */
    private array $summaries = [];

    private bool $inWords = false;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Sets the ISO 4217 currency code, such as "USD". Default: "VND". */
    public function currency(string $isoCode): self
    {
        $this->currency = $isoCode;

        return $this;
    }

    /** Configures Vietnamese dong ("VND" with omitted 0 minor-unit decimals). */
    public function vnd(): self
    {
        $this->currency = 'VND';
        $this->decimals = null;

        return $this;
    }

    /** Sets the minor-unit digits of the currency (e.g. 2 for cents). Omitted by default. */
    public function decimals(int $decimals): self
    {
        $this->decimals = $decimals;

        return $this;
    }

    public function getCurrency(): string
    {
        return $this->currency;
    }

    public function getDecimals(): ?int
    {
        return $this->decimals;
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

    /** Renders the Vietnamese (or English) amount in words under the formatted figure (`schema/v1` 1.19). */
    public function inWords(bool $inWords = true): self
    {
        $this->inWords = $inWords;

        return $this;
    }

    public function isInWords(): bool
    {
        return $this->inWords;
    }

    public function toSchema(): SchemaMoneyColumn
    {
        return new SchemaMoneyColumn(
            name: $this->name(),
            label: $this->resolvedLabel(),
            currency: $this->currency,
            sortable: $this->sortable,
            searchable: false,
            hide_below: $this->hideBelow,
            decimals: $this->decimals,
            editable: $this->resolvedEditable ?? ($this->editable
                ? new EditableCellSpec(kind: EditableCellKind::Money)
                : null),
            summaries: $this->summaries,
            in_words: $this->inWords,
        );
    }
}
