<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Middleware;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Auth\TotpVerifier;
use Tinoleaf\Panel;
use Tinoleaf\RequestContext;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Support\I18n;
use Tinoleaf\TinoleafManager;

/**
 * Authenticates and authorizes every panel API request:
 * - Guest -> `401` `Schema\Error`.
 * - Authenticated user failing `Panel::access` or `Panel::loginGuard` -> `403` `Schema\Error` on every request.
 * - Cleans transient request attributes in `finally` for Testbench multi-request runs and Laravel Octane.
 */
final class PanelAccess
{
    public const string ATTR_PANEL = 'tinoleaf.panel';

    public const string ATTR_USER = 'tinoleaf.user';

    public const string ATTR_CONTEXT = 'tinoleaf.context';

    public const string ATTR_TOTP_USED_STEPS = 'tinoleaf.totp_used_steps';

    public function __construct(
        private readonly TinoleafManager $manager,
    ) {}

    public function handle(Request $request, Closure $next, string $panelId): Response
    {
        $panel = $this->manager->panel($panelId);
        if ($panel === null) {
            return new Response(
                Json::encode(new SchemaError(message: 'Not Found')),
                404,
                ['Content-Type' => 'application/json'],
            );
        }

        $user = Auth::guard($panel->getAuthGuard())->user();
        if (! $user instanceof Authenticatable) {
            return new Response(
                Json::encode(new SchemaError(message: 'Unauthenticated.')),
                401,
                ['Content-Type' => 'application/json'],
            );
        }

        if (! $panel->allows($user)) {
            return new Response(
                Json::encode(new SchemaError(message: I18n::noPanelAccess($panel->getLocale()))),
                403,
                ['Content-Type' => 'application/json'],
            );
        }

        $request->attributes->set(self::ATTR_PANEL, $panel);
        $request->attributes->set(self::ATTR_USER, $user);
        $this->enterAuthenticatedScope($request, $panel, $user);

        try {
            /** @var Response $response */
            $response = $next($request);

            return $response;
        } finally {
            $this->leaveAuthenticatedScope($request, $panel, $user);
            $request->attributes->remove(self::ATTR_PANEL);
            $request->attributes->remove(self::ATTR_USER);
            $request->attributes->remove(self::ATTR_CONTEXT);
            $request->attributes->remove(self::ATTR_TOTP_USED_STEPS);
        }
    }

    /**
     * Attaches `RequestContext` before executing the authenticated panel controller.
     */
    private function enterAuthenticatedScope(Request $request, Panel $panel, Authenticatable $user): void
    {
        $rawId = $user->getAuthIdentifier();
        $userId = is_int($rawId) || is_string($rawId) ? (string) $rawId : '';
        $roles = $panel->resolveUserRoles($user) ?? '';

        $context = RequestContext::fromHttpRequest($request, $panel->getId(), $userId, $roles);
        RequestContext::attach($request, $context);
        $request->attributes->set(self::ATTR_CONTEXT, $context);
    }

    /**
     * Re-marks consumed `verifyTotp` time steps via `keepStepUsed` after any handler transaction has ended,
     * and detaches `RequestContext` from `$request->attributes`.
     */
    private function leaveAuthenticatedScope(Request $request, Panel $panel, Authenticatable $user): void
    {
        (new TotpVerifier)->flushUsedSteps($request);
        RequestContext::detach($request);
    }
}
