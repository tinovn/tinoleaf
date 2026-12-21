<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use InvalidArgumentException;
use Tinoleaf\Schema\Field as SchemaField;
use Tinoleaf\Schema\RepeaterField;
use Tinoleaf\Schema\RepeaterItem;

/**
 * Repeatable list of structured sub-field items up to 2 levels deep.
 */
final class Repeater extends Field
{
    public const int MAX_DEPTH = 2;

    public const int MIN_SUB_FIELDS = 1;

    public const int MAX_SUB_FIELDS = 30;

    public const int MIN_ITEMS_MIN = 0;

    public const int MAX_ITEMS_LIMIT = 200;

    /** @var list<Field> */
    private array $fields = [];

    private ?string $addLabel = null;

    private ?string $itemKey = null;

    private ?string $itemLabel = null;

    private ?string $lockField = null;

    private bool $reorderable = true;

    private bool $collapsible = false;

    private bool $cloneable = false;

    private ?int $minItems = null;

    private ?int $maxItems = null;

    private ?int $columns = null;

    /** @var list<RepeaterItem> */
    private array $default = [];

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function field(Field $field): self
    {
        if ($field instanceof self && $field->nestingDepth() >= self::MAX_DEPTH) {
            throw new InvalidArgumentException(
                "Repeater `{$this->name}` exceeds maximum nesting depth of ".self::MAX_DEPTH.' levels; nested repeaters cannot contain another repeater.'
            );
        }
        $this->fields[] = $field;

        return $this;
    }

    /** @param  list<Field>  $fields */
    public function fields(array $fields): self
    {
        foreach ($fields as $field) {
            $this->field($field);
        }

        return $this;
    }

    public function addLabel(string $label): self
    {
        $this->addLabel = $label;

        return $this;
    }

    public function itemKey(string $key): self
    {
        self::requireValidFieldName($key, 'itemKey', $this->name);
        $this->itemKey = $key;

        return $this;
    }

    public function itemLabel(string $subFieldName): self
    {
        self::requireValidFieldName($subFieldName, 'itemLabel', $this->name);
        $this->itemLabel = $subFieldName;

        return $this;
    }

    public function lockField(string $flagName): self
    {
        self::requireValidFieldName($flagName, 'lockField', $this->name);
        $this->lockField = $flagName;

        return $this;
    }

    public function reorderable(bool $enabled = true): self
    {
        $this->reorderable = $enabled;

        return $this;
    }

    public function collapsible(bool $enabled = true): self
    {
        $this->collapsible = $enabled;

        return $this;
    }

    public function cloneable(bool $enabled = true): self
    {
        $this->cloneable = $enabled;

        return $this;
    }

    public function minItems(int $n): self
    {
        if ($n < self::MIN_ITEMS_MIN || $n > self::MAX_ITEMS_LIMIT) {
            throw new InvalidArgumentException("Repeater `{$this->name}` minItems({$n}) must be between ".self::MIN_ITEMS_MIN.' and '.self::MAX_ITEMS_LIMIT.'.');
        }
        $this->minItems = $n;

        return $this;
    }

    public function maxItems(int $n): self
    {
        if ($n < 1 || $n > self::MAX_ITEMS_LIMIT) {
            throw new InvalidArgumentException("Repeater `{$this->name}` maxItems({$n}) must be between 1 and ".self::MAX_ITEMS_LIMIT.'.');
        }
        $this->maxItems = $n;

        return $this;
    }

    public function columns(int $columns): self
    {
        if ($columns < 1 || $columns > 4) {
            throw new InvalidArgumentException("Repeater `{$this->name}` columns({$columns}) must be 1, 2, 3 or 4.");
        }
        $this->columns = $columns;

        return $this;
    }

    /** @param  list<RepeaterItem|array<string, mixed>>  $items */
    public function default(array $items): self
    {
        $out = [];
        foreach ($items as $item) {
            if ($item instanceof RepeaterItem) {
                $out[] = $item;

                continue;
            }
            if (! is_array($item) || ($item !== [] && array_is_list($item))) {
                throw new InvalidArgumentException("Repeater `{$this->name}` default() expects RepeaterItem instances or associative arrays.");
            }
            $out[] = new RepeaterItem($item);
        }
        $this->default = $out;

        return $this;
    }

    /** @return list<Field> */
    public function getFields(): array
    {
        return $this->fields;
    }

    public function getAddLabel(): ?string
    {
        return $this->addLabel;
    }

    public function getItemKey(): ?string
    {
        return $this->itemKey;
    }

    public function getItemLabel(): ?string
    {
        return $this->itemLabel;
    }

    public function getLockField(): ?string
    {
        return $this->lockField;
    }

    public function isReorderable(): bool
    {
        return $this->reorderable;
    }

    public function isCollapsible(): bool
    {
        return $this->collapsible;
    }

    public function isCloneable(): bool
    {
        return $this->cloneable;
    }

    public function getMinItems(): ?int
    {
        return $this->minItems;
    }

    public function getMaxItems(): ?int
    {
        return $this->maxItems;
    }

    public function getColumns(): ?int
    {
        return $this->columns;
    }

    /** @return list<RepeaterItem> */
    public function getDefault(): array
    {
        return $this->default;
    }

    public function nestingDepth(): int
    {
        $maxChild = 0;
        foreach ($this->fields as $field) {
            if ($field instanceof self) {
                $maxChild = max($maxChild, $field->nestingDepth());
            }
        }

        return 1 + $maxChild;
    }

    public function validate(int $depth = 1): void
    {
        if ($depth > self::MAX_DEPTH) {
            throw new InvalidArgumentException(
                "Repeater `{$this->name}` exceeds maximum nesting depth of ".self::MAX_DEPTH.' levels; nested repeaters cannot contain another repeater.'
            );
        }

        $subCount = count($this->fields);
        if ($subCount < self::MIN_SUB_FIELDS || $subCount > self::MAX_SUB_FIELDS) {
            throw new InvalidArgumentException(
                "Repeater `{$this->name}` must declare between ".self::MIN_SUB_FIELDS.' and '.self::MAX_SUB_FIELDS." sub-fields (got {$subCount})."
            );
        }

        if ($this->lockField !== null && $this->itemKey === null) {
            throw new InvalidArgumentException(
                "Repeater `{$this->name}` lockField(`{$this->lockField}`) requires itemKey(): without a key the server cannot tell a stored item from a new one."
            );
        }

        if ($this->itemKey !== null && $this->lockField !== null && $this->itemKey === $this->lockField) {
            throw new InvalidArgumentException("Repeater `{$this->name}` itemKey and lockField cannot share the same name `{$this->itemKey}`.");
        }

        if ($this->minItems !== null && $this->maxItems !== null && $this->minItems > $this->maxItems) {
            throw new InvalidArgumentException("Repeater `{$this->name}` minItems({$this->minItems}) cannot exceed maxItems({$this->maxItems}).");
        }

        $cols = $this->columns ?? 1;
        /** @var array<string, Field> $byName */
        $byName = [];

        foreach ($this->fields as $sub) {
            $subName = $sub->getName();
            if (preg_match('/\A[A-Za-z_][A-Za-z0-9_.]*\z/', $subName) !== 1 || strlen($subName) > 128) {
                throw new InvalidArgumentException("Repeater `{$this->name}` sub-field `{$subName}` is not a valid field name.");
            }
            if (isset($byName[$subName])) {
                throw new InvalidArgumentException("Repeater `{$this->name}` has duplicate sub-field `{$subName}`.");
            }
            if ($this->itemKey !== null && $subName === $this->itemKey) {
                throw new InvalidArgumentException("Repeater `{$this->name}` sub-field `{$subName}` collides with itemKey `{$this->itemKey}`.");
            }
            if ($this->lockField !== null && $subName === $this->lockField) {
                throw new InvalidArgumentException("Repeater `{$this->name}` sub-field `{$subName}` collides with lockField `{$this->lockField}`.");
            }
            if ($sub instanceof FileUpload) {
                throw new InvalidArgumentException("Repeater `{$this->name}` sub-field `{$subName}` is a FileUpload, which cannot be used inside a Repeater.");
            }
            if ($sub instanceof JsonInput) {
                throw new InvalidArgumentException("Repeater `{$this->name}` sub-field `{$subName}` is a JsonInput, which cannot be used inside a Repeater.");
            }
            if ($sub->getRelationship() !== null || $sub->getBelongsToMany() !== null) {
                throw new InvalidArgumentException("Repeater `{$this->name}` sub-field `{$subName}` uses a relationship, which cannot be used inside a Repeater; use static options instead.");
            }

            $span = $sub->getSpan();
            if (is_int($span) && $span > $cols) {
                throw new InvalidArgumentException("Repeater `{$this->name}` sub-field `{$subName}` columnSpan({$span}) exceeds repeater columns({$cols}).");
            }

            $byName[$subName] = $sub;

            if ($sub instanceof self) {
                $sub->validate($depth + 1);
            } else {
                $sub->validate();
            }
        }

        if ($this->itemLabel !== null) {
            if (! isset($byName[$this->itemLabel])) {
                throw new InvalidArgumentException("Repeater `{$this->name}` itemLabel(`{$this->itemLabel}`) must name a declared sub-field of this Repeater.");
            }
            if ($byName[$this->itemLabel] instanceof self) {
                throw new InvalidArgumentException("Repeater `{$this->name}` itemLabel(`{$this->itemLabel}`) cannot name a nested Repeater sub-field.");
            }
        }
    }

    public function toSchema(): RepeaterField
    {
        $this->validate(1);

        return new RepeaterField(
            name: $this->name,
            label: $this->getLabel(),
            fields: array_map(static fn (Field $field): SchemaField => $field->toSchema(), $this->fields),
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            span: $this->span,
            default: $this->default,
            add_label: $this->optionalText($this->addLabel),
            item_key: $this->itemKey,
            item_label: $this->itemLabel,
            lock_field: $this->lockField,
            reorderable: $this->reorderable,
            collapsible: $this->collapsible,
            cloneable: $this->cloneable,
            min_items: $this->minItems,
            max_items: $this->maxItems,
            columns: $this->columns,
        );
    }

    private static function requireValidFieldName(string $value, string $method, string $repeaterName): void
    {
        if (preg_match('/\A[A-Za-z_][A-Za-z0-9_.]*\z/', $value) !== 1 || strlen($value) > 128) {
            throw new InvalidArgumentException("Repeater `{$repeaterName}` {$method}(`{$value}`) is not a valid field name.");
        }
    }
}
