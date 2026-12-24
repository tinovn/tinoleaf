<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\OneOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Server-declared custom action on a row, page header, or bulk selection ($defs/CustomAction). */
final readonly class CustomAction implements BulkAction, JsonSerializable, RowAction
{
    use SerializesToSchemaJson;

    public const string TYPE = 'custom';

    /** @var array<string, class-string<self>> */
    public const array TYPES = [
        self::TYPE => self::class,
    ];

    public string $type;

    /** @param  list<Field>  $fields */
    public function __construct(
        public string $name,
        public string $label,
        public ?Icon $icon = null,
        public ?Color $color = null,
        public ?ActionConfirm $confirm = null,
        #[OneOf(Field::class)]
        public array $fields = [],
        #[ValueKind('const_true')]
        public bool $link = false,
        public ?string $url = null,
        #[ValueKind('const_true')]
        public bool $new_tab = false,
        /** A link action of a record that opens another site (schema/v1 1.23). */
        #[ValueKind('const_true')]
        public bool $external = false,
    ) {
        $this->type = self::TYPE;
    }
}
