<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Minor-unit integer money table column formatted with its ISO 4217 currency ($defs/MoneyColumn). */
final readonly class MoneyColumn implements Column, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'money';

    public string $type;

    /** @param  list<SummaryKind>  $summaries */
    public function __construct(
        public string $name,
        public string $label,
        public string $currency,
        public bool $sortable = false,
        public bool $searchable = false,
        public ?Breakpoint $hide_below = null,
        public ?int $decimals = null,
        public ?EditableCellSpec $editable = null,
        #[ListOf(SummaryKind::class)]
        public array $summaries = [],
        #[ValueKind('const_true')]
        public bool $in_words = false,
        /** Rows may carry a colored second line for this column (schema/v1 1.23). */
        #[ValueKind('const_true')]
        public bool $note = false,
    ) {
        $this->type = self::TYPE;
    }
}
