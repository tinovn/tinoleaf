<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Kind of panel page returned by GET {path}/_schema?page=. */
enum PageKind: string
{
    case Dashboard = 'dashboard';
    case List = 'list';
    case Create = 'create';
    case Edit = 'edit';
    case View = 'view';
    case Profile = 'profile';
    case Cluster = 'cluster';
    case Custom = 'custom';
}
