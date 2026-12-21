<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Built-in per-row table action (view, edit, delete, restore, force_delete) in $defs/RowAction. */
final readonly class BuiltinRowAction implements JsonSerializable, RowAction
{
    use SerializesToSchemaJson;

    public function __construct(
        public RowActionType $type,
    ) {}

    public static function view(): self
    {
        return new self(RowActionType::View);
    }

    public static function edit(): self
    {
        return new self(RowActionType::Edit);
    }

    public static function delete(): self
    {
        return new self(RowActionType::Delete);
    }

    public static function restore(): self
    {
        return new self(RowActionType::Restore);
    }

    public static function forceDelete(): self
    {
        return new self(RowActionType::ForceDelete);
    }
}
