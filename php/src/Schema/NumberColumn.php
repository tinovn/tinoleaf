<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Formatted numeric table column with optional decimals and suffix ($defs/NumberColumn). */
final readonly class NumberColumn implements Column, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'number';

    public string $type;

    /** @param  list<SummaryKind>  $summaries */
    public function __construct(
        public string $name,
        public string $label,
        public bool $sortable = false,
        public bool $searchable = false,
        public ?Breakpoint $hide_below = null,
        public ?int $decimals = null,
        public ?string $suffix = null,
        public ?EditableCellSpec $editable = null,
        #[ListOf(SummaryKind::class)]
        public array $summaries = [],
    ) {
        $this->type = self::TYPE;
    }
}
