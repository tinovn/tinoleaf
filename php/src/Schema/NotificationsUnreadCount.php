<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** JSON response of POST {path}/_notifications/{id}/read and read-all ($defs/NotificationsUnreadCount). */
final readonly class NotificationsUnreadCount implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public int $unread_count,
    ) {}
}
