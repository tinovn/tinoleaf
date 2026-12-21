<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Response of GET {context_picker.endpoint}: current selection and selectable options ($defs/ContextChoices). */
final readonly class ContextChoices implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<ContextOption>  $options */
    public function __construct(
        public ?string $value,
        #[ListOf(ContextOption::class)]
        public array $options,
        public ?string $all_label = null,
    ) {}
}
