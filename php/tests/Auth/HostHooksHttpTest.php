<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth;

use Carbon\CarbonImmutable;
use Illuminate\Cache\RateLimiter;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request as LaravelRequest;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\Request as SymfonyRequest;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Auth\TotpResult;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Contracts\TotpSecretCipher;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Profile;
use Tinoleaf\RequestContext;
use Tinoleaf\Resource;
use Tinoleaf\Schema\ActionResult;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Notification;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Schema\Saved;
use Tinoleaf\Schema\ValidationError;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Auth\Support\AuthHttpTestCase;
use Tinoleaf\Tests\Auth\Support\AuthTestUser;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tinoleaf;

/**
 * Ports all 23 HTTP integration cases of `go/host_hooks_test.go`:
 * - `Tinoleaf::useTotpCipher` (APP_KEY default, custom cipher seal/open, failing encrypt/decrypt 500,
 *   plain/empty secret refusal, no APP_KEY fallback, empty decrypted secret refusal)
 * - `Tinoleaf::verifyTotp` (step-up single-use, cross-replay & shared counters with `_login/2fa`,
 *   unenrolled, wrong account 500, transaction rollback replay protection via `PanelAccess` `finally`,
 *   `database` cache store inside transaction refusal, outside-panel refusal)
 * - `RequestContext::current()` (direct client, trusted proxy `10.0.0.0/8` with/without port,
 *   untrusted peer spoofing `X-Forwarded-For`, and `Resource` create/update/delete hooks).
 */
final class HostHooksHttpTest extends AuthHttpTestCase
{
    private const string TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

    private const string RECOVERY_CODE = '7K3QD-M9XAB';

    protected function tearDown(): void
    {
        TrustProxies::at([]);
        SymfonyRequest::setTrustedProxies([], SymfonyRequest::HEADER_X_FORWARDED_FOR);
        parent::tearDown();
    }

    public static function hookSeen(): string
    {
        $ctx = RequestContext::current();
        if ($ctx === null) {
            return '[none]';
        }

        $port = $ctx->port !== null ? (string) $ctx->port : '-';

        return sprintf(
            '[%s|%s|%s|%s|%s|%s]',
            $ctx->panelId,
            $ctx->userId,
            $ctx->userRoles,
            $ctx->ip,
            $port,
            $ctx->requestId,
        );
    }

    public static function hookSealed(string $userId, string $secret): string
    {
        return 'test-cipher:'.$userId.':'.strrev($secret);
    }

    private static function totpStep(): int
    {
        return intdiv(time(), 30);
    }

    private static function hookCodeOf(string $secret, int $step): string
    {
        $clean = str_replace(' ', '', $secret);
        $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
        $buffer = 0;
        $bits = 0;
        $key = '';
        for ($i = 0, $len = strlen($clean); $i < $len; $i++) {
            $buffer = ($buffer << 5) | strpos($alphabet, $clean[$i]);
            $bits += 5;
            if ($bits >= 8) {
                $bits -= 8;
                $key .= chr(($buffer >> $bits) & 0xFF);
            }
        }

        $digest = hash_hmac('sha1', pack('J', $step), $key, true);
        $offset = ord($digest[19]) & 0x0F;
        /** @var array{1: int} $unpacked */
        $unpacked = unpack('N', substr($digest, $offset, 4));

        return sprintf('%06d', ($unpacked[1] & 0x7FFFFFFF) % 1_000_000);
    }

    /** @return list<string> */
    private static function hookWrongCodes(): array
    {
        $now = self::totpStep();
        $window = [];
        for ($d = -2; $d <= 2; $d++) {
            $window[] = self::hookCodeOf(self::TOTP_SECRET, $now + $d);
        }

        $wrong = [];
        for ($n = 0; count($wrong) < 5; $n++) {
            $code = sprintf('%06d', $n);
            if (! in_array($code, $window, true)) {
                $wrong[] = $code;
            }
        }

        return $wrong;
    }

    private function makeCipher(string $mode = 'normal'): TotpSecretCipher
    {
        return new class($mode) implements TotpSecretCipher
        {
            public function __construct(private readonly string $mode) {}

            public function encrypt(string $userId, string $secret): string
            {
                return match ($this->mode) {
                    'fails-to-encrypt' => throw new RuntimeException('the key service is down'),
                    'hands-back-the-plain-secret' => $secret,
                    default => HostHooksHttpTest::hookSealed($userId, $secret),
                };
            }

            public function decrypt(string $userId, string $stored): string
            {
                if ($this->mode === 'fails-to-decrypt') {
                    throw new RuntimeException('the key service is down');
                }
                if ($this->mode === 'decrypts-to-nothing') {
                    return '';
                }

                $prefix = 'test-cipher:'.$userId.':';
                if (! str_starts_with($stored, $prefix)) {
                    throw new RuntimeException('not sealed by this cipher for this user');
                }

                return strrev(substr($stored, strlen($prefix)));
            }
        };
    }

    /** @param  list<string>  $trustedProxies */
    private function bootHookApp(?TotpSecretCipher $cipher, string $cacheStore = 'array', array $trustedProxies = []): void
    {
        $this->resetTestApp(cacheStore: $cacheStore);

        if (! Schema::hasTable('hook_categories')) {
            Schema::create('hook_categories', static function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->timestamps();
            });
        }

        Gate::policy(HookCategoryModel::class, HookAllowAdminPolicy::class);

        if ($cipher !== null) {
            Tinoleaf::useTotpCipher($cipher);
        }

        TrustProxies::at($trustedProxies);
        SymfonyRequest::setTrustedProxies($trustedProxies, SymfonyRequest::HEADER_X_FORWARDED_FOR);

        $panel = Panel::make('admin')
            ->brand('Tiệm bánh Lá')
            ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
            ->loginGuard(static fn (Authenticatable $u): bool => ! (bool) ($u->is_locked ?? false))
            ->userRoles(static fn (Authenticatable $u): string => ($u->is_admin ?? false) ? 'Chủ cửa hàng' : '')
            ->profile(Profile::make()->twoFactor('Tiệm bánh Lá'))
            ->resource(HookAuditedResource::class);

        $this->registerPanels($panel);
        $this->registerHookEndpoints();
    }

    private function registerHookEndpoints(): void
    {
        Route::middleware(['web', PanelAccess::class.':admin'])
            ->prefix('admin')
            ->group(static function (): void {
                Route::post('/_test_hook/step-up', static function (LaravelRequest $request): Response {
                    /** @var Authenticatable $user */
                    $user = $request->attributes->get(PanelAccess::ATTR_USER);
                    $code = (string) ($request->input('data.code') ?? '');

                    $result = DB::transaction(static fn () => Tinoleaf::verifyTotp($user, $code));

                    return new Response(
                        Json::encode(new ActionResult(
                            notification: new Notification(status: NotificationStatus::Info, title: $result->value),
                        )),
                        200,
                        ['Content-Type' => 'application/json'],
                    );
                });

                Route::post('/_test_hook/step-up-then-fail', static function (LaravelRequest $request): Response {
                    /** @var Authenticatable $user */
                    $user = $request->attributes->get(PanelAccess::ATTR_USER);
                    $code = (string) ($request->input('data.code') ?? '');

                    DB::beginTransaction();
                    try {
                        $result = Tinoleaf::verifyTotp($user, $code);
                    } finally {
                        DB::rollBack();
                    }

                    return new Response(
                        Json::encode(new ValidationError(
                            message: $result->value,
                            errors: ['code' => [$result->value]],
                        )),
                        422,
                        ['Content-Type' => 'application/json'],
                    );
                });

                Route::post('/_test_hook/step-up-for-another', static function (LaravelRequest $request): Response {
                    /** @var Authenticatable $user */
                    $user = $request->attributes->get(PanelAccess::ATTR_USER);
                    $code = (string) ($request->input('data.code') ?? '');
                    $other = AuthTestUser::query()->whereKeyNot($user->getAuthIdentifier())->firstOrFail();

                    $result = DB::transaction(static fn () => Tinoleaf::verifyTotp($other, $code));

                    return new Response(
                        Json::encode(new ActionResult(
                            notification: new Notification(status: NotificationStatus::Info, title: $result->value),
                        )),
                        200,
                        ['Content-Type' => 'application/json'],
                    );
                });

                Route::post('/_test_hook/whoami', static function (): Response {
                    return new Response(
                        Json::encode(new ActionResult(
                            notification: new Notification(
                                status: NotificationStatus::Info,
                                title: HostHooksHttpTest::hookSeen(),
                            ),
                        )),
                        200,
                        ['Content-Type' => 'application/json'],
                    );
                });

                Route::post('/_test_hook/records', static function (LaravelRequest $request): Response {
                    /** @var Authenticatable $user */
                    $user = $request->attributes->get(PanelAccess::ATTR_USER);
                    $record = DB::transaction(
                        static fn () => HookAuditedResource::createRecord(['name' => (string) $request->input('name', '')], $user),
                    );

                    return new Response(
                        Json::encode(new Saved(key: (string) $record->getKey())),
                        201,
                        ['Content-Type' => 'application/json'],
                    );
                });

                Route::patch('/_test_hook/records/{key}', static function (LaravelRequest $request, string $key): Response {
                    /** @var Authenticatable $user */
                    $user = $request->attributes->get(PanelAccess::ATTR_USER);
                    $record = HookCategoryModel::query()->findOrFail($key);
                    $updated = DB::transaction(
                        static fn () => HookAuditedResource::updateRecord($record, ['name' => (string) $request->input('name', '')], $user),
                    );

                    return new Response(
                        Json::encode(new Saved(key: (string) $updated->getKey())),
                        200,
                        ['Content-Type' => 'application/json'],
                    );
                });

                Route::delete('/_test_hook/records/{key}', static function (LaravelRequest $request, string $key): Response {
                    /** @var Authenticatable $user */
                    $user = $request->attributes->get(PanelAccess::ATTR_USER);
                    $record = HookCategoryModel::query()->findOrFail($key);
                    DB::transaction(static fn () => HookAuditedResource::deleteRecord($record, $user));

                    return new Response('', 204);
                });
            });
    }

    private function hookRow(AuthTestUser $user): ?object
    {
        return DB::table(TwoFactorManager::TABLE)->where('user_id', (string) $user->getKey())->first();
    }

    private function hookTurnOn(AuthTestUser $user, string $storedSecret): void
    {
        $now = CarbonImmutable::now();
        DB::table(TwoFactorManager::TABLE)->insert([
            'user_id' => (string) $user->getKey(),
            'secret' => $storedSecret,
            'recovery_codes' => json_encode([Hash::make(self::RECOVERY_CODE)], JSON_THROW_ON_ERROR),
            'last_step' => 0,
            'confirmed_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function hookAnswer(AuthTestUser $user, string $code): string
    {
        $res = $this->actingAs($user)
            ->postJson('/admin/_test_hook/step-up', ['data' => ['code' => $code]])
            ->assertOk();
        JsonSchema::assert('ActionResult', (string) $res->getContent());

        return (string) $res->json('notification.title');
    }

    // --- TOTP secret cipher ---

    public function test_without_a_cipher_the_secret_is_still_encrypted_with_the_app_key(): void
    {
        $this->bootHookApp(null, 'array');
        $admin = $this->createUser('admin@example.vn');

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
        $setup = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])->assertOk();
        JsonSchema::assert('TwoFactorSetupResponse', (string) $setup->getContent());

        $secret = str_replace(' ', '', (string) $setup->json('secret'));
        $row = $this->hookRow($admin);
        $this->assertNotNull($row);
        $this->assertSame($secret, Crypt::decryptString((string) $row->secret));
    }

    public function test_the_cipher_seals_the_secret_at_setup_and_opens_it_to_check_codes(): void
    {
        $this->bootHookApp($this->makeCipher(), 'array');
        $admin = $this->createUser('admin@example.vn');

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
        $setup = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])->assertOk();
        $secret = str_replace(' ', '', (string) $setup->json('secret'));

        $row = $this->hookRow($admin);
        $this->assertNotNull($row);
        $this->assertSame(self::hookSealed((string) $admin->getKey(), $secret), $row->secret);

        try {
            Crypt::decryptString((string) $row->secret);
            $this->fail('Stored custom-cipher secret must not open with APP_KEY.');
        } catch (DecryptException) {
            // Expected.
        }

        $now = self::totpStep();
        $browser->postJson('/admin/_profile/2fa/confirm', ['code' => self::hookCodeOf($secret, $now)])->assertOk();
        $browser->postJson('/admin/_logout')->assertNoContent();

        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $browser->getJson('/admin/_me')->assertUnauthorized();
        $browser->postJson('/admin/_login/2fa', ['code' => self::hookCodeOf($secret, $now + 1)])->assertNoContent();
        $browser->getJson('/admin/_me')->assertOk();
    }

    public function test_a_failing_encrypt_stores_nothing_and_leaves_sign_in_as_it_was(): void
    {
        $this->bootHookApp($this->makeCipher('fails-to-encrypt'), 'array');
        $admin = $this->createUser('admin@example.vn');

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
        $err = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])->assertStatus(500);
        JsonSchema::assert('Error', (string) $err->getContent());
        $this->assertNull($this->hookRow($admin));

        $browser->postJson('/admin/_logout')->assertNoContent();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
    }

    public function test_a_cipher_that_hands_back_the_plain_secret_is_refused(): void
    {
        $this->bootHookApp($this->makeCipher('hands-back-the-plain-secret'), 'array');
        $admin = $this->createUser('admin@example.vn');

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
        $err = $browser->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])->assertStatus(500);
        JsonSchema::assert('Error', (string) $err->getContent());
        $this->assertNull($this->hookRow($admin));
    }

    public function test_a_failing_decrypt_refuses_the_sign_in_code_and_does_not_confirm_setup(): void
    {
        // 1. Failing decrypt at _login/2fa returns 500 without consuming last_step.
        $this->bootHookApp($this->makeCipher('fails-to-decrypt'), 'array');
        $admin = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin, self::hookSealed((string) $admin->getKey(), self::TOTP_SECRET));

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $err = $browser->postJson('/admin/_login/2fa', ['code' => self::hookCodeOf(self::TOTP_SECRET, self::totpStep())])
            ->assertStatus(500);
        JsonSchema::assert('Error', (string) $err->getContent());
        $browser->getJson('/admin/_me')->assertUnauthorized();
        $this->assertSame(0, (int) $this->hookRow($admin)?->last_step);

        // 2. Failing decrypt at _profile/2fa/confirm returns 500 without setting confirmed_at.
        $this->bootHookApp($this->makeCipher('fails-to-decrypt'), 'array');
        $admin2 = $this->createUser('admin@example.vn');
        $signed = $this->newBrowser();
        $signed->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();
        $setup = $signed->postJson('/admin/_profile/2fa/setup', ['current_password' => self::PASSWORD])->assertOk();
        $secret = str_replace(' ', '', (string) $setup->json('secret'));

        $confirmErr = $signed->postJson('/admin/_profile/2fa/confirm', ['code' => self::hookCodeOf($secret, self::totpStep())])
            ->assertStatus(500);
        JsonSchema::assert('Error', (string) $confirmErr->getContent());
        $this->assertNull($this->hookRow($admin2)?->confirmed_at);
    }

    public function test_with_a_cipher_a_secret_under_app_key_or_decrypting_to_nothing_is_rejected(): void
    {
        // 1. Legacy APP_KEY row is not read when custom cipher is registered (no fallback).
        $this->bootHookApp($this->makeCipher(), 'array');
        $admin = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin, Crypt::encryptString(self::TOTP_SECRET));

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $errLogin = $browser->postJson('/admin/_login/2fa', ['code' => self::hookCodeOf(self::TOTP_SECRET, self::totpStep())])
            ->assertStatus(500);
        JsonSchema::assert('Error', (string) $errLogin->getContent());
        $browser->getJson('/admin/_me')->assertUnauthorized();

        $errStepUp = $this->actingAs($admin)
            ->postJson('/admin/_test_hook/step-up', ['data' => ['code' => self::hookCodeOf(self::TOTP_SECRET, self::totpStep())]])
            ->assertStatus(500);
        JsonSchema::assert('Error', (string) $errStepUp->getContent());

        // 2. Cipher decrypting to empty secret returns 500 on both _login/2fa and step-up.
        $this->bootHookApp($this->makeCipher('decrypts-to-nothing'), 'array');
        $admin2 = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin2, self::hookSealed((string) $admin2->getKey(), self::TOTP_SECRET));
        $emptyKeyCode = self::hookCodeOf('', self::totpStep());

        $browser2 = $this->newBrowser();
        $browser2->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $browser2->postJson('/admin/_login/2fa', ['code' => $emptyKeyCode])->assertStatus(500);
        $browser2->getJson('/admin/_me')->assertUnauthorized();

        $this->actingAs($admin2)
            ->postJson('/admin/_test_hook/step-up', ['data' => ['code' => $emptyKeyCode]])
            ->assertStatus(500);
        $this->assertSame(0, (int) $this->hookRow($admin2)?->last_step);
    }

    // --- Step-up: Tinoleaf::verifyTotp ---

    public function test_step_up_accepts_a_right_code_once_and_handles_unenrolled_and_other_account(): void
    {
        $this->bootHookApp($this->makeCipher(), 'array');
        $admin = $this->createUser('admin@example.vn');
        $other = $this->createUser('other@example.vn');

        // Unenrolled user returns not_enrolled.
        $this->assertSame('not_enrolled', $this->hookAnswer($admin, '123456'));

        $this->hookTurnOn($admin, self::hookSealed((string) $admin->getKey(), self::TOTP_SECRET));
        $this->hookTurnOn($other, self::hookSealed((string) $other->getKey(), self::TOTP_SECRET));
        $now = self::totpStep();

        // Refuses verifying for another account than the request's signed-in user.
        $otherErr = $this->actingAs($admin)
            ->postJson('/admin/_test_hook/step-up-for-another', ['data' => ['code' => self::hookCodeOf(self::TOTP_SECRET, $now)]])
            ->assertStatus(500);
        JsonSchema::assert('Error', (string) $otherErr->getContent());
        $this->assertSame(0, (int) $this->hookRow($other)?->last_step);
        $this->assertSame('verified', $this->hookAnswer($other, self::hookCodeOf(self::TOTP_SECRET, $now)));

        // Valid code once, replay rejected, empty rejected, recovery code rejected, next step accepted.
        $this->assertSame('verified', $this->hookAnswer($admin, self::hookCodeOf(self::TOTP_SECRET, $now)));
        $this->assertSame('invalid', $this->hookAnswer($admin, self::hookCodeOf(self::TOTP_SECRET, $now)));
        $this->assertSame('invalid', $this->hookAnswer($admin, ''));
        $this->assertSame('invalid', $this->hookAnswer($admin, self::RECOVERY_CODE));
        $this->assertSame('verified', $this->hookAnswer($admin, self::hookCodeOf(self::TOTP_SECRET, $now + 1)));
    }

    public function test_step_up_and_sign_in_share_used_steps_and_rate_limits(): void
    {
        // 1. Code used at step-up is refused at _login/2fa; next step signs in.
        $this->bootHookApp($this->makeCipher(), 'array');
        $admin = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin, self::hookSealed((string) $admin->getKey(), self::TOTP_SECRET));
        $now = self::totpStep();

        $this->assertSame('verified', $this->hookAnswer($admin, self::hookCodeOf(self::TOTP_SECRET, $now)));
        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $replayed = $browser->postJson('/admin/_login/2fa', ['code' => self::hookCodeOf(self::TOTP_SECRET, $now)])
            ->assertStatus(422);
        $this->assertSame('Mã xác thực không đúng hoặc đã được dùng.', $replayed->json('errors.code.0'));
        $browser->postJson('/admin/_login/2fa', ['code' => self::hookCodeOf(self::TOTP_SECRET, $now + 1)])
            ->assertNoContent();

        // 2. Code used at _login/2fa is refused at step-up.
        $this->bootHookApp($this->makeCipher(), 'array');
        $admin2 = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin2, self::hookSealed((string) $admin2->getKey(), self::TOTP_SECRET));
        $now2 = self::totpStep();

        $browser2 = $this->newBrowser();
        $browser2->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $browser2->postJson('/admin/_login/2fa', ['code' => self::hookCodeOf(self::TOTP_SECRET, $now2)])->assertNoContent();
        $this->assertSame('invalid', $this->hookAnswer($admin2, self::hookCodeOf(self::TOTP_SECRET, $now2)));
        $this->assertSame('verified', $this->hookAnswer($admin2, self::hookCodeOf(self::TOTP_SECRET, $now2 + 1)));

        // 3. Five wrong codes at step-up lock _login/2fa.
        $this->bootHookApp($this->makeCipher(), 'array');
        $admin3 = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin3, self::hookSealed((string) $admin3->getKey(), self::TOTP_SECRET));
        foreach (self::hookWrongCodes() as $wrong) {
            $this->assertSame('invalid', $this->hookAnswer($admin3, $wrong));
        }
        $this->assertSame('locked', $this->hookAnswer($admin3, self::hookCodeOf(self::TOTP_SECRET, self::totpStep())));
        $browser3 = $this->newBrowser();
        $browser3->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $browser3->postJson('/admin/_login/2fa', ['code' => self::hookCodeOf(self::TOTP_SECRET, self::totpStep())])
            ->assertStatus(429);

        // 4. Five wrong codes at _login/2fa lock step-up.
        $this->bootHookApp($this->makeCipher(), 'array');
        $admin4 = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin4, self::hookSealed((string) $admin4->getKey(), self::TOTP_SECRET));
        $browser4 = $this->newBrowser();
        $browser4->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        foreach (self::hookWrongCodes() as $wrong) {
            $browser4->postJson('/admin/_login/2fa', ['code' => $wrong])->assertStatus(422);
        }
        $this->assertSame('locked', $this->hookAnswer($admin4, self::hookCodeOf(self::TOTP_SECRET, self::totpStep())));
        $this->assertSame(0, (int) $this->hookRow($admin4)?->last_step);
    }

    public function test_transaction_rollback_keeps_attempts_and_used_steps_and_refuses_database_cache(): void
    {
        // 1. Failing action rolling back transaction still counts wrong attempts.
        $this->bootHookApp($this->makeCipher(), 'array');
        $admin = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin, self::hookSealed((string) $admin->getKey(), self::TOTP_SECRET));

        foreach (self::hookWrongCodes() as $wrong) {
            $res = $this->actingAs($admin)
                ->postJson('/admin/_test_hook/step-up-then-fail', ['data' => ['code' => $wrong]])
                ->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
            $this->assertSame('invalid', $res->json('errors.code.0'));
        }
        $this->assertSame('locked', $this->hookAnswer($admin, self::hookCodeOf(self::TOTP_SECRET, self::totpStep())));

        // 2. Time step consumed inside a rolled-back transaction stays marked used via PanelAccess `finally`.
        $this->bootHookApp($this->makeCipher(), 'array');
        $admin2 = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin2, self::hookSealed((string) $admin2->getKey(), self::TOTP_SECRET));
        $now = self::totpStep();

        $failAfterVerify = $this->actingAs($admin2)
            ->postJson('/admin/_test_hook/step-up-then-fail', ['data' => ['code' => self::hookCodeOf(self::TOTP_SECRET, $now)]])
            ->assertStatus(422);
        $this->assertSame('verified', $failAfterVerify->json('errors.code.0'));

        $this->assertGreaterThanOrEqual($now, (int) $this->hookRow($admin2)?->last_step);
        $this->assertSame('invalid', $this->hookAnswer($admin2, self::hookCodeOf(self::TOTP_SECRET, $now)));

        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertOk();
        $browser->postJson('/admin/_login/2fa', ['code' => self::hookCodeOf(self::TOTP_SECRET, $now)])->assertStatus(422);

        // 3. Database cache store inside an open DB transaction is refused with 500.
        $this->bootHookApp(null, 'database');
        $admin3 = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin3, Crypt::encryptString(self::TOTP_SECRET));

        $dbCacheErr = $this->actingAs($admin3)
            ->postJson('/admin/_test_hook/step-up', ['data' => ['code' => self::hookCodeOf(self::TOTP_SECRET, self::totpStep())]])
            ->assertStatus(500);
        JsonSchema::assert('Error', (string) $dbCacheErr->getContent());
        $this->assertSame(0, (int) $this->hookRow($admin3)?->last_step);

        // 4. Outside a panel request (including right after a panel request completed), RequestContext is null and verifyTotp throws.
        $this->assertNull(RequestContext::current());
        $this->expectException(RuntimeException::class);
        Tinoleaf::verifyTotp($admin3, self::hookCodeOf(self::TOTP_SECRET, self::totpStep()));
    }

    public function test_custom_action_step_up_honors_cache_limiter_and_model_connection_transactions(): void
    {
        // Setup secondary SQLite connection for secondary-model custom action tests.
        $this->bootHookApp(null, 'file');
        config()->set('database.connections.hook_secondary', [
            'driver' => 'sqlite',
            'database' => ':memory:',
            'prefix' => '',
        ]);
        Schema::connection('hook_secondary')->create('hook_sec_items', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });
        Schema::connection('hook_secondary')->create('cache', static function (Blueprint $table): void {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->integer('expiration')->index();
        });
        Gate::policy(HookSecondaryItemModel::class, HookSecondaryAllowAdminPolicy::class);

        $panel = Tinoleaf::panel('admin');
        $this->assertNotNull($panel);
        $panel->resource(HookSecondaryAuditedResource::class);

        $admin = $this->createUser('admin@example.vn');
        $this->hookTurnOn($admin, Crypt::encryptString(self::TOTP_SECRET));
        $primaryItem = HookCategoryModel::query()->create(['name' => 'Primary 1']);
        $secondaryItem = HookSecondaryItemModel::query()->create(['name' => 'Secondary 1']);

        // 1. Review scenario: cache.default = file + cache.limiter = database on same connection as model ->
        // CustomActionController opens transaction on model connection and TotpVerifier refuses with 500
        // (preventing unlimited rolling-back guesses).
        config()->set('cache.default', 'file');
        config()->set('cache.limiter', 'database');
        $this->app->forgetInstance(RateLimiter::class);

        $sameConnErr = $this->actingAs($admin)->postJson('/admin/_action/audited/verify-and-fail', [
            'key' => (string) $primaryItem->getKey(),
            'data' => ['code' => '000000'],
        ])->assertStatus(500);
        JsonSchema::assert('Error', (string) $sameConnErr->getContent());
        $this->assertSame(0, (int) $this->hookRow($admin)?->last_step);

        // 2. Secondary connection matching cache.limiter store connection:
        // default DB connection has NO transaction, CustomActionController opens transaction on `hook_secondary`,
        // and cache.limiter store also uses `hook_secondary` -> refused with 500.
        config()->set('cache.default', 'file');
        config()->set('cache.limiter', 'sec_cache');
        config()->set('cache.stores.sec_cache', [
            'driver' => 'database',
            'connection' => 'hook_secondary',
            'table' => 'cache',
        ]);
        $this->app->forgetInstance(RateLimiter::class);

        $secConnErr = $this->actingAs($admin)->postJson('/admin/_action/sec-audited/verify-and-fail', [
            'key' => (string) $secondaryItem->getKey(),
            'data' => ['code' => '000000'],
        ])->assertStatus(500);
        JsonSchema::assert('Error', (string) $secConnErr->getContent());

        // 3. cache.default = file + cache.limiter = database (default connection), while model runs its
        // rolling-back transaction on `hook_secondary`: counts persist in `database` cache across rollbacks
        // and the 6th wrong guess is locked!
        config()->set('cache.default', 'file');
        config()->set('cache.limiter', 'database');
        $this->app->forgetInstance(RateLimiter::class);

        foreach (self::hookWrongCodes() as $wrong) {
            $res = $this->actingAs($admin)->postJson('/admin/_action/sec-audited/verify-and-fail', [
                'key' => (string) $secondaryItem->getKey(),
                'data' => ['code' => $wrong],
            ])->assertStatus(422);
            $this->assertSame(['invalid'], $res->json('errors.code'));
        }

        $sixth = $this->actingAs($admin)->postJson('/admin/_action/sec-audited/verify-and-fail', [
            'key' => (string) $secondaryItem->getKey(),
            'data' => ['code' => self::hookCodeOf(self::TOTP_SECRET, self::totpStep())],
        ])->assertStatus(422);
        $this->assertSame(['locked'], $sixth->json('errors.code'));
    }

    // --- RequestContext ---

    public function test_request_context_direct_client_trusted_proxy_and_resource_hooks(): void
    {
        // 1. Direct client sees peer IP & port and ignores untrusted X-Forwarded-For.
        $this->bootHookApp(null, 'array');
        $admin = $this->createUser('admin@example.vn');
        $id = (string) $admin->getKey();
        $browser = $this->newBrowser();
        $browser->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();

        $wantDirect = "[admin|{$id}|Chủ cửa hàng|198.51.100.7|1234|req-42]";
        $resDirect = $browser->withIp('198.51.100.7', 1234)
            ->withHeader('X-Request-Id', 'req-42')
            ->postJson('/admin/_test_hook/whoami')
            ->assertOk();
        JsonSchema::assert('ActionResult', (string) $resDirect->getContent());
        $this->assertSame($wantDirect, $resDirect->json('notification.title'));

        $resSpoof = $browser->withIp('198.51.100.7', 1234)
            ->withHeader('X-Request-Id', 'req-42')
            ->withHeader('X-Forwarded-For', '203.0.113.7:54321')
            ->postJson('/admin/_test_hook/whoami')
            ->assertOk();
        $this->assertSame($wantDirect, $resSpoof->json('notification.title'));

        // 2. Trusted proxy 10.0.0.0/8 resolves forwarded client IP and attached source port (never proxy port).
        $this->bootHookApp(null, 'array', ['10.0.0.0/8']);
        $admin2 = $this->createUser('admin@example.vn');
        $id2 = (string) $admin2->getKey();
        $proxied = $this->newBrowser();
        $proxied->postJson('/admin/_login', self::loginBody('admin@example.vn'))->assertNoContent();

        foreach ([
            ['10.0.0.1', '198.51.100.9, 203.0.113.7:54321', "[admin|{$id2}|Chủ cửa hàng|203.0.113.7|54321|req-42]"],
            ['10.0.0.1', '203.0.113.7', "[admin|{$id2}|Chủ cửa hàng|203.0.113.7|-|req-42]"],
            ['198.51.100.50', '203.0.113.7:54321', "[admin|{$id2}|Chủ cửa hàng|198.51.100.50|1234|req-42]"],
        ] as [$peerIp, $xff, $want]) {
            $got = $proxied->withIp($peerIp, 1234)
                ->withHeader('X-Request-Id', 'req-42')
                ->withHeader('X-Forwarded-For', $xff)
                ->postJson('/admin/_test_hook/whoami')
                ->assertOk()
                ->json('notification.title');
            $this->assertSame($want, $got);
        }

        // 3. Create, Update and Delete Resource hooks read RequestContext::current().
        $seen = "[admin|{$id2}|Chủ cửa hàng|203.0.113.7|54321|req-7]";
        $hookClient = $proxied->withIp('10.0.0.1', 1234)
            ->withHeader('X-Forwarded-For', '203.0.113.7:54321')
            ->withHeader('X-Request-Id', 'req-7');

        $created = $hookClient->postJson('/admin/_test_hook/records', ['name' => 'Bánh mì'])->assertStatus(201);
        JsonSchema::assert('Saved', (string) $created->getContent());
        $savedKey = (string) $created->json('key');
        $record = HookCategoryModel::query()->findOrFail($savedKey);
        $this->assertSame('Bánh mì '.$seen, $record->getAttribute('name'));

        $updated = $hookClient->patchJson("/admin/_test_hook/records/{$savedKey}", ['name' => 'Bánh ngọt'])->assertOk();
        JsonSchema::assert('Saved', (string) $updated->getContent());
        $record->refresh();
        $this->assertSame('Bánh ngọt '.$seen, $record->getAttribute('name'));

        $hookClient->deleteJson("/admin/_test_hook/records/{$savedKey}")->assertNoContent();
        $left = HookCategoryModel::query()->get();
        $this->assertCount(1, $left);
        $this->assertSame("deleted {$savedKey} {$seen}", $left[0]->getAttribute('name'));
    }
}

final class HookCategoryModel extends Model
{
    protected $table = 'hook_categories';

    protected $guarded = [];
}

final class HookAllowAdminPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function view(Authenticatable $user, HookCategoryModel $record): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function create(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function update(Authenticatable $user, HookCategoryModel $record): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function delete(Authenticatable $user, HookCategoryModel $record): bool
    {
        return (bool) ($user->is_admin ?? false);
    }
}

final class HookAuditedResource extends Resource
{
    protected static string $model = HookCategoryModel::class;

    protected static ?string $slug = 'audited';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'mục';

    protected static string $pluralLabel = 'Mục';

    public static function query(Authenticatable $user): Builder
    {
        return HookCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        $verifyAndFail = Action::make('verify-and-fail', 'Xác thực rồi lỗi')
            ->fields([TextInput::make('code')->label('Mã xác thực')])
            ->canRun(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
            ->handle(static function (ActionContext $ctx, Model $record, array $data): ActionOutcome {
                $result = Tinoleaf::verifyTotp($ctx->user, (string) ($data['code'] ?? ''));
                if ($result !== TotpResult::Verified) {
                    throw ValidationException::withMessages(['code' => [$result->value]]);
                }

                return ActionOutcome::success('ok');
            });

        return $table->column(TextColumn::make('name'))->action($verifyAndFail)->editAction()->deleteAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->required());
    }

    /** @param  array<string, mixed>  $data */
    public static function createRecord(array $data, Authenticatable $user): Model
    {
        $data['name'] = ((string) ($data['name'] ?? '')).' '.HostHooksHttpTest::hookSeen();

        return parent::createRecord($data, $user);
    }

    /** @param  array<string, mixed>  $data */
    public static function updateRecord(Model $record, array $data, Authenticatable $user): Model
    {
        $data['name'] = ((string) ($data['name'] ?? '')).' '.HostHooksHttpTest::hookSeen();

        return parent::updateRecord($record, $data, $user);
    }

    public static function deleteRecord(Model $record, Authenticatable $user): void
    {
        HookCategoryModel::query()->create([
            'name' => sprintf('deleted %s %s', (string) $record->getKey(), HostHooksHttpTest::hookSeen()),
        ]);
        parent::deleteRecord($record, $user);
    }
}

final class HookSecondaryItemModel extends Model
{
    protected $connection = 'hook_secondary';

    protected $table = 'hook_sec_items';

    protected $guarded = [];
}

final class HookSecondaryAllowAdminPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false);
    }
}

final class HookSecondaryAuditedResource extends Resource
{
    protected static string $model = HookSecondaryItemModel::class;

    protected static ?string $slug = 'sec-audited';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'mục phụ';

    protected static string $pluralLabel = 'Mục phụ';

    public static function query(Authenticatable $user): Builder
    {
        return HookSecondaryItemModel::query();
    }

    public static function table(Table $table): Table
    {
        $verifyAndFail = Action::make('verify-and-fail', 'Xác thực rồi lỗi')
            ->fields([TextInput::make('code')->label('Mã xác thực')])
            ->canRun(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
            ->handle(static function (ActionContext $ctx, Model $record, array $data): ActionOutcome {
                $result = Tinoleaf::verifyTotp($ctx->user, (string) ($data['code'] ?? ''));
                if ($result !== TotpResult::Verified) {
                    throw ValidationException::withMessages(['code' => [$result->value]]);
                }

                return ActionOutcome::success('ok');
            });

        return $table->column(TextColumn::make('name'))->action($verifyAndFail);
    }
}
