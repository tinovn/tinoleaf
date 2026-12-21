<?php

declare(strict_types=1);

namespace Tinoleaf\Forms;

use InvalidArgumentException;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Schema\Field as SchemaField;
use Tinoleaf\Schema\Section as SchemaSection;
use Tinoleaf\Schema\SectionItem;

/**
 * Group of related form fields and optional fieldsets inside a Form or Tab.
 */
final class Section
{
    private ?string $description = null;

    private bool $aside = false;

    private ?int $columns = null;

    /** @var list<Field|Fieldset> */
    private array $items = [];

    private function __construct(
        private readonly string $title,
    ) {}

    public static function make(string $title = ''): self
    {
        return new self($title);
    }

    public function description(string $description): self
    {
        $this->description = $description;

        return $this;
    }

    public function aside(bool $aside = true): self
    {
        $this->aside = $aside;

        return $this;
    }

    public function columns(int $columns): self
    {
        if ($columns < 1 || $columns > 4) {
            throw new InvalidArgumentException("Section `{$this->title}` columns({$columns}) must be 1, 2, 3 or 4.");
        }
        $this->columns = $columns;

        return $this;
    }

    public function field(Field $field): self
    {
        $this->items[] = $field;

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

    public function fieldset(Fieldset $fieldset): self
    {
        $this->items[] = $fieldset;

        return $this;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function isAside(): bool
    {
        return $this->aside;
    }

    public function getColumns(): ?int
    {
        return $this->columns;
    }

    /** @return list<Field|Fieldset> */
    public function getItems(): array
    {
        return $this->items;
    }

    public function hasFieldsets(): bool
    {
        foreach ($this->items as $item) {
            if ($item instanceof Fieldset) {
                return true;
            }
        }

        return false;
    }

    /** @return list<Field> */
    public function allFields(): array
    {
        $out = [];
        foreach ($this->items as $item) {
            if ($item instanceof Fieldset) {
                foreach ($item->getFields() as $field) {
                    $out[] = $field;
                }
            } else {
                $out[] = $item;
            }
        }

        return $out;
    }

    /** True when created implicitly by Form::field() / Tab::field() with no title, aside, or column count. */
    public function isImplicitUntitled(): bool
    {
        return $this->title === '' && ! $this->aside && $this->columns === null;
    }

    public function toSchema(): SchemaSection
    {
        if ($this->items === []) {
            throw new InvalidArgumentException("Section `{$this->title}` has no field.");
        }

        $title = $this->title === '' ? null : $this->title;
        $description = ($this->description === null || $this->description === '') ? null : $this->description;

        if ($this->hasFieldsets()) {
            $schemaItems = array_map(
                static fn (Field|Fieldset $item): SectionItem => $item->toSchema(),
                $this->items,
            );

            return new SchemaSection(
                fields: [],
                title: $title,
                description: $description,
                aside: $this->aside,
                columns: $this->columns,
                items: $schemaItems,
            );
        }

        $schemaFields = [];
        foreach ($this->items as $item) {
            if ($item instanceof Field) {
                $schemaFields[] = $item->toSchema();
            }
        }

        /** @var list<SchemaField> $schemaFields */
        return new SchemaSection(
            fields: $schemaFields,
            title: $title,
            description: $description,
            aside: $this->aside,
            columns: $this->columns,
        );
    }
}
