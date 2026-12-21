<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Toast notification returned after executing an action ($defs/Notification). */
final readonly class Notification implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public NotificationStatus $status,
        public string $title,
        public ?string $body = null,
    ) {}
}
