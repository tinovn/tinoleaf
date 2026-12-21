<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use RuntimeException;

/** A write left the record outside `Resource::query($user)`: the transaction rolls back and the request gets 403. */
final class OutOfScopeException extends RuntimeException {}
