<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Built-in bulk table action (bulk_delete, bulk_restore, bulk_force_delete) in $defs/BulkAction. */
final readonly class BuiltinBulkAction implements BulkAction, JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public BulkActionType $type,
    ) {}

    public static function bulkDelete(): self
    {
        return new self(BulkActionType::BulkDelete);
    }

    public static function bulkRestore(): self
    {
        return new self(BulkActionType::BulkRestore);
    }

    public static function bulkForceDelete(): self
    {
        return new self(BulkActionType::BulkForceDelete);
    }
}
