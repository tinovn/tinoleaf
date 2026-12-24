<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Support\BelongsToSpec;
use Tinoleaf\Support\Label;

/** Base builder for every table column, emitting a Tinoleaf\Schema\Column node. */
abstract class Column
{
    protected string $column;

    protected ?string $label = null;

    protected bool $sortable = false;

    protected bool $searchable = false;

    protected ?Breakpoint $hideBelow = null;

    protected bool $editable = false;

    protected ?EditableCellSpec $resolvedEditable = null;

    protected function __construct(string $column)
    {
        if (trim($column) === '') {
            throw new InvalidArgumentException('Tinoleaf column name cannot be empty.');
        }

        $this->column = $column;
    }

    /** Sets the column header label. Default: derived from the column name (category_id -> "Category"). */
    public function label(string $label): static
    {
        $this->label = $label;

        return $this;
    }

    /** Lets the user sort rows by this column. */
    public function sortable(bool $sortable = true): static
    {
        $this->sortable = $sortable;

        return $this;
    }

    /** Hides the column on viewports narrower than $breakpoint. */
    public function hideBelow(Breakpoint $breakpoint): static
    {
        $this->hideBelow = $breakpoint;

        return $this;
    }

    /**
     * Enables inline cell editing via a controlled popover backed by
     * `PATCH {path}/_records/{resource}/{key}/_cell`, inheriting validation rules, `disabledWhen`,
     * and `visibleWhen` from the matching field in `Resource::form()`.
     */
    public function editable(bool $editable = true): static
    {
        $this->editable = $editable;
        if (! $editable) {
            $this->resolvedEditable = null;
        }

        return $this;
    }

    /** Compiles this builder into its schema v1 DTO. */
    abstract public function toSchema(): SchemaColumn;

    /** Database column name bound to this builder (e.g. "category_id"). */
    public function column(): string
    {
        return $this->column;
    }

    /** Schema and row JSON key (flattened to "category.name" when using a relationship). */
    public function name(): string
    {
        return $this->column;
    }

    /** Header label sent in schema JSON, falling back to Label::fromColumn(). */
    public function resolvedLabel(): string
    {
        return $this->label ?? Label::fromColumn($this->column);
    }

    public function isSortable(): bool
    {
        return $this->sortable;
    }

    public function isSearchable(): bool
    {
        return $this->searchable;
    }

    public function getHideBelow(): ?Breakpoint
    {
        return $this->hideBelow;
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

    public function getDescriptionColumn(): ?string
    {
        return null;
    }

    public function getLimit(): ?int
    {
        return null;
    }

    public function getLines(): ?int
    {
        return null;
    }

    public function getMinWidth(): ?int
    {
        return null;
    }

    public function isEditable(): bool
    {
        return $this->editable;
    }

    public function getResolvedEditable(): ?EditableCellSpec
    {
        return $this->resolvedEditable;
    }

    public function withResolvedEditable(?EditableCellSpec $spec): static
    {
        $clone = clone $this;
        $clone->resolvedEditable = $spec;

        return $clone;
    }

    public function withoutEditable(): static
    {
        $clone = clone $this;
        $clone->editable = false;
        $clone->resolvedEditable = null;

        return $clone;
    }
}
