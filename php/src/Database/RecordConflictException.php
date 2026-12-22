<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\RecordConflictError;

/**
 * Rolls back an enclosing `DB::transaction(...)` (releasing any `SELECT ... FOR UPDATE` row lock)
 * and delivers an HTTP `Response` (`409 RecordConflictError` or an early `404`/`403`/`400`/`422`).
 */
final class RecordConflictException extends RuntimeException
{
    public function __construct(
        public readonly Response $response,
    ) {
        parent::__construct('Aborted optimistic-concurrency transaction.');
    }

    public static function conflict(RecordConflictError $conflict): self
    {
        return new self(new Response(
            Json::encode($conflict),
            409,
            ['Content-Type' => 'application/json'],
        ));
    }

    public static function abort(Response $response): self
    {
        return new self($response);
    }
}
