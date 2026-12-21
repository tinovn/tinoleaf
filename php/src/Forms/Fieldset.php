<?php

declare(strict_types=1);

namespace Tinoleaf\Forms;

use InvalidArgumentException;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Schema\Field as SchemaField;
use Tinoleaf\Schema\Fieldset as SchemaFieldset;

/**
 * Lightweight titled group of form fields inside a Section.
 */
final class Fieldset
{
    private ?int $columns = null;

    /** @var list<Field> */
    private array $fields = [];

    private function __construct(
        private readonly string $title,
    ) {}

    public static function make(string $title): self
    {
        if (trim($title) === '') {
            throw new InvalidArgumentException('Fieldset title cannot be empty.');
        }

        return new self($title);
    }

    public function columns(int $columns): self
    {
        if ($columns < 1 || $columns > 4) {
            throw new InvalidArgumentException("Fieldset `{$this->title}` columns({$columns}) must be 1, 2, 3 or 4.");
        }
        $this->columns = $columns;

        return $this;
    }

    public function field(Field $field): self
    {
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

    public function getTitle(): string
    {
        return $this->title;
    }

    public function getColumns(): ?int
    {
        return $this->columns;
    }

    /** @return list<Field> */
    public function getFields(): array
    {
        return $this->fields;
    }

    public function toSchema(): SchemaFieldset
    {
        if ($this->fields === []) {
            throw new InvalidArgumentException("Fieldset `{$this->title}` has no field.");
        }

        return new SchemaFieldset(
            title: $this->title,
            fields: array_map(static fn (Field $field): SchemaField => $field->toSchema(), $this->fields),
            columns: $this->columns,
        );
    }
}
