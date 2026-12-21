<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

/**
 * Metadata of a single database column on an Eloquent model.
 */
final readonly class InspectedColumn
{
    public function __construct(
        public string $name,
        public FieldKind $kind,
        public string $rawType,
        public bool $nullable = false,
        public bool $hasDefault = false,
        public bool $primaryKey = false,
        public bool $autoIncrement = false,
        public bool $hidden = false,
    ) {}
}
