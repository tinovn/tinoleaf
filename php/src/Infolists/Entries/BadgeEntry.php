<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists\Entries;

use Tinoleaf\Schema\BadgeEntry as SchemaBadgeEntry;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Color;

/** Renders read-only enum values as colored badges on a record view page. */
final class BadgeEntry extends Entry
{
    /** @var list<BadgeOption> */
    private array $options = [];

    private bool $plain = false;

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
     * @param  list<BadgeOption>  $options
     */
    public function options(array $options): self
    {
        foreach ($options as $option) {
            $this->options[] = $option;
        }

        return $this;
    }

    /**
     * Shows the label as plain text, without the badge and its color (`schema/v1` 1.22): for kinds, groups and
     * cycles, which are not a status. The colors of the options are not used.
     */
    public function plain(): self
    {
        $this->plain = true;

        return $this;
    }

    /** @return list<BadgeOption> */
    public function getOptions(): array
    {
        return $this->options;
    }

    public function toSchema(): SchemaBadgeEntry
    {
        return new SchemaBadgeEntry(
            name: $this->name(),
            label: $this->resolvedLabel(),
            options: $this->options,
            span: $this->span,
            plain: $this->plain,
        );
    }
}
