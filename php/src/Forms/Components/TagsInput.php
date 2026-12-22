<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use InvalidArgumentException;
use Tinoleaf\Schema\TagsField;
use Tinoleaf\Support\Values;

/**
 * Free-text tags form field with optional clickable suggestions.
 */
final class TagsInput extends Field
{
    public const int MAX_ARRAY_ITEMS = 100;

    /** @var list<string> */
    private array $suggestions = [];

    private ?int $maxItems = null;

    private ?int $maxTagLength = null;

    /** @var list<string>|null */
    private ?array $default = null;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function suggestions(string ...$values): self
    {
        $this->suggestions = array_values($values);

        return $this;
    }

    public function maxItems(int $n): self
    {
        if ($n < 1 || $n > self::MAX_ARRAY_ITEMS) {
            throw new InvalidArgumentException("TagsInput `{$this->name}` maxItems({$n}) must be between 1 and ".self::MAX_ARRAY_ITEMS.'.');
        }
        $this->maxItems = $n;

        return $this;
    }

    public function maxTagLength(int $n): self
    {
        if ($n < 1) {
            throw new InvalidArgumentException("TagsInput `{$this->name}` maxTagLength({$n}) must be at least 1.");
        }
        $this->maxTagLength = $n;

        return $this;
    }

    /** @param  list<string>  $values */
    public function default(array $values): self
    {
        if (count($values) > self::MAX_ARRAY_ITEMS) {
            throw new InvalidArgumentException("TagsInput `{$this->name}` default() may contain at most ".self::MAX_ARRAY_ITEMS.' items.');
        }
        $this->default = $values;

        return $this;
    }

    /** @return list<string> */
    public function getSuggestions(): array
    {
        return $this->suggestions;
    }

    public function getMaxItems(): ?int
    {
        return $this->maxItems;
    }

    public function getMaxTagLength(): ?int
    {
        return $this->maxTagLength;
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

        return [
            'array',
            self::listShapeRule(),
            'max:'.$maxItems,
        ];
    }

    public function itemValidationRules(): array
    {
        $rules = ['string'];
        if ($this->maxTagLength !== null) {
            $rules[] = 'max:'.$this->maxTagLength;
        }

        return $rules;
    }

    public function toSchema(): TagsField
    {
        return new TagsField(
            name: $this->name,
            label: $this->getLabel(),
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            placeholder: $this->optionalText($this->placeholder),
            span: $this->span,
            default: $this->default,
            suggestions: $this->suggestions,
            max_items: $this->maxItems,
            max_tag_length: $this->maxTagLength,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }
}
