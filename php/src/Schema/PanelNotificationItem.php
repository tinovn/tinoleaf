<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One persistent notification item in a user's panel inbox ($defs/PanelNotificationItem). */
final readonly class PanelNotificationItem implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $id,
        public NotificationStatus $status,
        public string $title,
        public bool $read,
        public string $created_at,
        public ?string $body = null,
        public ?string $href = null,
    ) {}
}
