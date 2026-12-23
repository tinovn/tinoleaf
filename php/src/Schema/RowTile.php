<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Icon tile before the first cell of a row ($defs/RowTile, schema/v1 1.23). */
final readonly class RowTile implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public Icon $icon,
        public Hue $hue,
    ) {}
}
