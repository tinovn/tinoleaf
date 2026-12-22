<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Session\TokenMismatchException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\ResponseHeaderBag;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\TinoleafManager;

/**
 * Single global middleware prepended to the HTTP kernel for all registered Tinoleaf panels:
 * - Scopes strictly to `isUnder($request->getPathInfo(), $panel->getPath())` and each registered panel's
 *   exact `context_picker.endpoint` path.
 * - Forces `Accept: application/json` on `{path}/_*`, non-GET/HEAD panel requests, and `context_picker` requests.
 * - Converts `419` / `TokenMismatchException` into `403` + `X-CSRF-Error: token-mismatch` + `Schema\Error`.
 * - Sanitizes framework error bodies (`4xx`/`5xx`, excluding `422`) to `Schema\Error` without leaking traces/SQL.
 * - Attaches security headers to every covered response, preserving file-endpoint `CSP: sandbox...`.
 */
final class PanelMiddleware
{
    public const string CSP = "default-src 'self'; script-src 'self'; style-src 'self'; "
        ."style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; "
        ."frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

    public function __construct(
        private readonly TinoleafManager $manager,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $requestPath = $request->getPathInfo();
        $panel = $this->manager->findPanelForPath($requestPath);
        $isContextPicker = false;

        if ($panel === null) {
            $panel = $this->findPanelForContextPicker($requestPath);
            $isContextPicker = $panel !== null;
        }

        if ($panel === null) {
            /** @var Response $outsideResponse */
            $outsideResponse = $next($request);

            return $outsideResponse;
        }

        if ($isContextPicker) {
            $isApiRequest = true;
        } else {
            $normalized = '/'.ltrim($requestPath, '/');
            $rest = ltrim(substr($normalized, strlen($panel->getPath())), '/');
            $isApiRequest = str_starts_with($rest, '_') || ! in_array($request->getMethod(), ['GET', 'HEAD'], true);
        }

        if ($isApiRequest) {
            $request->headers->set('Accept', 'application/json');
        }

        try {
            /** @var Response $response */
            $response = $next($request);
        } catch (TokenMismatchException) {
            $response = new Response('', 419);
            self::applyCsrfMismatch($response);
            self::applySecurityHeaders($response);

            return $response;
        }

        if ($response->getStatusCode() === 419 || ($response->exception ?? null) instanceof TokenMismatchException) {
            self::applyCsrfMismatch($response);
        } else {
            self::normalizeErrorBody($response, $isApiRequest);
        }

        self::applySecurityHeaders($response);

        return $response;
    }

    public static function isUnder(string $requestPath, string $panelPath): bool
    {
        if ($panelPath === '') {
            return false;
        }

        $normalized = '/'.ltrim($requestPath, '/');

        return $normalized === $panelPath || str_starts_with($normalized, $panelPath.'/');
    }

    private function findPanelForContextPicker(string $requestPath): ?Panel
    {
        $normalized = '/'.ltrim($requestPath, '/');

        foreach ($this->manager->panels() as $panel) {
            $endpoint = $panel->getContextPicker()?->getEndpoint();
            if ($endpoint === null || $endpoint === '') {
                continue;
            }

            $endpointPath = substr($endpoint, 0, strcspn($endpoint, '?#'));
            if ($endpointPath !== '' && $normalized === $endpointPath) {
                return $panel;
            }
        }

        return null;
    }

    private static function applyCsrfMismatch(Response $response): void
    {
        $response->setStatusCode(403);
        $response->setContent(Json::encode(new SchemaError(message: 'CSRF token mismatch.')));
        $response->headers->set('Content-Type', 'application/json');
        $response->headers->set('X-CSRF-Error', 'token-mismatch');
    }

    private static function normalizeErrorBody(Response $response, bool $isApiRequest): void
    {
        $status = $response->getStatusCode();
        if ($status < 400 || $status === 422) {
            return;
        }
        if ($status === 409 && self::isRecordConflictBody((string) $response->getContent())) {
            $response->headers->set('Content-Type', 'application/json');

            return;
        }

        if ($status >= 500) {
            $hasUnhandledException = ($response->exception ?? null) !== null;
            $message = $hasUnhandledException
                ? 'Server Error'
                : (self::extractJsonMessage((string) $response->getContent()) ?? 'Server Error');

            $response->setContent(Json::encode(new SchemaError(message: $message)));
            $response->headers->set('Content-Type', 'application/json');

            return;
        }

        $contentType = (string) $response->headers->get('Content-Type', '');
        if (! $isApiRequest && ! str_contains($contentType, 'json')) {
            return;
        }

        $message = self::extractJsonMessage((string) $response->getContent())
            ?? (Response::$statusTexts[$status] ?? 'Error');

        $response->setContent(Json::encode(new SchemaError(message: $message)));
        $response->headers->set('Content-Type', 'application/json');
    }

    private static function extractJsonMessage(string $raw): ?string
    {
        if ($raw === '') {
            return null;
        }

        $decoded = json_decode($raw, true);
        if (! is_array($decoded) || ! isset($decoded['message']) || ! is_string($decoded['message'])) {
            return null;
        }

        return $decoded['message'] !== '' ? $decoded['message'] : null;
    }

    private static function isRecordConflictBody(string $raw): bool
    {
        if ($raw === '' || ! json_validate($raw)) {
            return false;
        }

        $decoded = json_decode($raw, true);

        return is_array($decoded)
            && isset($decoded['message'], $decoded['current_version'])
            && is_string($decoded['message'])
            && is_string($decoded['current_version']);
    }

    private static function applySecurityHeaders(Response $response): void
    {
        $existingCsp = (string) $response->headers->get('Content-Security-Policy', '');
        if (! str_contains($existingCsp, 'sandbox')) {
            $response->headers->set('Content-Security-Policy', self::CSP);
        }

        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('Referrer-Policy', 'same-origin');
        self::setExactNoStoreCacheControl($response);
    }

    private static function setExactNoStoreCacheControl(Response $response): void
    {
        $response->headers->set('Cache-Control', 'no-store');

        $rewriter = new class extends ResponseHeaderBag
        {
            public static function forceExactNoStore(ResponseHeaderBag $bag): void
            {
                $bag->headers['cache-control'] = ['no-store'];
                $bag->cacheControl = ['no-store' => true];
                $bag->computedCacheControl = ['no-store' => true];
                $bag->headerNames['cache-control'] = 'Cache-Control';
            }
        };

        $rewriter::forceExactNoStore($response->headers);
    }
}
