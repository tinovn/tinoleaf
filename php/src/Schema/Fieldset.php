<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\OneOf;

/** Titled group of form fields inside a Section ($defs/Fieldset). */
final readonly class Fieldset implements JsonSerializable, SectionItem
{
    use SerializesToSchemaJson;

    public const string TYPE = 'fieldset';

    public string $type;

    /** @param  list<Field>  $fields */
    public function __construct(
        public string $title,
        #[OneOf(Field::class)]
        public array $fields,
        public ?int $columns = null,
    ) {
        $this->type = self::TYPE;
    }
}
