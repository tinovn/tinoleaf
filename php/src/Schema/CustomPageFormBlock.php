<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Standalone typed form block embedded inside a custom page ($defs/CustomPageFormBlock). */
final readonly class CustomPageFormBlock implements CustomPageBlock, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'form';

    public string $type;

    public function __construct(
        public string $id,
        public string $title,
        public Form $form,
        public bool $can_save,
        public ?string $description = null,
        public ?string $submit_label = null,
    ) {
        $this->type = self::TYPE;
    }
}
