<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Tinoleaf\Schema\BadgeColumn as SchemaBadgeColumn;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Color;

/** Renders enum values as colored badges in a table cell. */
final class BadgeColumn extends Column
{
    /** @var list<BadgeOption> */
    private array $options = [];

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Adds a badge mapping showing $value with $label in semantic $color. */
    public function option(string $value, string $label, Color $color): self
    {
        $this->options[] = new BadgeOption(
            value: $value,
            label: $label,
            color: $color,
        );

        return $this;
    }

    /**
     * Appends a list of BadgeOption mappings.
     *
     * @param  list<BadgeOption>  $badgeOptions
     */
    public function options(array $badgeOptions): self
    {
        foreach ($badgeOptions as $option) {
            $this->options[] = $option;
        }

        return $this;
    }

    /** @return list<BadgeOption> */
    public function getOptions(): array
    {
        return $this->options;
    }

    public function toSchema(): SchemaBadgeColumn
    {
        return new SchemaBadgeColumn(
            name: $this->name(),
            label: $this->resolvedLabel(),
            options: $this->options,
            sortable: $this->sortable,
            searchable: false,
            hide_below: $this->hideBelow,
        );
    }
}
