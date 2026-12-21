<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Inline cell editing specification on a table column ($defs/EditableCellSpec). */
final readonly class EditableCellSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<Choice>  $options */
    public function __construct(
        public EditableCellKind $kind,
        #[ValueKind('const_true')]
        public bool $required = false,
        public int|float|null $min = null,
        public int|float|null $max = null,
        public int|float|null $step = null,
        public ?int $max_length = null,
        #[ListOf(Choice::class)]
        public array $options = [],
    ) {}
}
