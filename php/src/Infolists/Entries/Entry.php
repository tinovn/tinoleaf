<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists\Entries;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\Entry as SchemaEntry;
use Tinoleaf\Schema\EntrySpan;
use Tinoleaf\Support\BelongsToSpec;
use Tinoleaf\Support\Label;

/** Base builder for every read-only infolist entry, emitting a Tinoleaf\Schema\Entry node. */
abstract class Entry
{
    protected string $column;

    protected ?string $label = null;

    protected ?EntrySpan $span = null;

    protected function __construct(string $column)
    {
        if (trim($column) === '') {
            throw new InvalidArgumentException('Tinoleaf infolist entry column name cannot be empty.');
        }

        $this->column = $column;
    }

    /** Sets the entry label. Default: derived from the column name (customer_id -> "Customer"). */
    public function label(string $label): static
    {
        $this->label = $label;

        return $this;
    }

    /** Stretches the entry across the entire row of a multi-column infolist section. */
    public function columnSpanFull(): static
    {
        $this->span = EntrySpan::Full;

        return $this;
    }

    /** Compiles this builder into its schema v1 DTO. */
    abstract public function toSchema(): SchemaEntry;

    /** Database column name bound to this entry (e.g. "customer_id"). */
    public function column(): string
    {
        return $this->column;
    }

    /** Schema and infolist record JSON key (flattened to "customer.name" when using a relationship). */
    public function name(): string
    {
        return $this->column;
    }

    /** Entry label sent in schema JSON, falling back to Label::fromColumn(). */
    public function resolvedLabel(): string
    {
        return $this->label ?? Label::fromColumn($this->column);
    }

    public function getSpan(): ?EntrySpan
    {
        return $this->span;
    }

    public function getRelationship(): ?BelongsToSpec
    {
        return null;
    }

    public function getUrlResolver(): ?Closure
    {
        return null;
    }

    public function isDownload(): bool
    {
        return false;
    }

    public function isExternal(): bool
    {
        return false;
    }
}
