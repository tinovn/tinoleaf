<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Auth\LoginRateLimiter;
use Tinoleaf\Auth\QrSvg;
use Tinoleaf\Auth\Totp;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Auth\UserAgentFormatter;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Profile;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\RecoveryCodesResponse;
use Tinoleaf\Schema\SessionItem;
use Tinoleaf\Schema\SessionsResponse;
use Tinoleaf\Schema\TwoFactorSetupResponse;
use Tinoleaf\Schema\ValidationError;
use Tinoleaf\Support\I18n;

/**
 * Authenticated profile & security endpoints (`schema/v1/http-contract.md` §4):
 * - `POST {path}/_profile/password`
 * - `POST {path}/_profile/2fa/setup`
 * - `POST {path}/_profile/2fa/confirm`
 * - `POST {path}/_profile/2fa/recovery-codes`
 * - `DELETE {path}/_profile/2fa`
 * - `GET {path}/_profile/sessions`
 * - `POST {path}/_profile/sessions/revoke-others`
 */
final class ProfileController
{
    public function __construct(
        private readonly LoginRateLimiter $rateLimiter,
    ) {}

    public function changePassword(Request $request): Response
    {
        [$panel, $profile, $user] = self::resolveContext($request);
        if ($panel === null || $profile === null || $user === null) {
            return self::notFoundOrUnauthorized($panel, $user);
        }

        $locale = $panel->getLocale();
        $payload = AuthController::decodeJsonPayload($request);
        if ($payload === null) {
            return self::fieldErrorResponse('password', I18n::get('options_key_invalid', $locale));
        }

        foreach (['current_password', 'password', 'password_confirmation'] as $field) {
            if (array_key_exists($field, $payload) && $payload[$field] !== null && ! is_string($payload[$field])) {
                return self::fieldErrorResponse($field, I18n::get('repeater_expected_string', $locale));
            }
        }

        $password = isset($payload['password']) && is_string($payload['password']) ? $payload['password'] : '';
        if ($password === '') {
            return self::fieldErrorResponse('password', I18n::get('new_password_required', $locale));
        }

        $minLength = $profile->getPasswordMinLength();
        if (mb_strlen($password, 'UTF-8') < $minLength) {
            return self::fieldErrorResponse('password', I18n::newPasswordTooShort($locale, $minLength));
        }

        if (strlen($password) > Profile::MAX_PASSWORD_BYTES) {
            return self::fieldErrorResponse('password', I18n::get('new_password_too_long', $locale));
        }

        $confirmation = isset($payload['password_confirmation']) && is_string($payload['password_confirmation'])
            ? $payload['password_confirmation']
            : null;
        if ($confirmation === null || ! hash_equals($password, $confirmation)) {
            return self::fieldErrorResponse('password_confirmation', I18n::get('password_confirmation_mismatch', $locale));
        }

        $currentPassword = isset($payload['current_password']) && is_string($payload['current_password'])
            ? $payload['current_password']
            : null;
        $userId = (string) $user->getAuthIdentifier();
        $refused = $this->checkCurrentPassword($panel, $user, $userId, $currentPassword);
        if ($refused !== null) {
            return $refused;
        }

        self::rotatePasswordAndRevokeOtherSessions($request, $panel, $user, $password);

        return new Response('', 204);
    }

    public function twoFactorSetup(Request $request): Response
    {
        [$panel, $profile, $user] = self::resolveContext($request);
        if ($panel === null || $profile === null || $user === null || ! $profile->hasTwoFactor()) {
            return self::notFoundOrUnauthorized($panel, $user);
        }

        $locale = $panel->getLocale();
        $payload = AuthController::decodeJsonPayload($request);
        if ($payload === null) {
            return self::fieldErrorResponse('current_password', I18n::get('options_key_invalid', $locale));
        }
        if (
            array_key_exists('current_password', $payload)
            && $payload['current_password'] !== null
            && ! is_string($payload['current_password'])
        ) {
            return self::fieldErrorResponse('current_password', I18n::get('repeater_expected_string', $locale));
        }

        $userId = (string) $user->getAuthIdentifier();
        $twoFactor = TwoFactorManager::usingRegisteredCipher();
        if ($twoFactor->findEnabledRow($userId) !== null) {
            return self::fieldErrorResponse('code', I18n::get('two_factor_already_on', $locale));
        }

        $currentPassword = isset($payload['current_password']) && is_string($payload['current_password'])
            ? $payload['current_password']
            : null;
        $refused = $this->checkCurrentPassword($panel, $user, $userId, $currentPassword);
        if ($refused !== null) {
            return $refused;
        }

        $secret = $twoFactor->startSetup($userId);
        $issuer = (string) $profile->getTwoFactorIssuer();
        $email = MeController::readAttribute($user, 'email');
        $qrDataUrl = QrSvg::dataUrl(Totp::otpauthUri($issuer, $email, $secret));

        return self::jsonResponse(new TwoFactorSetupResponse(
            qr_svg_data_url: $qrDataUrl,
            secret: Totp::groupSecret($secret),
        ));
    }

    public function twoFactorConfirm(Request $request): Response
    {
        [$panel, $profile, $user] = self::resolveContext($request);
        if ($panel === null || $profile === null || $user === null || ! $profile->hasTwoFactor()) {
            return self::notFoundOrUnauthorized($panel, $user);
        }

        $locale = $panel->getLocale();
        $payload = AuthController::decodeJsonPayload($request);
        if ($payload === null) {
            return self::fieldErrorResponse('code', I18n::get('options_key_invalid', $locale));
        }
        if (array_key_exists('code', $payload) && $payload['code'] !== null && ! is_string($payload['code'])) {
            return self::fieldErrorResponse('code', I18n::get('repeater_expected_string', $locale));
        }

        $code = isset($payload['code']) && is_string($payload['code']) ? trim($payload['code']) : '';
        if ($code === '') {
            return self::fieldErrorResponse('code', I18n::get('two_factor_code_required', $locale));
        }

        $userId = (string) $user->getAuthIdentifier();
        $twoFactor = TwoFactorManager::usingRegisteredCipher();
        $row = $twoFactor->findRow($userId);
        if ($row === null || $row->confirmed_at !== null) {
            return self::fieldErrorResponse('code', I18n::get('two_factor_setup_missing', $locale));
        }

        $retryAfter = $this->rateLimiter->attemptTwoFactorConfirm($panel->getId(), $userId);
        if ($retryAfter !== null) {
            return self::tooManyRequestsResponse($retryAfter);
        }

        if ($twoFactor->verifyAndConsumeTotp($row, $code) === null) {
            return self::fieldErrorResponse('code', I18n::get('two_factor_code_wrong', $locale));
        }

        $this->rateLimiter->clearTwoFactorConfirm($panel->getId(), $userId);
        $codes = $twoFactor->generateRecoveryCodes($row);

        return self::jsonResponse(new RecoveryCodesResponse(recovery_codes: $codes));
    }

    public function recoveryCodes(Request $request): Response
    {
        [$panel, $profile, $user] = self::resolveContext($request);
        if ($panel === null || $profile === null || $user === null || ! $profile->hasTwoFactor()) {
            return self::notFoundOrUnauthorized($panel, $user);
        }

        $locale = $panel->getLocale();
        $payload = AuthController::decodeJsonPayload($request);
        if ($payload === null) {
            return self::fieldErrorResponse('current_password', I18n::get('options_key_invalid', $locale));
        }
        if (
            array_key_exists('current_password', $payload)
            && $payload['current_password'] !== null
            && ! is_string($payload['current_password'])
        ) {
            return self::fieldErrorResponse('current_password', I18n::get('repeater_expected_string', $locale));
        }

        $userId = (string) $user->getAuthIdentifier();
        $twoFactor = TwoFactorManager::usingRegisteredCipher();
        $row = $twoFactor->findEnabledRow($userId);
        if ($row === null) {
            return self::fieldErrorResponse('code', I18n::get('two_factor_off', $locale));
        }

        $currentPassword = isset($payload['current_password']) && is_string($payload['current_password'])
            ? $payload['current_password']
            : null;
        $refused = $this->checkCurrentPassword($panel, $user, $userId, $currentPassword);
        if ($refused !== null) {
            return $refused;
        }

        $codes = $twoFactor->generateRecoveryCodes($row);

        return self::jsonResponse(new RecoveryCodesResponse(recovery_codes: $codes));
    }

    public function twoFactorDisable(Request $request): Response
    {
        [$panel, $profile, $user] = self::resolveContext($request);
        if ($panel === null || $profile === null || $user === null || ! $profile->hasTwoFactor()) {
            return self::notFoundOrUnauthorized($panel, $user);
        }

        $locale = $panel->getLocale();
        $payload = AuthController::decodeJsonPayload($request);
        if ($payload === null) {
            return self::fieldErrorResponse('current_password', I18n::get('options_key_invalid', $locale));
        }
        if (
            array_key_exists('current_password', $payload)
            && $payload['current_password'] !== null
            && ! is_string($payload['current_password'])
        ) {
            return self::fieldErrorResponse('current_password', I18n::get('repeater_expected_string', $locale));
        }

        $userId = (string) $user->getAuthIdentifier();
        $currentPassword = isset($payload['current_password']) && is_string($payload['current_password'])
            ? $payload['current_password']
            : null;
        $refused = $this->checkCurrentPassword($panel, $user, $userId, $currentPassword);
        if ($refused !== null) {
            return $refused;
        }

        TwoFactorManager::usingRegisteredCipher()->remove($userId);

        return new Response('', 204);
    }

    public function sessions(Request $request): Response
    {
        [$panel, $profile, $user] = self::resolveContext($request);
        if (
            $panel === null
            || $profile === null
            || $user === null
            || ! $profile->hasSessions()
            || config('session.driver') !== 'database'
        ) {
            return self::notFoundOrUnauthorized($panel, $user);
        }

        $connection = config('session.connection');
        $table = (string) config('session.table', 'sessions');
        $lifetimeMinutes = max(1, (int) config('session.lifetime', 120));
        $cutoff = CarbonImmutable::now()->getTimestamp() - ($lifetimeMinutes * 60);

        $db = is_string($connection) && $connection !== '' ? DB::connection($connection) : DB::connection();
        $rows = $db->table($table)
            ->select(['id', 'ip_address', 'user_agent', 'last_activity'])
            ->where('user_id', '=', $user->getAuthIdentifier())
            ->where('last_activity', '>=', $cutoff)
            ->orderByDesc('last_activity')
            ->limit(100)
            ->get();

        $appKey = (string) config('app.key', '');
        $currentSessionId = $request->session()->getId();
        $locale = $panel->getLocale();
        $items = [];

        foreach ($rows as $row) {
            $rawId = (string) $row->id;
            $ua = is_string($row->user_agent ?? null) ? $row->user_agent : null;
            $ip = is_string($row->ip_address ?? null) && $row->ip_address !== '' ? $row->ip_address : null;
            $lastActive = self::formatLastActivity($row->last_activity ?? 0);

            $items[] = new SessionItem(
                id: UserAgentFormatter::sessionDigest($appKey, $rawId),
                device: UserAgentFormatter::format($ua, $locale),
                last_active_at: $lastActive,
                current: $rawId === $currentSessionId,
                ip: $ip,
            );
        }

        return self::jsonResponse(new SessionsResponse(sessions: $items));
    }

    public function revokeOtherSessions(Request $request): Response
    {
        [$panel, $profile, $user] = self::resolveContext($request);
        if ($panel === null || $profile === null || $user === null || ! $profile->hasSessions()) {
            return self::notFoundOrUnauthorized($panel, $user);
        }

        $locale = $panel->getLocale();
        $payload = AuthController::decodeJsonPayload($request);
        if ($payload === null) {
            return self::fieldErrorResponse('current_password', I18n::get('options_key_invalid', $locale));
        }
        if (
            array_key_exists('current_password', $payload)
            && $payload['current_password'] !== null
            && ! is_string($payload['current_password'])
        ) {
            return self::fieldErrorResponse('current_password', I18n::get('repeater_expected_string', $locale));
        }

        $userId = (string) $user->getAuthIdentifier();
        $currentPassword = isset($payload['current_password']) && is_string($payload['current_password'])
            ? $payload['current_password']
            : null;
        $refused = $this->checkCurrentPassword($panel, $user, $userId, $currentPassword);
        if ($refused !== null) {
            return $refused;
        }

        self::rotatePasswordAndRevokeOtherSessions($request, $panel, $user, (string) $currentPassword);

        return new Response('', 204);
    }

    private function checkCurrentPassword(
        Panel $panel,
        Authenticatable $user,
        string $userId,
        ?string $currentPassword,
    ): ?Response {
        $locale = $panel->getLocale();
        if ($currentPassword === null || $currentPassword === '') {
            return self::fieldErrorResponse('current_password', I18n::get('current_password_required', $locale));
        }

        $retryAfter = $this->rateLimiter->attemptCurrentPassword($panel->getId(), $userId);
        if ($retryAfter !== null) {
            return self::tooManyRequestsResponse($retryAfter);
        }

        $storedHash = $user->getAuthPassword();
        if ($storedHash === '' || ! Hash::check($currentPassword, $storedHash)) {
            return self::fieldErrorResponse('current_password', I18n::get('current_password_wrong', $locale));
        }

        $this->rateLimiter->clearCurrentPassword($panel->getId(), $userId);

        return null;
    }

    private static function rotatePasswordAndRevokeOtherSessions(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $plainPassword,
    ): void {
        if (! $user instanceof Model) {
            // Never answer 204 for a password that was not stored.
            throw new RuntimeException('Tinoleaf: changing the password needs an Eloquent user model.');
        }

        $newHash = Hash::make($plainPassword);
        $user->forceFill([$user->getAuthPasswordName() => $newHash]);
        if ($user->getRememberTokenName() !== '') {
            $user->setRememberToken(Str::random(60));
        }
        $user->save();

        $guard = Auth::guard($panel->getAuthGuard());
        $guard->setUser($user);

        $request->session()->regenerate(true);
        $request->session()->put('password_hash_'.$panel->resolvedAuthGuard(), $newHash);

        if (config('session.driver') === 'database') {
            $connection = config('session.connection');
            $table = (string) config('session.table', 'sessions');
            $db = is_string($connection) && $connection !== '' ? DB::connection($connection) : DB::connection();
            $db->table($table)
                ->where('user_id', '=', $user->getAuthIdentifier())
                ->where('id', '!=', $request->session()->getId())
                ->delete();
        }
    }

    private static function formatLastActivity(mixed $raw): string
    {
        if (is_int($raw) || (is_string($raw) && ctype_digit($raw))) {
            return CarbonImmutable::createFromTimestampUTC((int) $raw)->format('Y-m-d\TH:i:s\Z');
        }

        if (is_string($raw) && $raw !== '') {
            return CarbonImmutable::parse($raw)->utc()->format('Y-m-d\TH:i:s\Z');
        }

        return CarbonImmutable::now()->utc()->format('Y-m-d\TH:i:s\Z');
    }

    /**
     * @return array{0: ?Panel, 1: ?Profile, 2: ?Authenticatable}
     */
    private static function resolveContext(Request $request): array
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return [null, null, null];
        }

        return [$panel, $panel->getProfile(), $user];
    }

    private static function notFoundOrUnauthorized(?Panel $panel, ?Authenticatable $user): Response
    {
        if ($panel === null || $user === null) {
            return new Response(
                Json::encode(new SchemaError(message: 'Unauthenticated.')),
                401,
                ['Content-Type' => 'application/json'],
            );
        }

        return new Response(
            Json::encode(new SchemaError(message: 'Not Found')),
            404,
            ['Content-Type' => 'application/json'],
        );
    }

    private static function jsonResponse(object $dto): Response
    {
        return new Response(
            Json::encode($dto),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    private static function fieldErrorResponse(string $field, string $message): Response
    {
        return new Response(
            Json::encode(new ValidationError(message: $message, errors: [$field => [$message]])),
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
}
