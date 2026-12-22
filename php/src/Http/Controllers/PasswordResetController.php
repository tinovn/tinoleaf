<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Auth\UserProvider;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Auth\LoginRateLimiter;
use Tinoleaf\Auth\PasswordResetMail;
use Tinoleaf\Http\PanelRoutes;
use Tinoleaf\Panel;
use Tinoleaf\PasswordReset;
use Tinoleaf\Profile;
use Tinoleaf\Schema\ActionResult;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\Notification;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Support\I18n;
use Tinoleaf\TinoleafManager;

use function Illuminate\Support\defer;

/**
 * `POST {path}/_forgot-password` and `POST {path}/_reset-password` of a panel with `Panel::passwordReset`
 * (`schema/v1/http-contract.md` §4); both answer 404 without it.
 *
 * `_forgot-password` gives the same 200 whatever the email, so it never tells whether an account exists.
 * The cache keeps only an HMAC of the token, the link starts with `APP_URL` (never the request's host), a
 * token works once, and a reset never signs anyone in, so two-step sign-in still applies.
 */
final class PasswordResetController
{
    /** A new link for the same account waits this long after the last one; the answer stays the same. */
    public const int RESEND_WINDOW_SECONDS = 60;

    /** Random bytes of a token, written as 43 base64url characters. */
    private const int TOKEN_BYTES = 32;

    public function __construct(
        private readonly TinoleafManager $manager,
        private readonly LoginRateLimiter $rateLimiter,
    ) {}

    public static function entryKey(string $panelId, string $userId): string
    {
        return 'tinoleaf:pwd_reset:'.$panelId.':'.$userId;
    }

    public function forgot(Request $request): Response
    {
        [$panel, $reset] = $this->resolve($request);
        if ($panel === null || $reset === null) {
            return AuthController::errorResponse(404, 'Not Found');
        }
        // The same 500 for every email while the key is missing: no token is made or checked without it.
        self::appKey();
        $locale = $panel->getLocale();
        $payload = AuthController::decodeValidationInput($request);
        if ($payload instanceof Response) {
            return $payload;
        }
        $typeError = self::typeError($payload, ['email'], $locale);
        if ($typeError !== null) {
            return $typeError;
        }

        $email = trim(self::stringField($payload, 'email'));
        if ($email === '') {
            return self::fieldError('email', I18n::get('email_required', $locale));
        }
        if (! self::plausibleEmail($email)) {
            return self::fieldError('email', I18n::get('email_invalid', $locale));
        }
        $retryAfter = $this->rateLimiter->attemptForgotPassword($panel->getId(), $email, (string) ($request->ip() ?? ''));
        if ($retryAfter !== null) {
            return AuthController::tooManyRequestsResponse($retryAfter);
        }

        // The email as typed, as `_login` looks it up: the app's users table decides how case is compared.
        $user = self::users($panel)->retrieveByCredentials(['email' => $email]);
        if ($user !== null && self::allows($panel, $user)) {
            try {
                self::sendLink($panel, $reset, $user);
            } catch (Throwable $e) {
                // Only an existing account gets this far: the answer must not change.
                report(new RuntimeException(
                    "Tinoleaf panel `{$panel->getId()}`: sending a password reset link: {$e->getMessage()}",
                    0,
                    $e,
                ));
            }
        }

        return self::notice($locale, 'reset_link_sent');
    }

    public function reset(Request $request): Response
    {
        [$panel, $reset] = $this->resolve($request);
        if ($panel === null || $reset === null) {
            return AuthController::errorResponse(404, 'Not Found');
        }
        self::appKey();
        $locale = $panel->getLocale();
        $payload = AuthController::decodeValidationInput($request);
        if ($payload instanceof Response) {
            return $payload;
        }
        $typeError = self::typeError($payload, ['email', 'token', 'password', 'password_confirmation'], $locale);
        if ($typeError !== null) {
            return $typeError;
        }

        $password = self::stringField($payload, 'password');
        if ($password === '') {
            return self::fieldError('password', I18n::get('new_password_required', $locale));
        }
        $minLength = $reset->minLength($panel->getProfile());
        if (mb_strlen($password, 'UTF-8') < $minLength) {
            return self::fieldError('password', I18n::newPasswordTooShort($locale, $minLength));
        }
        if (strlen($password) > Profile::MAX_PASSWORD_BYTES) {
            return self::fieldError('password', I18n::get('new_password_too_long', $locale));
        }
        if (! array_key_exists('password_confirmation', $payload) || ! hash_equals($password, self::stringField($payload, 'password_confirmation'))) {
            return self::fieldError('password_confirmation', I18n::get('password_confirmation_mismatch', $locale));
        }

        $panelId = $panel->getId();
        $email = trim(self::stringField($payload, 'email'));
        $token = trim(self::stringField($payload, 'token'));
        // Taken before the token is checked, atomically, so parallel guesses cannot all pass.
        $retryAfter = $this->rateLimiter->attemptResetPassword($panelId, $email, (string) ($request->ip() ?? ''));
        if ($retryAfter !== null) {
            return AuthController::tooManyRequestsResponse($retryAfter);
        }
        $invalid = self::fieldError('token', I18n::get('reset_link_invalid', $locale));

        if ($email === '' || strlen($token) < 32 || strlen($token) > 128) {
            return $invalid;
        }
        $user = self::users($panel)->retrieveByCredentials(['email' => $email]);
        // Locked or moved out of the panel since the link went out: the link no longer works.
        if ($user === null || ! self::allows($panel, $user)) {
            return $invalid;
        }
        $cache = Cache::store();
        $key = self::entryKey($panelId, self::identifier($user));
        $entry = $cache->get($key);
        if (! is_array($entry) || ! is_string($entry['hash'] ?? null)) {
            return $invalid;
        }
        $expected = self::signature($panelId, $token, MeController::readAttribute($user, 'email'));
        if (! hash_equals($entry['hash'], $expected)) {
            return $invalid;
        }
        // Of the requests that checked the token, only the one that spends it goes on; then the key goes.
        if (! $cache->add($key.':used:'.$expected, true, $reset->getTtlMinutes() * 60)) {
            return $invalid;
        }
        $cache->forget($key);

        self::storePasswordAndEndSessions($panel, $user, $password);
        $this->rateLimiter->clearResetPasswordEmail($panelId, $email);

        return self::notice($locale, 'password_reset_done');
    }

    /** Makes a token, keeps its HMAC, and sends the link to the email the account has (not the one typed). */
    private static function sendLink(Panel $panel, PasswordReset $reset, Authenticatable $user): void
    {
        $email = MeController::readAttribute($user, 'email');
        if ($email === '') {
            return;
        }
        $cache = Cache::store();
        $key = self::entryKey($panel->getId(), self::identifier($user));
        $now = CarbonImmutable::now()->getTimestamp();
        $entry = $cache->get($key);
        if (is_array($entry) && is_int($entry['created'] ?? null) && $now - $entry['created'] < self::RESEND_WINDOW_SECONDS) {
            return;
        }

        $token = rtrim(strtr(base64_encode(random_bytes(self::TOKEN_BYTES)), '+/', '-_'), '=');
        $ttl = $reset->getTtlMinutes();
        $cache->put($key, ['hash' => self::signature($panel->getId(), $token, $email), 'created' => $now], $ttl * 60);

        $base = $reset->getBaseUrl() ?? config('app.url');
        $url = rtrim(is_string($base) ? $base : '', '/').$panel->getPath()
            .'/reset-password?token='.$token.'&email='.rawurlencode($email);

        $sendUsing = $reset->getSendUsing();
        if ($sendUsing !== null) {
            try {
                $sendUsing($user, $url);
            } catch (Throwable $e) {
                $cache->forget($key);

                throw $e;
            }

            return;
        }
        [$subject, $body] = I18n::passwordResetMail($panel->getLocale(), $panel->getBrand(), $email, $ttl, $url);
        $mail = new PasswordResetMail($subject, $body);
        // After the answer, as the other editions: an account that exists does not answer slower.
        defer(static function () use ($email, $mail): void {
            try {
                Mail::to($email)->send($mail);
            } catch (Throwable $e) {
                report($e);
            }
        });
    }

    /**
     * HMAC-SHA256 with APP_KEY of "panel_id \n token \n email" (hex), the email in the form login counters use.
     */
    private static function signature(string $panelId, string $token, string $email): string
    {
        return hash_hmac('sha256', $panelId."\n".$token."\n".LoginRateLimiter::accountKey($email), self::appKey());
    }

    /**
     * APP_KEY, which signs reset links; throws while it is missing or shorter than 32 characters. The boot refuses
     * a short key but lets a missing one through, so that `key:generate` can still run.
     */
    private static function appKey(): string
    {
        $appKey = config('app.key');
        if (! is_string($appKey) || mb_strlen($appKey, 'UTF-8') < 32) {
            throw new RuntimeException('Tinoleaf: password reset links need an APP_KEY of at least 32 characters; run key:generate.');
        }

        return $appKey;
    }

    /**
     * Stores the new hash and a new remember token, and ends the user's stored sessions, as a password change
     * on the profile page does. Signs nobody in; a session of this user in the asking browser ends too.
     */
    private static function storePasswordAndEndSessions(Panel $panel, Authenticatable $user, string $password): void
    {
        if (! $user instanceof Model) {
            // Never answer 200 for a password that was not stored.
            throw new RuntimeException('Tinoleaf: resetting the password needs an Eloquent user model.');
        }
        $user->forceFill([$user->getAuthPasswordName() => Hash::make($password)]);
        if ($user->getRememberTokenName() !== '') {
            $user->setRememberToken(Str::random(60));
        }
        $user->save();

        if (config('session.driver') === 'database') {
            $connection = config('session.connection');
            $table = (string) config('session.table', 'sessions');
            $db = is_string($connection) && $connection !== '' ? DB::connection($connection) : DB::connection();
            $db->table($table)->where('user_id', '=', $user->getAuthIdentifier())->delete();
        }

        $guard = Auth::guard($panel->getAuthGuard());
        if ($guard->check() && (string) $guard->id() === self::identifier($user)) {
            $guard->logout();
            $request = request();
            if ($request->hasSession()) {
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }
        }
    }

    /** @return array{0: ?Panel, 1: ?PasswordReset} */
    private function resolve(Request $request): array
    {
        $panelId = $request->route(PanelRoutes::ROUTE_PANEL_KEY);
        $panel = is_string($panelId) ? $this->manager->panel($panelId) : null;

        return [$panel, $panel?->getPasswordReset()];
    }

    private static function users(Panel $panel): UserProvider
    {
        $guard = Auth::guard($panel->getAuthGuard());
        $provider = method_exists($guard, 'getProvider') ? $guard->getProvider() : null;
        if (! $provider instanceof UserProvider) {
            throw new RuntimeException("Tinoleaf panel `{$panel->getId()}`: password reset needs a guard with a user provider.");
        }

        return $provider;
    }

    private static function allows(Panel $panel, Authenticatable $user): bool
    {
        try {
            return $panel->allows($user);
        } catch (Throwable $e) {
            report($e);

            return false;
        }
    }

    private static function identifier(Authenticatable $user): string
    {
        $id = $user->getAuthIdentifier();

        return is_int($id) || is_string($id) ? (string) $id : '';
    }

    /**
     * One `@` with text on both sides, no whitespace or control characters, at most 254 characters.
     */
    private static function plausibleEmail(string $email): bool
    {
        $at = strpos($email, '@');

        return $at !== false
            && $at > 0
            && $at < strlen($email) - 1
            && ! str_contains(substr($email, $at + 1), '@')
            && mb_check_encoding($email, 'UTF-8')
            && mb_strlen($email, 'UTF-8') <= 254
            && preg_match('/[\s\p{Z}\p{Cc}]/u', $email) === 0;
    }

    /** @param  array<string, mixed>  $payload */
    private static function stringField(array $payload, string $field): string
    {
        return isset($payload[$field]) && is_string($payload[$field]) ? $payload[$field] : '';
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  list<string>  $fields
     */
    private static function typeError(array $payload, array $fields, Locale $locale): ?Response
    {
        foreach ($fields as $field) {
            if (array_key_exists($field, $payload) && $payload[$field] !== null && ! is_string($payload[$field])) {
                return self::fieldError($field, I18n::get('repeater_expected_string', $locale));
            }
        }

        return null;
    }

    private static function fieldError(string $field, string $message): Response
    {
        return AuthController::validationErrorResponse($message, [$field => [$message]]);
    }

    private static function notice(Locale $locale, string $title): Response
    {
        return new Response(
            Json::encode(new ActionResult(
                notification: new Notification(status: NotificationStatus::Success, title: I18n::get($title, $locale)),
            )),
            200,
            ['Content-Type' => 'application/json'],
        );
    }
}
