<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\OneOf;

/** Compact dashboard table widget loaded from GET {path}/_widgets/{id} ($defs/TableWidget). */
final readonly class TableWidget implements JsonSerializable, Widget
{
    use SerializesToSchemaJson;

    public const string TYPE = 'table';

    public string $type;

    /** @param  list<Column>  $columns */
    public function __construct(
        public string $id,
        public string $resource,
        #[OneOf(Column::class)]
        public array $columns,
        public ?string $title = null,
        public ?WidgetSpan $span = null,
    ) {
        $this->type = self::TYPE;
    }
}
