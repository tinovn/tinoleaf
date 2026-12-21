<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Confirmation dialog specification shown before running a CustomAction ($defs/ActionConfirm). */
final readonly class ActionConfirm implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public ActionConfirmKind $kind,
        public string $title,
        public ?string $description = null,
        public ?string $confirm_label = null,
        public ?string $cancel_label = null,
        public ?int $min_reason = null,
    ) {}
}
