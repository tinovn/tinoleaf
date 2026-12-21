<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Frame of the panel: staff draws the staff area badge and environment chip ($defs/PanelArea). */
enum PanelArea: string
{
    case Customer = 'customer';
    case Staff = 'staff';
}
