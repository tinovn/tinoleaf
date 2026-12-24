<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Where the view page draws a relation as a short list (`RelationManager.compact`, schema/v1 1.23). */
enum RelationCompact: string
{
    case Main = 'main';
    case Aside = 'aside';
}
