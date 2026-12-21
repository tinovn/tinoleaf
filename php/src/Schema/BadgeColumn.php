<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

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
    ) {
        $this->type = self::TYPE;
    }
}
