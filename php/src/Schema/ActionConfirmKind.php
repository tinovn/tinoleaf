<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Confirmation dialog style shown before executing a CustomAction. */
enum ActionConfirmKind: string
{
    case Confirm = 'confirm';
    case TypeName = 'type_name';
    case Reason = 'reason';
}
