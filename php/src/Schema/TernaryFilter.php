<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Boolean table filter sent as filter[name]=true or false ($defs/TernaryFilter). */
final readonly class TernaryFilter implements Filter, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'ternary';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public ?string $true_label = null,
        public ?string $false_label = null,
        public ?bool $default = null,
    ) {
        $this->type = self::TYPE;
    }
}
