<?php

declare(strict_types=1);

namespace Tinoleaf\Auth;

/**
 * Outcome of `Tinoleaf::verifyTotp(...)` step-up verification inside a panel request.
 */
enum TotpResult: string
{
    case Verified = 'verified';
    case Invalid = 'invalid';
    case Locked = 'locked';
    case NotEnrolled = 'not_enrolled';
}
