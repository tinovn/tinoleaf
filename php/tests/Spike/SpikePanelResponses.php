<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Spike;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Session\TokenMismatchException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Spike of the global middleware a panel adds: CSRF failures become 403 + X-CSRF-Error, and every response
 * under the panel path carries the security headers (http-contract.md §3, §7), errors included.
 */
final class SpikePanelResponses
{
    public const string CSP = "default-src 'self'; script-src 'self'; style-src 'self'; "
        ."style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; "
        ."frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

    public function handle(Request $request, Closure $next): Response
    {
        $path = '/'.ltrim($request->getPathInfo(), '/');
        $inside = $path === '/admin' || str_starts_with($path, '/admin/');
        /** @var Response $response */
        $response = $next($request);
        if (! $inside) {
            return $response;
        }
        if ($response->getStatusCode() === 419 && ($response->exception ?? null) instanceof TokenMismatchException) {
            $response = new JsonResponse(['message' => 'CSRF token mismatch.'], 403, ['X-CSRF-Error' => 'token-mismatch']);
        }
        $response->headers->set('Content-Security-Policy', self::CSP);
        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('Referrer-Policy', 'same-origin');
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }
}
