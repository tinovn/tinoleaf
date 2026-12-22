<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use Illuminate\Validation\Rule;
use InvalidArgumentException;
use Tinoleaf\Schema\CheckboxListField;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\ChoiceWithDescription;
use Tinoleaf\Support\Values;

/**
 * Checklist multi-select form field with optional per-option helper descriptions.
 */
final class CheckboxList extends Field
{
    public const int MAX_ARRAY_ITEMS = 100;

    /** @var list<ChoiceWithDescription> */
    private array $options = [];

    private ?int $columns = null;

    private bool $bulkToggleable = false;

    private ?int $minItems = null;

    private ?int $maxItems = null;

    /** @var list<string>|null */
    private ?array $default = null;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function option(string $value, string $label): self
    {
        $this->options[] = new ChoiceWithDescription(value: $value, label: $label);

        return $this;
    }

    public function optionWithDescription(string $value, string $label, string $description): self
    {
        $this->options[] = new ChoiceWithDescription(
            value: $value,
            label: $label,
            description: $description === '' ? null : $description,
        );

        return $this;
    }

    /**
     * Replaces all choices in declaration order.
     *
     * @param  list<Choice|ChoiceWithDescription>|array<array-key, string>  $choices
     */
    public function options(array $choices): self
    {
        $out = [];
        foreach ($choices as $key => $value) {
            if ($value instanceof ChoiceWithDescription) {
                $out[] = $value;

                continue;
            }
            if ($value instanceof Choice) {
                $out[] = new ChoiceWithDescription(value: $value->value, label: $value->label);

                continue;
            }
            $out[] = new ChoiceWithDescription(value: (string) $key, label: $value);
        }
        $this->options = $out;

        return $this;
    }

    public function columns(int $columns): self
    {
        if ($columns < 1 || $columns > 3) {
            throw new InvalidArgumentException("CheckboxList `{$this->name}` columns({$columns}) must be 1, 2 or 3.");
        }
        $this->columns = $columns;

        return $this;
    }

    public function bulkToggleable(bool $enabled = true): self
    {
        $this->bulkToggleable = $enabled;

        return $this;
    }

    public function minItems(int $n): self
    {
        if ($n < 1 || $n > self::MAX_ARRAY_ITEMS) {
            throw new InvalidArgumentException("CheckboxList `{$this->name}` minItems({$n}) must be between 1 and ".self::MAX_ARRAY_ITEMS.'.');
        }
        $this->minItems = $n;

        return $this;
    }

    public function maxItems(int $n): self
    {
        if ($n < 1 || $n > self::MAX_ARRAY_ITEMS) {
            throw new InvalidArgumentException("CheckboxList `{$this->name}` maxItems({$n}) must be between 1 and ".self::MAX_ARRAY_ITEMS.'.');
        }
        $this->maxItems = $n;

        return $this;
    }

    /** @param  list<string>  $values */
    public function default(array $values): self
    {
        if (count($values) > self::MAX_ARRAY_ITEMS) {
            throw new InvalidArgumentException("CheckboxList `{$this->name}` default() may contain at most ".self::MAX_ARRAY_ITEMS.' items.');
        }
        $this->default = $values;

        return $this;
    }

    /** @return list<ChoiceWithDescription> */
    public function getOptions(): array
    {
        return $this->options;
    }

    /** @return list<string> */
    public function getStaticChoices(): array
    {
        return array_map(static fn (ChoiceWithDescription $choice): string => $choice->value, $this->options);
    }

    public function getColumns(): ?int
    {
        return $this->columns;
    }

    public function isBulkToggleable(): bool
    {
        return $this->bulkToggleable;
    }

    public function getMinItems(): ?int
    {
        return $this->minItems;
    }

    public function getMaxItems(): ?int
    {
        return $this->maxItems;
    }

    /** @return list<string>|null */
    public function getDefault(): ?array
    {
        return $this->default;
    }

    public function fieldValidationRules(): array
    {
        $maxItems = $this->maxItems !== null
            ? min(Values::MAX_ARRAY_ITEMS, $this->maxItems)
            : Values::MAX_ARRAY_ITEMS;

        $rules = [
            'array',
            self::listShapeRule(),
            'max:'.$maxItems,
        ];
        if ($this->minItems !== null) {
            $rules[] = 'min:'.$this->minItems;
        }

        return $rules;
    }

    public function itemValidationRules(): array
    {
        $rules = ['string'];
        if ($this->options !== []) {
            $rules[] = Rule::in($this->getStaticChoices());
        }

        return $rules;
    }

    public function validate(): void
    {
        if ($this->options === []) {
            throw new InvalidArgumentException("CheckboxList `{$this->name}` needs at least one option.");
        }
        if ($this->minItems !== null && $this->maxItems !== null && $this->minItems > $this->maxItems) {
            throw new InvalidArgumentException("CheckboxList `{$this->name}` minItems({$this->minItems}) cannot exceed maxItems({$this->maxItems}).");
        }
    }

    public function toSchema(): CheckboxListField
    {
        $this->validate();

        return new CheckboxListField(
            name: $this->name,
            label: $this->getLabel(),
            options: $this->options,
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            placeholder: $this->optionalText($this->placeholder),
            span: $this->span,
            default: $this->default,
            columns: $this->columns,
            bulk_toggleable: $this->bulkToggleable,
            min_items: $this->minItems,
            max_items: $this->maxItems,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }
}
