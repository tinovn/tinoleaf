<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** KPI statistics dashboard widget loaded from GET {path}/_widgets/{id} ($defs/StatsWidget). */
final readonly class StatsWidget implements JsonSerializable, Widget
{
    use SerializesToSchemaJson;

    public const string TYPE = 'stats';

    public string $type;

    public function __construct(
        public string $id,
        public ?string $title = null,
        public ?WidgetSpan $span = null,
    ) {
        $this->type = self::TYPE;
    }
}
