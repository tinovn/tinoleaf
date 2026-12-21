<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth;

use Illuminate\Cache\RateLimiter;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Auth\LoginRateLimiter;
use Tinoleaf\Tests\TestCase;

/**
 * Ports `go/http_auth_internal_test.go` and the counter rules of `go/auth_test.go`:
 * NFKD + mark stripping + Vietnamese fold, IPv6 `/64` + IPv4-mapped unmapping, and atomic 3-tier counters.
 */
final class LoginRateLimiterTest extends TestCase
{
    public function test_spellings_of_one_email_give_one_rate_key(): void
    {
        $spellings = [
            'admin@tino.vn',
            'ADMIN@TINO.VN',
            'ádmin@tino.vn',
            "a\u{0301}dmin@tino.vn",
            'ａｄｍｉｎ@tino.vn',
            'ẠDMIN@tino.vn',
        ];

        foreach ($spellings as $email) {
            $this->assertSame('admin@tino.vn', LoginRateLimiter::accountKey($email), "Failed for {$email}");
        }

        $this->assertSame('dat@x.vn', LoginRateLimiter::accountKey('đạt@x.vn'));
        $this->assertNotSame(LoginRateLimiter::accountKey('admin2@tino.vn'), LoginRateLimiter::accountKey('admin@tino.vn'));
    }

    public function test_ip_key_groups_ipv6_by_64_and_unmaps_ipv4_mapped_addresses(): void
    {
        $this->assertSame('203.0.113.7', LoginRateLimiter::ipKey('203.0.113.7'));
        $this->assertSame('203.0.113.7', LoginRateLimiter::ipKey('::ffff:203.0.113.7'));
        $this->assertNotSame(
            LoginRateLimiter::ipKey('::ffff:203.0.113.7'),
            LoginRateLimiter::ipKey('::ffff:198.51.100.9'),
        );

        $this->assertSame('2001:db8:1:2::/64', LoginRateLimiter::ipKey('2001:db8:1:2::1'));
        $this->assertSame('2001:db8:1:2::/64', LoginRateLimiter::ipKey('2001:0db8:0001:0002:ffff::1'));
        $this->assertSame('2001:db8:1:3::/64', LoginRateLimiter::ipKey('2001:db8:1:3::1'));
    }

    public function test_three_tier_login_counters_enforce_account_ip_and_global_ceilings(): void
    {
        Schema::dropIfExists('cache');
        Schema::create('cache', static function (Blueprint $table): void {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->integer('expiration')->index();
        });

        $limiter = new LoginRateLimiter(new RateLimiter(Cache::store('database')));

        // 1) Account + IP: 5 attempts across Visually/Collation-equivalent spellings share one bucket.
        $variants = ['ADMIN@EXAMPLE.VN', 'ádmin@example.vn', "a\u{0301}dmin@example.vn", 'ａｄｍｉｎ@example.vn', 'Ạdmin@example.vn'];
        foreach ($variants as $variant) {
            $this->assertNull($limiter->attemptLogin('admin', $variant, '203.0.113.7'));
        }
        $retryAfter = $limiter->attemptLogin('admin', 'admin@example.vn', '203.0.113.7');
        $this->assertIsInt($retryAfter);
        $this->assertGreaterThanOrEqual(1, $retryAfter);

        // Another IP is not locked out by the first IP's 5 failures.
        $this->assertNull($limiter->attemptLogin('admin', 'admin@example.vn', '198.51.100.9'));

        // Clearing account counters resets account+IP and global account, while keeping the IP counter.
        $limiter->clearLoginAccount('admin', 'admin@example.vn', '203.0.113.7');
        $this->assertNull($limiter->attemptLogin('admin', 'admin@example.vn', '203.0.113.7'));

        // 2) IP ceiling: 20 attempts in 15 minutes across an IPv6 /64 over distinct accounts.
        for ($i = 0; $i < 20; $i++) {
            $ip = sprintf('2001:db8:1:2::%x', $i + 1);
            $this->assertNull($limiter->attemptLogin('admin', "u{$i}@example.vn", $ip));
        }
        $this->assertNotNull($limiter->attemptLogin('admin', 'other@example.vn', '2001:db8:1:2:ffff::1'));
        $this->assertNull($limiter->attemptLogin('admin', 'other@example.vn', '2001:db8:1:3::1'));

        // 3) Global account ceiling: 50 attempts in an hour spread across 50 distinct IPs.
        for ($i = 0; $i < 50; $i++) {
            $this->assertNull($limiter->attemptLogin('admin', 'target@example.vn', '10.0.0.'.($i + 1)));
        }
        $this->assertNotNull($limiter->attemptLogin('admin', 'target@example.vn', '192.0.2.1'));
    }

    public function test_two_factor_and_profile_counters_limit_at_five_attempts(): void
    {
        $limiter = new LoginRateLimiter(new RateLimiter(Cache::store('array')));

        for ($i = 0; $i < 5; $i++) {
            $this->assertNull($limiter->attemptTwoFactor('admin', '42', '203.0.113.10'));
        }
        $this->assertNotNull($limiter->attemptTwoFactor('admin', '42', '198.51.100.20'));
        $limiter->clearTwoFactorAccount('admin', '42');
        $this->assertNull($limiter->attemptTwoFactor('admin', '42', '198.51.100.20'));

        for ($i = 0; $i < 5; $i++) {
            $this->assertNull($limiter->attemptCurrentPassword('admin', '42'));
            $this->assertNull($limiter->attemptTwoFactorConfirm('admin', '42'));
        }
        $this->assertNotNull($limiter->attemptCurrentPassword('admin', '42'));
        $this->assertNotNull($limiter->attemptTwoFactorConfirm('admin', '42'));

        $limiter->clearCurrentPassword('admin', '42');
        $limiter->clearTwoFactorConfirm('admin', '42');
        $this->assertNull($limiter->attemptCurrentPassword('admin', '42'));
        $this->assertNull($limiter->attemptTwoFactorConfirm('admin', '42'));
    }
}
