<?php

declare(strict_types=1);

namespace Tinoleaf\Relations;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\RelationKind;
use Tinoleaf\Tables\Table;

/** Declares a has_many relation manager linking a parent resource to child records via a foreign key column. */
final class HasManyRelation extends RelationManager
{
    private ?Closure $formBuilder = null;

    /** @param  class-string  $childResourceClass */
    private function __construct(
        string $name,
        string $childResourceClass,
        private readonly string $foreignKey,
    ) {
        parent::__construct($name, $childResourceClass);
    }

    /** @param  class-string  $childResourceClass */
    public static function make(string $name, string $childResourceClass, string $foreignKey): self
    {
        return new self($name, $childResourceClass, $foreignKey);
    }

    /** Configures the modal create/edit form for child records; must not include the parent foreign key. */
    public function form(Closure $configure): self
    {
        $this->formBuilder = $configure;

        return $this;
    }

    public function getKind(): RelationKind
    {
        return RelationKind::HasMany;
    }

    public function getForeignKey(): string
    {
        return $this->foreignKey;
    }

    public function hasForm(): bool
    {
        return $this->formBuilder !== null;
    }

    public function getFormBuilder(): ?Closure
    {
        return $this->formBuilder;
    }

    /**
     * Checks that a resolved form does not expose the parent foreign-key column (the server binds it automatically).
     *
     * @param  list<string>  $fieldNames
     */
    public function validateFormFieldNames(array $fieldNames, string $where = ''): void
    {
        $prefix = $where !== '' ? "{$where} relation `{$this->name}`: " : "relation `{$this->name}`: ";
        if (in_array($this->foreignKey, $fieldNames, true)) {
            throw new InvalidArgumentException(
                "{$prefix}has_many form must not include the parent foreign-key column `{$this->foreignKey}`. Remove `{$this->foreignKey}` from ->form(..): the server binds it to the parent record automatically.",
            );
        }
    }

    public function validate(
        string $where = '',
        ?Table $resolvedTable = null,
        bool $parentHasInfolist = true,
        ?string $defaultTitle = null,
    ): void {
        parent::validate($where, $resolvedTable, $parentHasInfolist, $defaultTitle);

        $prefix = $where !== '' ? "{$where} relation `{$this->name}`: " : "relation `{$this->name}`: ";
        if (trim($this->foreignKey) === '') {
            throw new InvalidArgumentException("{$prefix}foreign key column cannot be empty.");
        }
    }
}
