<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Date-range table filter sent as filter[name]=YYYY-MM-DD..YYYY-MM-DD ($defs/DateRangeFilter). */
final readonly class DateRangeFilter implements Filter, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'date_range';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public ?string $default_from = null,
        public ?string $default_to = null,
        public ?string $min_date = null,
        public ?string $max_date = null,
        #[ValueKind('const_true')]
        public bool $presets = false,
    ) {
        $this->type = self::TYPE;
    }
}
