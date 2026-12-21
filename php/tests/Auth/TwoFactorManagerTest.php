<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth;

use Carbon\CarbonImmutable;
use Illuminate\Auth\GenericUser;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tinoleaf\Auth\Totp;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Contracts\TotpSecretCipher;
use Tinoleaf\Database\TinoleafMigrations;
use Tinoleaf\Notifications\PanelNotification;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Tests\TestCase;

/**
 * Ports library persistence & cipher tests from `go/two_factor_test.go` and `go/host_hooks_test.go`,
 * plus package migration verification for `tinoleaf_two_factor` and `tinoleaf_notifications`.
 */
final class TwoFactorManagerTest extends TestCase
{
    private const string TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

    protected function setUp(): void
    {
        parent::setUp();
        TwoFactorManager::useCipher(null);
        $this->runPackageMigrations();
    }

    protected function tearDown(): void
    {
        TwoFactorManager::useCipher(null);
        parent::tearDown();
    }

    private function runPackageMigrations(): void
    {
        TinoleafMigrations::dropTwoFactorTable();
        TinoleafMigrations::dropNotificationsTable();

        $dir = dirname(__DIR__, 2).'/database/migrations';
        foreach ([
            '0001_01_01_000001_create_tinoleaf_two_factor_table.php',
            '0001_01_01_000002_create_tinoleaf_notifications_table.php',
        ] as $file) {
            $migration = require $dir.'/'.$file;
            $migration->up();
        }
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
                    'hands-back-prefixed-secret' => 'plain:'.$secret,
                    'hands-back-empty' => '',
                    default => 'test-cipher:'.$userId.':'.strrev($secret),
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
                if ($this->mode === 'decrypts-to-short-secret') {
                    return Totp::base32Encode('short-10-b');
                }

                $prefix = 'test-cipher:'.$userId.':';
                if (! str_starts_with($stored, $prefix)) {
                    throw new RuntimeException('not sealed by this cipher for this user');
                }

                return strrev(substr($stored, strlen($prefix)));
            }
        };
    }

    public function test_package_migrations_create_and_drop_expected_tables_and_columns(): void
    {
        $this->assertTrue(Schema::hasTable(TinoleafMigrations::TWO_FACTOR_TABLE));
        $this->assertTrue(Schema::hasColumns(TinoleafMigrations::TWO_FACTOR_TABLE, [
            'id', 'user_id', 'secret', 'recovery_codes', 'last_step', 'confirmed_at', 'created_at', 'updated_at',
        ]));

        $this->assertTrue(Schema::hasTable(TinoleafMigrations::NOTIFICATIONS_TABLE));
        $this->assertTrue(Schema::hasColumns(TinoleafMigrations::NOTIFICATIONS_TABLE, [
            'id', 'panel_id', 'recipient_id', 'status', 'title', 'body', 'href', 'read_at', 'created_at', 'updated_at',
        ]));

        PanelNotification::make(NotificationStatus::Success, 'Đơn mới')
            ->body('190.000 đ')
            ->href('/admin/orders/1')
            ->send('admin', new GenericUser(['id' => 1]));
        $this->assertSame(1, DB::table(TinoleafMigrations::NOTIFICATIONS_TABLE)->count());

        TinoleafMigrations::dropTwoFactorTable();
        TinoleafMigrations::dropNotificationsTable();
        $this->assertFalse(Schema::hasTable(TinoleafMigrations::TWO_FACTOR_TABLE));
        $this->assertFalse(Schema::hasTable(TinoleafMigrations::NOTIFICATIONS_TABLE));
    }

    public function test_without_a_cipher_the_secret_is_encrypted_with_app_key_and_code_is_accepted_once(): void
    {
        $manager = new TwoFactorManager;
        $secret = $manager->startSetup('1');

        $this->assertFalse($manager->isEnabled('1'));
        $row = $manager->findRow('1');
        $this->assertNotNull($row);
        $this->assertSame($secret, Crypt::decryptString((string) $row->secret));

        $now = Totp::nowStep();
        $code = Totp::codeAt($secret, $now);
        $consumed = $manager->verifyAndConsumeTotp($row, $code, $now);
        $this->assertSame($now, $consumed);
        $this->assertTrue($manager->isEnabled('1'));

        // Replaying the same step is rejected; the next step passes.
        $reloaded = $manager->findEnabledRow('1');
        $this->assertNotNull($reloaded);
        $this->assertNull($manager->verifyAndConsumeTotp($reloaded, $code, $now));
        $this->assertSame($now + 1, $manager->verifyAndConsumeTotp($reloaded, Totp::codeAt($secret, $now + 1), $now + 1));
    }

    public function test_recovery_codes_are_hashed_and_consumed_once_in_any_case(): void
    {
        $manager = new TwoFactorManager;
        $secret = $manager->startSetup('7');
        $now = Totp::nowStep();
        $row = $manager->findRow('7');
        $this->assertNotNull($row);
        $this->assertSame($now, $manager->verifyAndConsumeTotp($row, Totp::codeAt($secret, $now), $now));

        $enabled = $manager->findEnabledRow('7');
        $this->assertNotNull($enabled);
        $codes = $manager->generateRecoveryCodes($enabled);
        $this->assertCount(8, $codes);

        $stored = $manager->findEnabledRow('7');
        $this->assertNotNull($stored);
        $this->assertSame(8, $manager->recoveryCodesLeft($stored));
        $this->assertStringNotContainsString($codes[0], (string) $stored->recovery_codes);

        $messyFirst = '  '.strtolower(str_replace('-', ' ', $codes[0])).'  ';
        $this->assertTrue($manager->useRecoveryCode($stored, $messyFirst));

        $afterOne = $manager->findEnabledRow('7');
        $this->assertNotNull($afterOne);
        $this->assertSame(7, $manager->recoveryCodesLeft($afterOne));
        $this->assertFalse($manager->useRecoveryCode($afterOne, $codes[0]));

        // Regenerating replaces all remaining recovery codes.
        $fresh = $manager->generateRecoveryCodes($afterOne);
        $afterRegen = $manager->findEnabledRow('7');
        $this->assertNotNull($afterRegen);
        $this->assertFalse($manager->useRecoveryCode($afterRegen, $codes[1]));
        $this->assertTrue($manager->useRecoveryCode($afterRegen, $fresh[0]));
    }

    public function test_the_cipher_seals_at_setup_and_never_falls_back_to_app_key(): void
    {
        $cipher = $this->makeCipher();
        TwoFactorManager::useCipher($cipher);
        $manager = TwoFactorManager::usingRegisteredCipher();

        $secret = $manager->startSetup('42');
        $row = $manager->findRow('42');
        $this->assertNotNull($row);
        $this->assertSame('test-cipher:42:'.strrev($secret), $row->secret);

        try {
            Crypt::decryptString((string) $row->secret);
            $this->fail('Expected DecryptException when opening custom cipher payload with APP_KEY');
        } catch (DecryptException) {
            // Expected: custom cipher ciphertext is not readable via APP_KEY.
        }

        $now = Totp::nowStep();
        $this->assertSame($now, $manager->verifyAndConsumeTotp($row, Totp::codeAt($secret, $now), $now));

        // A row previously encrypted under APP_KEY is rejected when a custom cipher is registered (no fallback).
        $nowTime = CarbonImmutable::now();
        DB::table(TwoFactorManager::TABLE)->insert([
            'user_id' => '99',
            'secret' => Crypt::encryptString(self::TOTP_SECRET),
            'recovery_codes' => null,
            'last_step' => 0,
            'confirmed_at' => $nowTime,
            'created_at' => $nowTime,
            'updated_at' => $nowTime,
        ]);
        $legacyRow = $manager->findEnabledRow('99');
        $this->assertNotNull($legacyRow);

        $this->expectException(RuntimeException::class);
        $manager->verifyAndConsumeTotp($legacyRow, Totp::codeAt(self::TOTP_SECRET, $now), $now);
    }

    public function test_failing_or_unencrypted_cipher_stores_nothing(): void
    {
        foreach (['fails-to-encrypt', 'hands-back-the-plain-secret', 'hands-back-prefixed-secret', 'hands-back-empty'] as $mode) {
            $manager = new TwoFactorManager($this->makeCipher($mode));
            try {
                $manager->startSetup('55');
                $this->fail("Expected exception for cipher mode {$mode}");
            } catch (RuntimeException) {
                $this->assertNull($manager->findRow('55'), "Cipher mode {$mode} must store nothing");
            }
        }
    }

    public function test_failing_or_empty_decrypt_throws_and_consumes_no_step(): void
    {
        $good = new TwoFactorManager($this->makeCipher());
        $secret = $good->startSetup('77');
        $unconfirmed = $good->findRow('77');
        $this->assertNotNull($unconfirmed);

        $now = Totp::nowStep();

        foreach (['fails-to-decrypt', 'decrypts-to-nothing', 'decrypts-to-short-secret'] as $mode) {
            $broken = new TwoFactorManager($this->makeCipher($mode));
            $codeToTry = $mode === 'decrypts-to-nothing'
                ? Totp::codeAt('', $now)
                : Totp::codeAt($secret, $now);

            try {
                $broken->verifyAndConsumeTotp($unconfirmed, $codeToTry, $now);
                $this->fail("Expected RuntimeException for decrypt mode {$mode}");
            } catch (RuntimeException) {
                $after = $good->findRow('77');
                $this->assertNotNull($after);
                $this->assertSame(0, (int) $after->last_step);
                $this->assertNull($after->confirmed_at);
            }
        }
    }
}
