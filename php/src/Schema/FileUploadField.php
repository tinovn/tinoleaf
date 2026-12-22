<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** File or image upload field backed by private staging endpoints ($defs/FileUploadField). */
final readonly class FileUploadField implements Field, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'file_upload';

    public string $type;

    /**
     * @param  list<string>  $accept
     * @param  'full'|1|2|3|4|null  $span
     * @param  string|int|float|bool|list<string>|null  $default
     */
    public function __construct(
        public string $name,
        public string $label,
        public int $max_kb,
        #[ListOf('string')]
        public array $accept,
        public bool $required = false,
        public bool $disabled = false,
        public ?FieldCondition $disabled_when = null,
        public ?FieldCondition $visible_when = null,
        public ?string $hint = null,
        public ?string $placeholder = null,
        #[ValueKind('field_span')]
        public int|string|null $span = null,
        #[ValueKind('default_value')]
        public mixed $default = null,
        public bool $image = false,
        public bool $multiple = false,
        public ?int $max_files = null,
        #[ValueKind('const_true')]
        public bool $no_constraints_hint = false,
    ) {
        $this->type = self::TYPE;
    }
}
