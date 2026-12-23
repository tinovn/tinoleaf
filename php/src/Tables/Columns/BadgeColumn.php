<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use InvalidArgumentException;
use Tinoleaf\Schema\BadgeColumn as SchemaBadgeColumn;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;

/** Renders enum values as colored badges in a table cell. */
final class BadgeColumn extends Column
{
    /** @var list<BadgeOption> */
    private array $options = [];

    private bool $plain = false;

    private bool $editableOptionsSet = false;

    /** @var list<Choice> */
    private array $editableOptions = [];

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

    /**
     * Restricts inline cell editing choices to `$choices` (a non-empty subset of the matching form
     * field's static choices, verified at boot by `PanelChecker`). Also enables `->editable()`.
     *
     * @param  list<Choice>|array<array-key, string>  $choices
     */
    public function editableOptions(array $choices): self
    {
        $this->editable = true;
        $this->editableOptionsSet = true;
        $this->editableOptions = self::normalizeEditableChoices($choices, $this->column);

        return $this;
    }

    public function hasEditableOptions(): bool
    {
        return $this->editableOptionsSet;
    }

    /** @return list<Choice> */
    public function getEditableOptions(): array
    {
        return $this->editableOptions;
    }

    /**
     * Shows the label as plain text, without the badge and its color (`schema/v1` 1.22): for kinds, groups and
     * cycles, which are not a status. Filters, inline editing and CSV exports work as with a badge.
     */
    public function plain(): self
    {
        $this->plain = true;

        return $this;
    }

    public function withoutEditable(): static
    {
        $clone = parent::withoutEditable();
        $clone->editableOptionsSet = false;
        $clone->editableOptions = [];

        return $clone;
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
            editable: $this->resolvedEditable ?? ($this->editable
                ? new EditableCellSpec(kind: EditableCellKind::Select, options: $this->editableOptions)
                : null),
            plain: $this->plain,
        );
    }

    /**
     * @param  array<array-key, mixed>  $choices
     * @return list<Choice>
     */
    private static function normalizeEditableChoices(array $choices, string $name): array
    {
        $out = [];
        foreach ($choices as $key => $value) {
            if ($value instanceof Choice) {
                $out[] = $value;

                continue;
            }
            if (! is_string($value)) {
                throw new InvalidArgumentException(
                    "BadgeColumn `{$name}` editableOptions() expects Choice instances or value => label strings.",
                );
            }
            $out[] = new Choice(value: (string) $key, label: $value);
        }

        return $out;
    }
}
