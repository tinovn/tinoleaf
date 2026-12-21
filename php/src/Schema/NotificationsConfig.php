<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Notification center configuration on a Page ($defs/NotificationsConfig). */
final readonly class NotificationsConfig implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public int $unread_count,
        public ?int $poll_seconds = null,
    ) {}
}
