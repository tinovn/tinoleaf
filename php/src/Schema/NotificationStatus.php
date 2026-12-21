<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Visual severity of an action toast Notification or PanelNotificationItem. */
enum NotificationStatus: string
{
    case Success = 'success';
    case Warning = 'warning';
    case Danger = 'danger';
    case Info = 'info';
}
