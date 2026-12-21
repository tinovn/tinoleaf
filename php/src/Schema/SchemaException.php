<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use InvalidArgumentException;

/** Thrown when encoding or decoding a Tinoleaf schema v1 payload violates the schema contract. */
final class SchemaException extends InvalidArgumentException {}
