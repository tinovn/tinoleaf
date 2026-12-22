<?php

declare(strict_types=1);

namespace Tinoleaf\Relations;

use InvalidArgumentException;
use Tinoleaf\Schema\RelationKind;
use Tinoleaf\Tables\Table;

/** Declares a belongs_to_many relation manager linking records via a pivot relation with attach/detach support. */
final class BelongsToManyRelation extends RelationManager
{
    /** @param  class-string  $childResourceClass */
    private function __construct(
        string $name,
        private readonly string $eloquentRelation,
        string $childResourceClass,
        private readonly string $titleColumn,
    ) {
        parent::__construct($name, $childResourceClass);
    }

    /** @param  class-string  $childResourceClass */
    public static function make(
        string $name,
        string $eloquentRelation,
        string $childResourceClass,
        string $titleColumn = 'name',
    ): self {
        return new self($name, $eloquentRelation, $childResourceClass, $titleColumn);
    }

    public function getKind(): RelationKind
    {
        return RelationKind::BelongsToMany;
    }

    public function getEloquentRelation(): string
    {
        return $this->eloquentRelation;
    }

    public function getTitleColumn(): string
    {
        return $this->titleColumn;
    }

    public function validate(
        string $where = '',
        ?Table $resolvedTable = null,
        bool $parentHasInfolist = true,
        ?string $defaultTitle = null,
    ): void {
        parent::validate($where, $resolvedTable, $parentHasInfolist, $defaultTitle);

        $prefix = $where !== '' ? "{$where} relation `{$this->name}`: " : "relation `{$this->name}`: ";
        if (trim($this->eloquentRelation) === '') {
            throw new InvalidArgumentException(
                "{$prefix}pivot relation name cannot be empty. Pass the Eloquent relation name (such as \"tags\") to BelongsToManyRelation::make.",
            );
        }
        if (trim($this->titleColumn) === '') {
            throw new InvalidArgumentException("{$prefix}title column cannot be empty.");
        }
    }

    /** belongs_to_many does not support _reorder; strip inherited reorder settings without mutating the source table. */
    protected function normalizeTable(Table $table): Table
    {
        $table = parent::normalizeTable($table);
        if (! $table->isReorderable() && $table->getBeforeReorder() === null) {
            return $table;
        }

        return (clone $table)->withoutReorderable();
    }
}
