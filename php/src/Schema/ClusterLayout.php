<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** How a cluster's secondary navigation is drawn, when not as a side column (schema/v1 1.21). */
enum ClusterLayout: string
{
    case Tabs = 'tabs';
}
