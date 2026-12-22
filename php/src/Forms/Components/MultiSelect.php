<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use Closure;
use Illuminate\Validation\Rule;
use InvalidArgumentException;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\MultiSelectField;
use Tinoleaf\Support\Values;

/**
 * Multi-value select form field with static, relationship, belongs-to-many, or server-computed options.
 */
final class MultiSelect extends Field
{
    public const int MAX_ARRAY_ITEMS = 100;

    public const int MAX_DEPENDS_ON = 10;

    /** @var list<Choice> */
    private array $options = [];

    /** @var array{target: string, titleColumn: string}|null */
    private ?array $relationship = null;

    /** @var array{relation: string, titleColumn: string}|null */
    private ?array $belongsToMany = null;

    private bool $searchable = false;

    private ?int $minItems = null;

    private ?int $maxItems = null;

    private ?Closure $optionsUsing = null;

    /** @var list<string> */
    private array $dependsOn = [];

    /** @var list<string>|null */
    private ?array $default = null;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function option(string $value, string $label): self
    {
        if ($this->optionsUsing !== null) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` cannot combine optionsUsing() with static option()/options(); remove one of them.");
        }
        $this->relationship = null;
        $this->belongsToMany = null;
        $this->options[] = new Choice(value: $value, label: $label);

        return $this;
    }

    /**
     * Replaces static choices in declaration order and clears any earlier relationship.
     *
     * @param  list<Choice>|array<array-key, string>  $choices
     */
    public function options(array $choices): self
    {
        if ($this->optionsUsing !== null) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` cannot combine optionsUsing() with static option()/options(); remove one of them.");
        }
        $this->relationship = null;
        $this->belongsToMany = null;

        $out = [];
        foreach ($choices as $key => $value) {
            if ($value instanceof Choice) {
                $out[] = $value;

                continue;
            }
            $out[] = new Choice(value: (string) $key, label: $value);
        }
        $this->options = $out;

        return $this;
    }

    public function relationship(string $modelOrRelation, string $titleColumn = 'name'): self
    {
        if ($this->optionsUsing !== null) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` cannot combine optionsUsing() with relationship() or belongsToMany(); remove one of them.");
        }
        if (trim($modelOrRelation) === '') {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` relationship target cannot be empty.");
        }
        if (trim($titleColumn) === '') {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` relationship titleColumn cannot be empty.");
        }
        $this->options = [];
        $this->belongsToMany = null;
        $this->relationship = [
            'target' => $modelOrRelation,
            'titleColumn' => $titleColumn,
        ];

        return $this;
    }

    public function belongsToMany(string $eloquentRelation, string $titleColumn = 'name'): self
    {
        if ($this->optionsUsing !== null) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` cannot combine optionsUsing() with relationship() or belongsToMany(); remove one of them.");
        }
        if (trim($eloquentRelation) === '') {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` belongsToMany relation name cannot be empty.");
        }
        if (trim($titleColumn) === '') {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` belongsToMany titleColumn cannot be empty.");
        }
        $this->options = [];
        $this->relationship = null;
        $this->belongsToMany = [
            'relation' => $eloquentRelation,
            'titleColumn' => $titleColumn,
        ];

        return $this;
    }

    public function searchable(bool $searchable = true): self
    {
        $this->searchable = $searchable;

        return $this;
    }

    public function minItems(int $n): self
    {
        if ($n < 1 || $n > self::MAX_ARRAY_ITEMS) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` minItems({$n}) must be between 1 and ".self::MAX_ARRAY_ITEMS.'.');
        }
        $this->minItems = $n;

        return $this;
    }

    public function maxItems(int $n): self
    {
        if ($n < 1 || $n > self::MAX_ARRAY_ITEMS) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` maxItems({$n}) must be between 1 and ".self::MAX_ARRAY_ITEMS.'.');
        }
        $this->maxItems = $n;

        return $this;
    }

    public function optionsUsing(Closure $callback): self
    {
        if ($this->relationship !== null || $this->belongsToMany !== null) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` cannot combine optionsUsing() with relationship() or belongsToMany(); remove one of them.");
        }
        if ($this->options !== []) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` cannot combine optionsUsing() with static option()/options(); remove one of them.");
        }
        $this->optionsUsing = $callback;

        return $this;
    }

    public function dependsOn(string ...$fields): self
    {
        foreach ($fields as $field) {
            if (preg_match('/\A[A-Za-z_][A-Za-z0-9_.]*\z/', $field) !== 1 || strlen($field) > 128) {
                throw new InvalidArgumentException("MultiSelect `{$this->name}` dependsOn(`{$field}`) is not a valid field name.");
            }
            if ($field === $this->name) {
                throw new InvalidArgumentException("MultiSelect `{$this->name}` dependsOn() cannot reference itself.");
            }
            if (in_array($field, $this->dependsOn, true)) {
                throw new InvalidArgumentException("MultiSelect `{$this->name}` dependsOn() lists `{$field}` more than once.");
            }
            $this->dependsOn[] = $field;
        }
        if (count($this->dependsOn) > self::MAX_DEPENDS_ON) {
            $count = count($this->dependsOn);
            throw new InvalidArgumentException("MultiSelect `{$this->name}` dependsOn() may list at most ".self::MAX_DEPENDS_ON." fields (got {$count}).");
        }

        return $this;
    }

    /** @param  list<string>  $values */
    public function default(array $values): self
    {
        if (count($values) > self::MAX_ARRAY_ITEMS) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` default() may contain at most ".self::MAX_ARRAY_ITEMS.' items.');
        }
        $this->default = $values;

        return $this;
    }

    /** @return list<Choice> */
    public function getOptions(): array
    {
        return $this->options;
    }

    /** @return list<string> */
    public function getStaticChoices(): array
    {
        return array_map(static fn (Choice $choice): string => $choice->value, $this->options);
    }

    /** @return array{target: string, titleColumn: string}|null */
    public function getRelationship(): ?array
    {
        return $this->relationship;
    }

    /** @return array{relation: string, titleColumn: string}|null */
    public function getBelongsToMany(): ?array
    {
        return $this->belongsToMany;
    }

    public function isSearchable(): bool
    {
        return $this->searchable;
    }

    public function getMinItems(): ?int
    {
        return $this->minItems;
    }

    public function getMaxItems(): ?int
    {
        return $this->maxItems;
    }

    public function getOptionsUsing(): ?Closure
    {
        return $this->optionsUsing;
    }

    /** @return list<string> */
    public function getDependsOn(): array
    {
        return $this->dependsOn;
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
        if (
            $this->relationship === null
            && $this->belongsToMany === null
            && $this->optionsUsing === null
            && $this->options !== []
        ) {
            $rules[] = Rule::in($this->getStaticChoices());
        }

        return $rules;
    }

    public function validate(): void
    {
        if ($this->optionsUsing === null) {
            if ($this->dependsOn !== []) {
                throw new InvalidArgumentException("MultiSelect `{$this->name}` sets dependsOn() without optionsUsing(); add ->optionsUsing() or remove ->dependsOn().");
            }
            if ($this->relationship === null && $this->belongsToMany === null && $this->options === []) {
                throw new InvalidArgumentException("MultiSelect `{$this->name}` needs static options(), relationship(), belongsToMany(), or optionsUsing().");
            }
        }
        if ($this->minItems !== null && $this->maxItems !== null && $this->minItems > $this->maxItems) {
            throw new InvalidArgumentException("MultiSelect `{$this->name}` minItems({$this->minItems}) cannot exceed maxItems({$this->maxItems}).");
        }
    }

    public function toSchema(): MultiSelectField
    {
        $this->validate();

        return new MultiSelectField(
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
            options: $this->optionsUsing === null ? $this->options : [],
            searchable: $this->searchable,
            min_items: $this->minItems,
            max_items: $this->maxItems,
            options_from_server: $this->optionsUsing !== null,
            depends_on: $this->dependsOn,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }
}
