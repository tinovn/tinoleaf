<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

use Illuminate\Database\Eloquent\Model;

/**
 * Inspected Eloquent model: table, key, casts, hidden columns, SoftDeletes, BelongsTo relations, and columns.
 */
final readonly class InspectedModel
{
    /**
     * @param  class-string<Model>  $className
     * @param  list<InspectedColumn>  $columns
     * @param  list<InspectedBelongsTo>  $belongsTo
     * @param  list<string>  $hidden
     * @param  array<string, string>  $casts
     */
    public function __construct(
        public string $className,
        public string $shortName,
        public string $table,
        public string $primaryKey,
        public bool $usesSoftDeletes,
        public ?string $deletedAtColumn,
        public array $columns,
        public array $belongsTo = [],
        public array $hidden = [],
        public array $casts = [],
    ) {}

    public function column(string $name): ?InspectedColumn
    {
        foreach ($this->columns as $column) {
            if ($column->name === $name) {
                return $column;
            }
        }

        return null;
    }

    public function belongsToForForeignKey(string $foreignKey): ?InspectedBelongsTo
    {
        foreach ($this->belongsTo as $relation) {
            if ($relation->foreignKey === $foreignKey) {
                return $relation;
            }
        }

        return null;
    }

    public function belongsToByMethod(string $methodName): ?InspectedBelongsTo
    {
        foreach ($this->belongsTo as $relation) {
            if ($relation->methodName === $methodName) {
                return $relation;
            }
        }

        return null;
    }

    public function primaryKeyColumn(): ?InspectedColumn
    {
        foreach ($this->columns as $column) {
            if ($column->primaryKey) {
                return $column;
            }
        }

        return null;
    }
}
