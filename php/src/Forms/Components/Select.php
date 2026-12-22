<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use Closure;
use Illuminate\Validation\Rule;
use InvalidArgumentException;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\SelectField;

/**
 * Single-value select form field with static, relationship, or server-computed options.
 */
final class Select extends Field
{
    public const int MAX_DEPENDS_ON = 10;

    /** @var list<Choice> */
    private array $options = [];

    /** @var array{target: string, titleColumn: string}|null */
    private ?array $relationship = null;

    private bool $searchable = false;

    private ?Closure $optionsUsing = null;

    /** @var list<string> */
    private array $dependsOn = [];

    private ?string $default = null;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function option(string $value, string $label): self
    {
        if ($this->optionsUsing !== null) {
            throw new InvalidArgumentException("Select `{$this->name}` cannot combine optionsUsing() with static option(); remove one of them.");
        }
        $this->relationship = null;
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
            throw new InvalidArgumentException("Select `{$this->name}` cannot combine optionsUsing() with static options(); remove one of them.");
        }
        $this->relationship = null;
        $this->options = self::normalizeChoices($choices, $this->name);

        return $this;
    }

    public function relationship(string $modelOrRelation, string $titleColumn = 'name'): self
    {
        if ($this->optionsUsing !== null) {
            throw new InvalidArgumentException("Select `{$this->name}` cannot combine optionsUsing() with relationship(); remove one of them.");
        }
        if (trim($modelOrRelation) === '') {
            throw new InvalidArgumentException("Select `{$this->name}` relationship target cannot be empty.");
        }
        if (trim($titleColumn) === '') {
            throw new InvalidArgumentException("Select `{$this->name}` relationship titleColumn cannot be empty.");
        }
        $this->options = [];
        $this->relationship = [
            'target' => $modelOrRelation,
            'titleColumn' => $titleColumn,
        ];

        return $this;
    }

    public function searchable(bool $searchable = true): self
    {
        $this->searchable = $searchable;

        return $this;
    }

    public function optionsUsing(Closure $callback): self
    {
        if ($this->relationship !== null) {
            throw new InvalidArgumentException("Select `{$this->name}` cannot combine optionsUsing() with relationship(); remove one of them.");
        }
        if ($this->options !== []) {
            throw new InvalidArgumentException("Select `{$this->name}` cannot combine optionsUsing() with static option(); remove one of them.");
        }
        $this->optionsUsing = $callback;

        return $this;
    }

    public function dependsOn(string ...$fields): self
    {
        foreach ($fields as $field) {
            if (preg_match('/\A[A-Za-z_][A-Za-z0-9_.]*\z/', $field) !== 1 || strlen($field) > 128) {
                throw new InvalidArgumentException("Select `{$this->name}` dependsOn(`{$field}`) is not a valid field name.");
            }
            if ($field === $this->name) {
                throw new InvalidArgumentException("Select `{$this->name}` dependsOn() cannot reference itself.");
            }
            if (in_array($field, $this->dependsOn, true)) {
                throw new InvalidArgumentException("Select `{$this->name}` dependsOn() lists `{$field}` more than once.");
            }
            $this->dependsOn[] = $field;
        }
        if (count($this->dependsOn) > self::MAX_DEPENDS_ON) {
            $count = count($this->dependsOn);
            throw new InvalidArgumentException("Select `{$this->name}` dependsOn() may list at most ".self::MAX_DEPENDS_ON." fields (got {$count}).");
        }

        return $this;
    }

    public function default(string $value): self
    {
        $this->default = $value;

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

    public function isSearchable(): bool
    {
        return $this->searchable;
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

    public function getDefault(): ?string
    {
        return $this->default;
    }

    public function fieldValidationRules(): array
    {
        if ($this->relationship !== null || $this->optionsUsing !== null || $this->options === []) {
            return [];
        }

        return [
            self::nonBooleanChoiceRule(),
            Rule::in($this->getStaticChoices()),
        ];
    }

    public function validate(): void
    {
        if ($this->optionsUsing === null && $this->dependsOn !== []) {
            throw new InvalidArgumentException("Select `{$this->name}` sets dependsOn() without optionsUsing(); add ->optionsUsing() or remove ->dependsOn().");
        }
    }

    public function toSchema(): SelectField
    {
        $this->validate();

        return new SelectField(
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
            options_from_server: $this->optionsUsing !== null,
            depends_on: $this->dependsOn,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }

    /**
     * @param  array<array-key, mixed>  $choices
     * @return list<Choice>
     */
    private static function normalizeChoices(array $choices, string $name): array
    {
        $out = [];
        foreach ($choices as $key => $value) {
            if ($value instanceof Choice) {
                $out[] = $value;

                continue;
            }
            if (! is_string($value)) {
                throw new InvalidArgumentException("Select `{$name}` options() expects Choice instances or value => label strings.");
            }
            $out[] = new Choice(value: (string) $key, label: $value);
        }

        return $out;
    }
}
