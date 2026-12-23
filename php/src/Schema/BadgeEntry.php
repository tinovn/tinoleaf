<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Read-only enum badge infolist entry ($defs/BadgeEntry). */
final readonly class BadgeEntry implements Entry, JsonSerializable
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
        public ?EntrySpan $span = null,
        #[ValueKind('const_true')]
        public bool $plain = false,
    ) {
        $this->type = self::TYPE;
    }
}
