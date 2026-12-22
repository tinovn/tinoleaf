<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Schema\Field as SchemaField;
use Tinoleaf\Support\Label;

/**
 * Base builder for all 15 Tinoleaf form fields, usable in resource forms, repeaters and action dialogs.
 */
abstract class Field
{
    protected string $name;

    protected ?string $label = null;

    protected bool $required = false;

    protected bool $disabled = false;

    protected ?Condition $disabledWhen = null;

    protected ?Condition $visibleWhen = null;

    protected ?string $hint = null;

    protected ?string $placeholder = null;

    /** @var 'full'|1|2|3|4|null */
    protected int|string|null $span = null;

    protected bool $keepOnCreateAnother = false;

    /** @var list<mixed> */
    protected array $rules = [];

    protected function __construct(string $name)
    {
        if (trim($name) === '') {
            throw new InvalidArgumentException('Field name cannot be empty.');
        }
        $this->name = $name;
    }

    public function label(string $label): static
    {
        $this->label = $label;

        return $this;
    }

    public function required(bool $required = true): static
    {
        $this->required = $required;

        return $this;
    }

    public function disabled(bool $disabled = true): static
    {
        $this->disabled = $disabled;

        return $this;
    }

    public function disabledWhen(Condition $condition): static
    {
        $this->disabledWhen = $condition;

        return $this;
    }

    public function visibleWhen(Condition $condition): static
    {
        $this->visibleWhen = $condition;

        return $this;
    }

    public function hint(string $hint): static
    {
        $this->hint = $hint;

        return $this;
    }

    public function placeholder(string $placeholder): static
    {
        $this->placeholder = $placeholder;

        return $this;
    }

    public function columnSpan(int $columns): static
    {
        if ($columns < 1 || $columns > 4) {
            throw new InvalidArgumentException("Field `{$this->name}` columnSpan({$columns}) must be 1, 2, 3 or 4.");
        }
        $this->span = $columns;

        return $this;
    }

    public function columnSpanFull(): static
    {
        $this->span = 'full';

        return $this;
    }

    public function keepOnCreateAnother(bool $keep = true): static
    {
        $this->keepOnCreateAnother = $keep;

        return $this;
    }

    public function shouldKeepOnCreateAnother(): bool
    {
        return $this->keepOnCreateAnother;
    }

    /** @param  array<int, mixed>|string  $rules */
    public function rules(array|string $rules): static
    {
        $this->rules = is_string($rules)
            ? ($rules === '' ? [] : explode('|', $rules))
            : array_values($rules);

        return $this;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function getLabel(): string
    {
        return $this->label ?? Label::fromColumn($this->name);
    }

    public function hasCustomLabel(): bool
    {
        return $this->label !== null;
    }

    public function isRequired(): bool
    {
        return $this->required;
    }

    public function isDisabled(): bool
    {
        return $this->disabled;
    }

    public function getDisabledWhen(): ?Condition
    {
        return $this->disabledWhen;
    }

    public function getVisibleWhen(): ?Condition
    {
        return $this->visibleWhen;
    }

    public function getHint(): ?string
    {
        return $this->hint;
    }

    public function getPlaceholder(): ?string
    {
        return $this->placeholder;
    }

    /** @return 'full'|1|2|3|4|null */
    public function getSpan(): int|string|null
    {
        return $this->span;
    }

    public function getDefault(): mixed
    {
        return null;
    }

    /** @return list<mixed> */
    public function getRules(): array
    {
        return $this->rules;
    }

    /**
     * Returns intrinsic Laravel validation rules derived from this builder's configuration.
     *
     * @return list<mixed>
     */
    public function fieldValidationRules(): array
    {
        return [];
    }

    /**
     * Returns intrinsic Laravel element validation rules (`field.*`) for list-valued fields.
     *
     * @return list<mixed>
     */
    public function itemValidationRules(): array
    {
        return [];
    }

    protected static function listShapeRule(): Closure
    {
        return static function (string $attribute, mixed $value, Closure $fail): void {
            if (is_array($value) && ! array_is_list($value)) {
                $fail("The {$attribute} field must be a list.");
            }
        };
    }

    protected static function nonBooleanChoiceRule(): Closure
    {
        return static function (string $attribute, mixed $value, Closure $fail): void {
            if (is_bool($value) || is_float($value)) {
                $fail("The selected {$attribute} is invalid.");
            }
        };
    }

    /** @return array{target: string, titleColumn: string}|null */
    public function getRelationship(): ?array
    {
        return null;
    }

    /** @return array{relation: string, titleColumn: string}|null */
    public function getBelongsToMany(): ?array
    {
        return null;
    }

    public function getOptionsUsing(): ?Closure
    {
        return null;
    }

    /** @return list<string> */
    public function getDependsOn(): array
    {
        return [];
    }

    /** @return list<string> */
    public function getStaticChoices(): array
    {
        return [];
    }

    /** Validates cross-property invariants of this field builder. */
    public function validate(): void {}

    abstract public function toSchema(): SchemaField;

    protected function optionalText(?string $value): ?string
    {
        return $value === null || $value === '' ? null : $value;
    }
}
