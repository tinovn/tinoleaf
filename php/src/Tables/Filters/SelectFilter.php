<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Filters;

use InvalidArgumentException;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\FilterDisplay;
use Tinoleaf\Schema\SelectFilter as SchemaSelectFilter;

/** Single-choice table filter sent as filter[name]=<value>. */
final class SelectFilter extends Filter
{
    /** @var list<Choice> */
    private array $options = [];

    private ?string $relationshipTarget = null;

    private ?string $relationshipTitleColumn = null;

    private bool $searchable = false;

    private ?FilterDisplay $display = null;

    private ?string $default = null;

    private bool $hasDefault = false;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Appends a static choice and clears any earlier relationship(). */
    public function option(string $value, string $label): self
    {
        $this->relationshipTarget = null;
        $this->relationshipTitleColumn = null;
        $this->options[] = new Choice(value: $value, label: $label);

        return $this;
    }

    /**
     * Appends static choices (list of Choice or value => label map) and clears any earlier relationship().
     *
     * @param  array<int|string, Choice|string>  $choices
     */
    public function options(array $choices): self
    {
        $this->relationshipTarget = null;
        $this->relationshipTitleColumn = null;

        foreach ($choices as $value => $choice) {
            if ($choice instanceof Choice) {
                $this->options[] = $choice;

                continue;
            }
            $this->options[] = new Choice(value: (string) $value, label: $choice);
        }

        return $this;
    }

    /** Loads choices from the related model/relation and clears any earlier static options. */
    public function relationship(string $modelOrRelation, string $titleColumn = 'name'): self
    {
        $this->options = [];
        $this->relationshipTarget = $modelOrRelation;
        $this->relationshipTitleColumn = $titleColumn;

        return $this;
    }

    public function searchable(bool $searchable = true): self
    {
        $this->searchable = $searchable;

        return $this;
    }

    public function chips(bool $chips = true): self
    {
        $this->display = $chips ? FilterDisplay::Chips : null;

        return $this;
    }

    public function default(string $value): self
    {
        $this->default = $value;
        $this->hasDefault = true;

        return $this;
    }

    /** @return list<Choice> */
    public function getOptions(): array
    {
        return $this->options;
    }

    /** @return list<string> */
    public function getChoiceValues(): array
    {
        return array_map(static fn (Choice $choice): string => $choice->value, $this->options);
    }

    public function hasRelationship(): bool
    {
        return $this->relationshipTarget !== null;
    }

    public function getRelationshipTarget(): ?string
    {
        return $this->relationshipTarget;
    }

    public function getRelationshipTitleColumn(): ?string
    {
        return $this->relationshipTitleColumn;
    }

    public function isSearchable(): bool
    {
        return $this->searchable;
    }

    public function isChips(): bool
    {
        return $this->display === FilterDisplay::Chips;
    }

    public function getDisplay(): ?FilterDisplay
    {
        return $this->display;
    }

    public function hasDefault(): bool
    {
        return $this->hasDefault;
    }

    public function getDefault(): ?string
    {
        return $this->default;
    }

    public function validate(string $where = ''): void
    {
        $prefix = $where !== '' ? "{$where}: " : '';
        if ($this->hasDefault && $this->options !== [] && ! in_array($this->default, $this->getChoiceValues(), true)) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sfilter `%s` default("%s") is not among its static options; pick one of the declared options.',
                    $prefix,
                    $this->name,
                    (string) $this->default,
                ),
            );
        }
    }

    public function toSchema(): SchemaSelectFilter
    {
        return new SchemaSelectFilter(
            name: $this->name,
            label: $this->getLabel(),
            options: $this->options,
            searchable: $this->searchable,
            display: $this->display,
            default: ($this->hasDefault && $this->default !== null && $this->default !== '') ? $this->default : null,
        );
    }
}
