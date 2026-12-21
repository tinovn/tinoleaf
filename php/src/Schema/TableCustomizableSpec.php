<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Table customization capabilities emitted on Table.customizable ($defs/TableCustomizableSpec). */
final readonly class TableCustomizableSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<string>  $locked_columns
     * @param  list<string>  $default_hidden_columns
     */
    public function __construct(
        #[ValueKind('const_true')]
        public bool $persisted = false,
        #[ListOf('string')]
        public array $locked_columns = [],
        #[ListOf('string')]
        public array $default_hidden_columns = [],
        public ?TableDensity $default_density = null,
    ) {}
}
