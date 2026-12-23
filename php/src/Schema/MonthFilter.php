<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Month table filter sent as filter[name]=YYYY-MM (schema/v1 1.23, $defs/MonthFilter). */
final readonly class MonthFilter implements Filter, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'month';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
    ) {
        $this->type = self::TYPE;
    }
}
