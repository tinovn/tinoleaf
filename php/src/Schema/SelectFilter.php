<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Single-choice table filter sent as filter[name]=<value> ($defs/SelectFilter). */
final readonly class SelectFilter implements Filter, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'select';

    public string $type;

    /** @param  list<Choice>  $options */
    public function __construct(
        public string $name,
        public string $label,
        #[ListOf(Choice::class)]
        public array $options = [],
        public bool $searchable = false,
        public ?FilterDisplay $display = null,
        public ?string $default = null,
    ) {
        $this->type = self::TYPE;
    }
}
