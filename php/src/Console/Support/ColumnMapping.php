<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

/**
 * Mapping of a single model column to its Tinoleaf form field, table column, and rule hints.
 */
final readonly class ColumnMapping
{
    public function __construct(
        public InputType $input = InputType::None,
        public ColumnType $column = ColumnType::None,
        public bool $searchable = false,
        public int $maxLength = 0,
        public bool $unique = false,
        public string $skip = '',
    ) {}
}
