<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Resource-backed table block embedded inside a custom page ($defs/CustomPageTableBlock). */
final readonly class CustomPageTableBlock implements CustomPageBlock, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'table';

    public string $type;

    public function __construct(
        public string $id,
        public string $title,
        public string $resource,
        public Table $table,
        public ?string $description = null,
    ) {
        $this->type = self::TYPE;
    }
}
