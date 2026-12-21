<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Auth\StatefulGuard;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use JsonException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Auth\LoginRateLimiter;
use Tinoleaf\Auth\Totp;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Http\JsonObjectBody;
use Tinoleaf\Http\PanelRoutes;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\LoginChallengeResponse;
use Tinoleaf\Schema\ValidationError;
use Tinoleaf\Support\I18n;
use Tinoleaf\TinoleafManager;

/**
 * Panel authentication endpoints (`schema/v1/http-contract.md` §4):
 * - `POST {path}/_login`: missing-field 422 (uncounted) -> atomic 3-tier rate limit -> `Guard::validate`
 *   (never logging out an existing session) -> `Panel::allows` -> uniform 422 or session rotation (`200` 2FA challenge / `204`).
 * - `POST {path}/_login/2fa`: pending session check -> non-empty code -> atomic 2FA rate limit -> reload user
 *   and re-check `Panel::allows` + 2FA enabled -> single-use recovery code or single-use RFC 6238 time step -> `204`.
 * - `POST {path}/_logout`: logs out, invalidates session, rotates CSRF token -> `204`.
 */
final class AuthController
{
    public const int PENDING_TWO_FACTOR_SECONDS = 300;

    public function __construct(
        private readonly TinoleafManager $manager,
        private readonly LoginRateLimiter $rateLimiter,
    ) {}

    public static function pendingTwoFactorKey(string $panelId): string
    {
        return 'tinoleaf.'.$panelId.'.pending_2fa';
    }

    public function login(Request $request): Response
    {
        $panel = $this->resolvePanel($request);
        if ($panel === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $locale = $panel->getLocale();
        $payload = self::decodeValidationInput($request);
        if ($payload instanceof Response) {
            return $payload;
        }

        $typeErrors = [];
        if (array_key_exists('email', $payload) && $payload['email'] !== null && ! is_string($payload['email'])) {
            $typeErrors['email'] = [I18n::get('repeater_expected_string', $locale)];
        }
        if (array_key_exists('password', $payload) && $payload['password'] !== null && ! is_string($payload['password'])) {
            $typeErrors['password'] = [I18n::get('repeater_expected_string', $locale)];
        }
        if (array_key_exists('remember', $payload) && $payload['remember'] !== null && ! is_bool($payload['remember'])) {
            $typeErrors['remember'] = [I18n::get('repeater_expected_bool', $locale)];
        }
        if ($typeErrors !== []) {
            $first = reset($typeErrors)[0];

            return self::validationErrorResponse($first, $typeErrors);
        }

        $email = isset($payload['email']) && is_string($payload['email']) ? trim($payload['email']) : '';
        $password = isset($payload['password']) && is_string($payload['password']) ? $payload['password'] : '';
        $remember = isset($payload['remember']) && $payload['remember'] === true;

        $missing = [];
        if ($email === '') {
            $missing['email'] = [I18n::get('email_required', $locale)];
        }
        if ($password === '') {
            $missing['password'] = [I18n::get('password_required', $locale)];
        }
        if ($missing !== []) {
            $first = reset($missing)[0];

            return self::validationErrorResponse($first, $missing);
        }

        $ip = (string) ($request->ip() ?? '');
        $retryAfter = $this->rateLimiter->attemptLogin($panel->getId(), $email, $ip);
        if ($retryAfter !== null) {
            return self::tooManyRequestsResponse($retryAfter);
        }

        $guard = Auth::guard($panel->getAuthGuard());
        $credentials = ['email' => $email, 'password' => $password];
        $user = $guard->validate($credentials)
            ? self::resolveValidatedUser($guard, $credentials)
            : null;

        if ($user instanceof Authenticatable) {
            try {
                $allowed = $panel->allows($user);
            } catch (Throwable $e) {
                report($e);
                $allowed = false;
            }
            if (! $allowed) {
                $user = null;
            }
        }

        if (! $user instanceof Authenticatable) {
            $failed = I18n::loginFailed($locale);

            return self::validationErrorResponse($failed, ['email' => [$failed]]);
        }

        $this->rateLimiter->clearLoginAccount($panel->getId(), $email, $ip);

        if ($this->manager->hasTwoFactorForGuard($panel->resolvedAuthGuard())) {
            $twoFactor = TwoFactorManager::usingRegisteredCipher();
            $userId = (string) $user->getAuthIdentifier();
            if ($twoFactor->findEnabledRow($userId) !== null) {
                $request->session()->regenerate(true);
                $request->session()->put(self::pendingTwoFactorKey($panel->getId()), [
                    'user_id' => $userId,
                    'remember' => $remember,
                    'expires_at' => CarbonImmutable::now()->getTimestamp() + self::PENDING_TWO_FACTOR_SECONDS,
                ]);

                return new Response(
                    Json::encode(new LoginChallengeResponse(two_factor_required: true)),
                    200,
                    ['Content-Type' => 'application/json'],
                );
            }
        }

        $guard->login($user, $remember);
        $request->session()->regenerate(true);

        return new Response('', 204);
    }

    public function loginTwoFactor(Request $request): Response
    {
        $panel = $this->resolvePanel($request);
        if ($panel === null || ! $this->manager->hasTwoFactorForGuard($panel->resolvedAuthGuard())) {
            return self::errorResponse(404, 'Not Found');
        }

        $locale = $panel->getLocale();
        $payload = self::decodeValidationInput($request);
        if ($payload instanceof Response) {
            return $payload;
        }

        if (array_key_exists('code', $payload) && $payload['code'] !== null && ! is_string($payload['code'])) {
            $msg = I18n::get('repeater_expected_string', $locale);

            return self::validationErrorResponse($msg, ['code' => [$msg]]);
        }

        $pendingKey = self::pendingTwoFactorKey($panel->getId());
        $pending = $request->session()->get($pendingKey);
        $nowTs = CarbonImmutable::now()->getTimestamp();

        if (
            ! is_array($pending)
            || ! isset($pending['user_id'], $pending['remember'], $pending['expires_at'])
            || ! is_string($pending['user_id'])
            || $pending['user_id'] === ''
            || ! is_bool($pending['remember'])
            || ! is_int($pending['expires_at'])
            || $pending['expires_at'] <= $nowTs
        ) {
            $request->session()->forget($pendingKey);
            $expired = I18n::get('two_factor_expired', $locale);

            return self::validationErrorResponse($expired, ['code' => [$expired]]);
        }

        $code = isset($payload['code']) && is_string($payload['code']) ? trim($payload['code']) : '';
        if ($code === '') {
            $required = I18n::get('two_factor_code_required', $locale);

            return self::validationErrorResponse($required, ['code' => [$required]]);
        }

        $userId = $pending['user_id'];
        $ip = (string) ($request->ip() ?? '');
        $retryAfter = $this->rateLimiter->attemptTwoFactor($panel->getId(), $userId, $ip);
        if ($retryAfter !== null) {
            $request->session()->forget($pendingKey);

            return self::tooManyRequestsResponse($retryAfter);
        }

        $guard = Auth::guard($panel->getAuthGuard());
        $user = self::retrieveUserById($guard, $panel->resolvedAuthGuard(), $userId);
        if ($user instanceof Authenticatable) {
            try {
                $allowed = $panel->allows($user);
            } catch (Throwable $e) {
                report($e);
                $allowed = false;
            }
            if (! $allowed) {
                $user = null;
            }
        }

        $twoFactor = TwoFactorManager::usingRegisteredCipher();
        $row = $twoFactor->findEnabledRow($userId);

        if (! $user instanceof Authenticatable || $row === null) {
            $request->session()->forget($pendingKey);
            $expired = I18n::get('two_factor_expired', $locale);

            return self::validationErrorResponse($expired, ['code' => [$expired]]);
        }

        $accepted = Totp::isRecoveryCode($code)
            ? $twoFactor->useRecoveryCode($row, $code)
            : ($twoFactor->verifyAndConsumeTotp($row, $code) !== null);

        if (! $accepted) {
            $wrong = I18n::get('two_factor_code_wrong', $locale);

            return self::validationErrorResponse($wrong, ['code' => [$wrong]]);
        }

        $request->session()->forget($pendingKey);
        $this->rateLimiter->clearTwoFactorAccount($panel->getId(), $userId);

        $guard->login($user, $pending['remember']);
        $request->session()->regenerate(true);

        return new Response('', 204);
    }

    public function logout(Request $request): Response
    {
        $panel = $this->resolvePanel($request);
        if ($panel === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $guard = Auth::guard($panel->getAuthGuard());
        if ($guard->check()) {
            $guard->logout();
        }

        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return new Response('', 204);
    }

    /**
     * Strictly decodes a JSON object HTTP body into an associative array, returning `null` for malformed JSON,
     * JSON arrays (`[]`, `[1]`), and JSON scalars.
     *
     * @return array<string, mixed>|null
     */
    public static function decodeJsonPayload(Request $request): ?array
    {
        $raw = trim($request->getContent());
        if ($raw === '') {
            $post = $request->request->all();

            return array_is_list($post) && $post !== [] ? null : $post;
        }

        $object = JsonObjectBody::decode($request);
        if ($object === null) {
            return null;
        }

        $out = [];
        foreach ($object as $k => $v) {
            $out[$k] = self::deepToAssoc($v);
        }

        return $out;
    }

    /**
     * Decodes a JSON body matching Go `r.ValidateInto`:
     * - Malformed JSON syntax returns HTTP `400` `Schema\Error` (`The request body is not valid JSON.`).
     * - Non-object valid JSON (`[]`, `[1]`, scalars) yields no fields (`[]`), so required-field and state
     *   checks reject the request with the exact `422` `ValidationError` body returned by Go.
     *
     * @return array<string, mixed>|Response
     */
    public static function decodeValidationInput(Request $request): array|Response
    {
        $raw = trim($request->getContent());
        if ($raw !== '') {
            try {
                json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException) {
                return self::errorResponse(400, 'The request body is not valid JSON.');
            }
        }

        return self::decodeJsonPayload($request) ?? [];
    }

    private static function deepToAssoc(mixed $value): mixed
    {
        if ($value instanceof stdClass) {
            $out = [];
            foreach (get_object_vars($value) as $k => $v) {
                $out[(string) $k] = self::deepToAssoc($v);
            }

            return $out;
        }

        if (is_array($value)) {
            $out = [];
            foreach ($value as $k => $v) {
                $out[$k] = self::deepToAssoc($v);
            }

            return $out;
        }

        return $value;
    }

    private function resolvePanel(Request $request): ?Panel
    {
        $panelId = $request->route(PanelRoutes::ROUTE_PANEL_KEY);
        if (is_string($panelId) && $panelId !== '') {
            return $this->manager->panel($panelId);
        }

        return $this->manager->findPanelForPath($request->getPathInfo());
    }

    /** @param  array<string, string>  $credentials */
    private static function resolveValidatedUser(StatefulGuard $guard, array $credentials): ?Authenticatable
    {
        if (method_exists($guard, 'getLastAttempted')) {
            $candidate = $guard->getLastAttempted();
            if ($candidate instanceof Authenticatable) {
                return $candidate;
            }
        }

        if (method_exists($guard, 'getProvider')) {
            return $guard->getProvider()->retrieveByCredentials($credentials);
        }

        return null;
    }

    private static function retrieveUserById(StatefulGuard $guard, string $resolvedGuard, string $userId): ?Authenticatable
    {
        if (method_exists($guard, 'getProvider')) {
            return $guard->getProvider()->retrieveById($userId);
        }

        $providerName = config("auth.guards.{$resolvedGuard}.provider");
        if (is_string($providerName) && $providerName !== '') {
            $provider = Auth::createUserProvider($providerName);
            if ($provider !== null) {
                return $provider->retrieveById($userId);
            }
        }

        return null;
    }

    /** @param  array<string, list<string>>  $errors */
    private static function validationErrorResponse(string $message, array $errors): Response
    {
        return new Response(
            Json::encode(new ValidationError(message: $message, errors: $errors)),
            422,
            ['Content-Type' => 'application/json'],
        );
    }

    private static function tooManyRequestsResponse(int $retryAfter): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: 'Too Many Requests')),
            429,
            [
                'Content-Type' => 'application/json',
                'Retry-After' => (string) max(1, $retryAfter),
            ],
        );
    }

    private static function errorResponse(int $status, string $message): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: $message)),
            $status,
            ['Content-Type' => 'application/json'],
        );
    }
}
