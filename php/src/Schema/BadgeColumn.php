<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Table column rendering enum values as colored badges ($defs/BadgeColumn). */
final readonly class BadgeColumn implements Column, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'badge';

    public string $type;

    /** @param  list<BadgeOption>  $options */
    public function __construct(
        public string $name,
        public string $label,
        #[ListOf(BadgeOption::class)]
        public array $options,
        public bool $sortable = false,
        public bool $searchable = false,
        public ?Breakpoint $hide_below = null,
        public ?EditableCellSpec $editable = null,
        #[ValueKind('const_true')]
        public bool $plain = false,
        /** Rows may carry a colored second line for this column (schema/v1 1.23). */
        #[ValueKind('const_true')]
        public bool $note = false,
    ) {
        $this->type = self::TYPE;
    }
}
