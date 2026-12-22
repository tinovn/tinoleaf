<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Dashboard chart widget loaded from GET {path}/_widgets/{id}?range=<key> ($defs/ChartWidget). */
final readonly class ChartWidget implements JsonSerializable, Widget
{
    use SerializesToSchemaJson;

    public const string TYPE = 'chart';

    public string $type;

    /** @param  list<ChartRangeOption>  $ranges */
    public function __construct(
        public string $id,
        public string $title,
        public ChartVariant $variant,
        public ?string $subtitle = null,
        public ?WidgetSpan $span = null,
        public ?ChartValueFormat $format = null,
        public ?string $currency = null,
        public bool $y_axis = false,
        public bool $highlight_last = false,
        public ?int $every = null,
        #[ListOf(ChartRangeOption::class)]
        public array $ranges = [],
        public ?string $default_range = null,
        #[ValueKind('const_true')]
        public bool $table_view = false,
        #[ValueKind('const_true')]
        public bool $csv_download = false,
    ) {
        $this->type = self::TYPE;
    }
}
