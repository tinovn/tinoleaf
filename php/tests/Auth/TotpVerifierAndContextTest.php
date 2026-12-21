<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth;

use Carbon\CarbonImmutable;
use Illuminate\Auth\GenericUser;
use Illuminate\Cache\RateLimiter;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tinoleaf\Auth\LoginRateLimiter;
use Tinoleaf\Auth\Totp;
use Tinoleaf\Auth\TotpResult;
use Tinoleaf\Auth\TotpVerifier;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Auth\UserAgentFormatter;
use Tinoleaf\Database\TinoleafMigrations;
use Tinoleaf\Profile;
use Tinoleaf\RequestContext;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tests\TestCase;

/**
 * Ports `go/request_context_internal_test.go`, `UserAgentFormatter` / `sessionDigest` / `Profile` rules,
 * and `TotpVerifier` step-up invariants from `go/host_hooks_test.go` (including rollback replay protection).
 */
final class TotpVerifierAndContextTest extends TestCase
{
    private const string TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

    protected function setUp(): void
    {
        parent::setUp();
        TwoFactorManager::useCipher(null);
        TinoleafMigrations::dropTwoFactorTable();
        TinoleafMigrations::createTwoFactorTable();
    }

    protected function tearDown(): void
    {
        TwoFactorManager::useCipher(null);
        parent::tearDown();
    }

    private function enrollUser(string $userId): void
    {
        $now = CarbonImmutable::now();
        DB::table(TwoFactorManager::TABLE)->insert([
            'user_id' => $userId,
            'secret' => Crypt::encryptString(self::TOTP_SECRET),
            'recovery_codes' => null,
            'last_step' => 0,
            'confirmed_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function bindPanelRequest(string $panelId, string $userId, string $ip = '203.0.113.7'): Request
    {
        $request = Request::create('/admin/_action/audited/step-up', 'POST', [], [], [], [
            'REMOTE_ADDR' => $ip,
            'REMOTE_PORT' => 54321,
            'HTTP_X_REQUEST_ID' => 'req-42',
        ]);
        $this->app->instance('request', $request);

        $context = RequestContext::fromHttpRequest($request, $panelId, $userId, 'Chủ cửa hàng');
        RequestContext::attach($request, $context);

        return $request;
    }

    /**
     * Ports all 16 cases of `TestPortOf` in `go/request_context_internal_test.go`.
     */
    public function test_port_of_matches_all_sixteen_go_cases(): void
    {
        $cases = [
            ['a direct client has the connection port', '203.0.113.7:54321', '203.0.113.7', [], 54321],
            ['an IPv4 client seen by a server on ::', '[::ffff:203.0.113.7]:54321', '203.0.113.7', [], 54321],
            ['forwarded headers do not change a direct client', '203.0.113.7:54321', '203.0.113.7', ['198.51.100.9:1111'], 54321],
            ['the port comes with the client entry', '10.0.0.1:40000', '203.0.113.7', ['203.0.113.7:54321'], 54321],
            ['the nearest entry naming the client', '10.0.0.1:40000', '203.0.113.7', ['198.51.100.9:1111, 203.0.113.7:54321, 10.0.0.2:5000'], 54321],
            ['an IPv6 client entry', '10.0.0.1:40000', '2001:db8::1', ['[2001:db8::1]:443'], 443],
            ['an IPv4 client written as IPv6', '10.0.0.1:40000', '203.0.113.7', ['::ffff:203.0.113.7'], null],
            ['several header lines', '10.0.0.1:40000', '203.0.113.7', ['198.51.100.9', '203.0.113.7:2000'], 2000],
            ['no port written: never the proxy\'s', '10.0.0.1:40000', '203.0.113.7', ['203.0.113.7'], null],
            ['a bracketed address without a port', '10.0.0.1:40000', '203.0.113.7', ['[2001:db8::1]', '203.0.113.7'], null],
            ['junk is skipped', '10.0.0.1:40000', '203.0.113.7', ['junk, 203.0.113.7'], null],
            ['a bracketed IPv4 address with a port', '10.0.0.1:40000', '203.0.113.7', ['[203.0.113.7]:80'], 80],
            ['a port that is not a number is no port', '10.0.0.1:40000', '203.0.113.7', ['198.51.100.9:7, 203.0.113.7:abc'], null],
            ['no X-Forwarded-For', '10.0.0.1:40000', '203.0.113.7', [], null],
            ['port 0 is no port', '127.0.0.1:0', '127.0.0.1', [], null],
            ['an unknown peer', '@', '127.0.0.1', [], null],
        ];

        foreach ($cases as [$name, $peer, $client, $forwardedFor, $want]) {
            $this->assertSame($want, RequestContext::portOf($peer, $client, $forwardedFor), $name);
        }
    }

    public function test_request_context_lifecycle_and_outside_panel_rejection(): void
    {
        $this->enrollUser('1');
        $user = new GenericUser(['id' => 1]);
        $verifier = new TotpVerifier;

        $this->assertNull(RequestContext::current());

        try {
            $verifier->verify($user, Totp::codeAt(self::TOTP_SECRET, Totp::nowStep()));
            $this->fail('Expected RuntimeException outside a panel request');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('works only while a panel handles a request', $e->getMessage());
        }

        $request = $this->bindPanelRequest('admin', '1');
        $current = RequestContext::current();
        $this->assertNotNull($current);
        $this->assertSame('admin', $current->panelId);
        $this->assertSame('1', $current->userId);
        $this->assertSame('Chủ cửa hàng', $current->userRoles);
        $this->assertSame('203.0.113.7', $current->ip);
        $this->assertSame(54321, $current->port);
        $this->assertSame('req-42', $current->requestId);

        RequestContext::detach($request);
        $this->assertNull(RequestContext::current());
    }

    public function test_step_up_accepts_right_code_once_refuses_other_user_and_shares_counters(): void
    {
        $this->enrollUser('1');
        $this->enrollUser('2');
        $admin = new GenericUser(['id' => 1]);
        $other = new GenericUser(['id' => 2]);
        $unenrolled = new GenericUser(['id' => 3]);

        $rateLimiter = new LoginRateLimiter(new RateLimiter(Cache::store('array')));
        $manager = new TwoFactorManager;
        $verifier = new TotpVerifier($manager, $rateLimiter);

        // Unenrolled user returns NotEnrolled.
        $reqUnenrolled = $this->bindPanelRequest('admin', '3');
        $this->assertSame(TotpResult::NotEnrolled, $verifier->verify($unenrolled, '123456'));
        RequestContext::detach($reqUnenrolled);

        $request = $this->bindPanelRequest('admin', '1', '198.51.100.1');
        $now = Totp::nowStep();

        // Refuses another account than the signed-in user.
        try {
            $verifier->verify($other, Totp::codeAt(self::TOTP_SECRET, $now), $now);
            $this->fail('Expected RuntimeException when verifying another account');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('not another account', $e->getMessage());
        }
        $this->assertSame(0, (int) $manager->findEnabledRow('2')?->last_step);

        // Valid code once, replay rejected, empty rejected, recovery code rejected, next step accepted.
        $this->assertSame(TotpResult::Verified, $verifier->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now), $now));
        $this->assertSame(TotpResult::Invalid, $verifier->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now), $now));
        $this->assertSame(TotpResult::Invalid, $verifier->verify($admin, '', $now));
        $this->assertSame(TotpResult::Invalid, $verifier->verify($admin, '7K3QD-M9XAB', $now));
        $this->assertSame(TotpResult::Verified, $verifier->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now + 1), $now + 1));
        RequestContext::detach($request);
    }

    public function test_wrong_codes_at_step_up_lock_sign_in_and_vice_versa(): void
    {
        $this->enrollUser('1');
        $admin = new GenericUser(['id' => 1]);
        $rateLimiter = new LoginRateLimiter(new RateLimiter(Cache::store('array')));
        $verifier = new TotpVerifier(new TwoFactorManager, $rateLimiter);

        $request = $this->bindPanelRequest('admin', '1', '198.51.100.1');
        $now = Totp::nowStep();

        $window = [];
        for ($d = -2; $d <= 2; $d++) {
            $window[] = Totp::codeAt(self::TOTP_SECRET, $now + $d);
        }

        $tried = 0;
        for ($n = 0; $tried < 5; $n++) {
            $wrong = sprintf('%06d', $n);
            if (in_array($wrong, $window, true)) {
                continue;
            }
            $this->assertSame(TotpResult::Invalid, $verifier->verify($admin, $wrong, $now));
            $tried++;
        }

        // 6th attempt at step-up is locked, and the shared account counter also locks `_login/2fa` from another IP.
        $this->assertSame(TotpResult::Locked, $verifier->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now), $now));
        $this->assertNotNull($rateLimiter->attemptTwoFactor('admin', '1', '192.0.2.99'));
        RequestContext::detach($request);
    }

    public function test_step_up_refuses_database_cache_inside_transaction_and_preserves_step_on_rollback(): void
    {
        Schema::dropIfExists('cache');
        Schema::create('cache', static function (Blueprint $table): void {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->integer('expiration')->index();
        });

        $this->enrollUser('1');
        $admin = new GenericUser(['id' => 1]);
        $request = $this->bindPanelRequest('admin', '1');
        $manager = new TwoFactorManager;
        $verifier = new TotpVerifier($manager);
        $now = Totp::nowStep();

        // 1) Refuses `database` cache store inside an open DB transaction.
        config()->set('cache.default', 'database');
        DB::beginTransaction();
        try {
            $verifier->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now), $now);
            $this->fail('Expected RuntimeException with database cache inside transaction');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('database cache store inside a transaction', $e->getMessage());
        } finally {
            DB::rollBack();
        }
        $this->assertSame(0, (int) $manager->findEnabledRow('1')?->last_step);

        // 2) With `array` cache store, if an action transaction rolls back after `Verified`,
        // `flushUsedSteps()` in `PanelAccess` finally re-marks `last_step` so replay is impossible.
        config()->set('cache.default', 'array');
        DB::beginTransaction();
        $result = $verifier->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now), $now);
        $this->assertSame(TotpResult::Verified, $result);
        DB::rollBack();

        // Right after rollback, before flushUsedSteps, DB rolled `last_step` back to 0:
        $this->assertSame(0, (int) $manager->findEnabledRow('1')?->last_step);

        // PanelAccess `finally` flushes used steps and detaches context:
        $verifier->flushUsedSteps($request);
        $this->assertSame($now, (int) $manager->findEnabledRow('1')?->last_step);
        $this->assertSame(TotpResult::Invalid, $verifier->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now), $now));
        RequestContext::detach($request);
    }

    public function test_step_up_honors_cache_limiter_failover_and_secondary_db_connection(): void
    {
        Schema::dropIfExists('cache');
        Schema::create('cache', static function (Blueprint $table): void {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->integer('expiration')->index();
        });

        config()->set('database.connections.secondary_sqlite', [
            'driver' => 'sqlite',
            'database' => ':memory:',
            'prefix' => '',
        ]);
        Schema::connection('secondary_sqlite')->create('cache', static function (Blueprint $table): void {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->integer('expiration')->index();
        });

        $this->enrollUser('1');
        $admin = new GenericUser(['id' => 1]);
        $request = $this->bindPanelRequest('admin', '1', '198.51.100.77');
        $now = Totp::nowStep();

        // 1) cache.default = file + cache.limiter = database inside default DB transaction -> refused.
        config()->set('cache.default', 'file');
        config()->set('cache.limiter', 'database');
        $this->app->forgetInstance(RateLimiter::class);

        DB::beginTransaction();
        try {
            (new TotpVerifier)->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now), $now);
            $this->fail('Expected RuntimeException when cache.limiter is database inside transaction');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('database cache store inside a transaction', $e->getMessage());
        } finally {
            DB::rollBack();
        }

        // 2) cache.default = file + cache.limiter = failover (with database child) inside transaction -> refused.
        config()->set('cache.limiter', 'failover_db');
        config()->set('cache.stores.failover_db', [
            'driver' => 'failover',
            'stores' => ['file', 'database'],
        ]);
        $this->app->forgetInstance(RateLimiter::class);

        DB::beginTransaction();
        try {
            (new TotpVerifier)->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now), $now);
            $this->fail('Expected RuntimeException when failover limiter includes database inside transaction');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('database cache store inside a transaction', $e->getMessage());
        } finally {
            DB::rollBack();
        }

        // 3) Secondary DB connection: default connection has NO transaction, secondary connection HAS a transaction,
        // and cache.limiter points to a database store on `secondary_sqlite` -> refused.
        config()->set('cache.limiter', 'sec_db_cache');
        config()->set('cache.stores.sec_db_cache', [
            'driver' => 'database',
            'connection' => 'secondary_sqlite',
            'table' => 'cache',
        ]);
        $this->app->forgetInstance(RateLimiter::class);

        $this->assertSame(0, DB::connection()->transactionLevel());
        DB::connection('secondary_sqlite')->beginTransaction();
        try {
            (new TotpVerifier)->verify($admin, Totp::codeAt(self::TOTP_SECRET, $now), $now);
            $this->fail('Expected RuntimeException when secondary cache DB connection is in transaction');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('database cache store inside a transaction', $e->getMessage());
        } finally {
            DB::connection('secondary_sqlite')->rollBack();
        }

        RequestContext::detach($request);
    }

    public function test_user_agent_formatter_session_digest_and_profile_builder(): void
    {
        $macChrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
        $iPhoneSafari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
        $winEdge = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0';

        $this->assertSame('Chrome trên macOS', UserAgentFormatter::format($macChrome, Locale::Vi));
        $this->assertSame('Chrome on macOS', UserAgentFormatter::format($macChrome, Locale::En));
        $this->assertSame('Safari trên iOS', UserAgentFormatter::format($iPhoneSafari, Locale::Vi));
        $this->assertSame('Edge trên Windows', UserAgentFormatter::format($winEdge, Locale::Vi));
        $this->assertSame('Trình duyệt không rõ trên Linux', UserAgentFormatter::format('curl/8.0 (Linux)', Locale::Vi));
        $this->assertSame('Unknown browser', UserAgentFormatter::format('', Locale::En));

        $digest = UserAgentFormatter::sessionDigest('app-secret-key', 'sess-123');
        $this->assertSame(32, strlen($digest));
        $this->assertNotSame($digest, UserAgentFormatter::sessionDigest('app-secret-key', 'sess-456'));
        $this->assertStringNotContainsString('sess-123', $digest);

        $profile = Profile::make()->passwordMinLength(14)->twoFactor('Tiệm bánh Lá')->sessions();
        $this->assertSame(14, $profile->getPasswordMinLength());
        $this->assertSame('Tiệm bánh Lá', $profile->getTwoFactorIssuer());
        $this->assertTrue($profile->hasTwoFactor());
        $this->assertTrue($profile->hasSessions());
    }
}
