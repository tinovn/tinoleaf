<?php

declare(strict_types=1);

namespace Tinoleaf\Auth;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use JsonException;
use RuntimeException;
use stdClass;
use Tinoleaf\Contracts\TotpSecretCipher;
use Tinoleaf\Database\TinoleafMigrations;
use Tinoleaf\TinoleafManager;

/**
 * Persistence and cipher management for `tinoleaf_two_factor`:
 * - Seals secrets via `TotpSecretCipher` (refusing empty/unencrypted output, never falling back to `APP_KEY`)
 *   or via `Crypt` (`APP_KEY`) when no custom cipher is registered.
 * - Requires decrypted secrets to decode to >= 16 bytes (128 bits) of Base32.
 * - Consumes TOTP time steps once via conditional `WHERE last_step < ?` updates.
 * - Consumes single-use Crockford recovery codes via conditional `WHERE recovery_codes = ?` updates.
 */
final class TwoFactorManager
{
    public const string TABLE = TinoleafMigrations::TWO_FACTOR_TABLE;

    private static ?TotpSecretCipher $registeredCipher = null;

    public function __construct(
        private readonly ?TotpSecretCipher $cipher = null,
        private readonly ?string $connection = null,
    ) {}

    public static function useCipher(?TotpSecretCipher $cipher): void
    {
        self::$registeredCipher = $cipher;
    }

    public static function registeredCipher(): ?TotpSecretCipher
    {
        if (function_exists('app') && app()->bound(TinoleafManager::class)) {
            $containerCipher = app(TinoleafManager::class)->totpCipher();
            if ($containerCipher !== null) {
                return $containerCipher;
            }
        }

        return self::$registeredCipher;
    }

    public static function usingRegisteredCipher(?string $connection = null): self
    {
        return new self(self::registeredCipher(), $connection);
    }

    public static function sealSecret(?TotpSecretCipher $cipher, string $userId, string $secret): string
    {
        $decoded = Totp::base32Decode($secret);
        if ($decoded === null || strlen($decoded) < Totp::MIN_SECRET_BYTES) {
            throw new RuntimeException('Tinoleaf: TOTP secret must be valid Base32 of at least 128 bits.');
        }

        if ($cipher === null) {
            return Crypt::encryptString($secret);
        }

        $stored = $cipher->encrypt($userId, $secret);
        if ($stored === '' || str_contains($stored, $secret)) {
            throw new RuntimeException(
                'Tinoleaf: the TOTP secret cipher returned the secret unencrypted; nothing was stored.',
            );
        }

        return $stored;
    }

    public static function openSecret(?TotpSecretCipher $cipher, string $userId, string $stored): string
    {
        $secret = $cipher === null
            ? Crypt::decryptString($stored)
            : $cipher->decrypt($userId, $stored);

        $decoded = Totp::base32Decode($secret);
        if ($decoded === null || strlen($decoded) < Totp::MIN_SECRET_BYTES) {
            throw new RuntimeException(
                'Tinoleaf: the stored TOTP secret did not decrypt to a base32 secret of at least 128 bits.',
            );
        }

        return $secret;
    }

    public function findRow(string $userId): ?stdClass
    {
        return $this->table()->where('user_id', '=', $userId)->first();
    }

    public function findEnabledRow(string $userId): ?stdClass
    {
        $row = $this->findRow($userId);

        return ($row !== null && $row->confirmed_at !== null) ? $row : null;
    }

    public function isEnabled(string $userId): bool
    {
        return $this->findEnabledRow($userId) !== null;
    }

    /**
     * Generates and stores a new unconfirmed TOTP secret for `$userId`, replacing any prior row.
     * Seals the secret before touching the database so a cipher failure leaves existing state intact.
     */
    public function startSetup(string $userId): string
    {
        $secret = Totp::generateSecret();
        $encrypted = self::sealSecret($this->cipher, $userId, $secret);
        $now = CarbonImmutable::now();

        $db = $this->connection !== null ? DB::connection($this->connection) : DB::connection();
        $db->transaction(function () use ($userId, $encrypted, $now): void {
            $this->remove($userId);
            $this->table()->insert([
                'user_id' => $userId,
                'secret' => $encrypted,
                'recovery_codes' => null,
                'last_step' => 0,
                'confirmed_at' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        });

        return $secret;
    }

    public function remove(string $userId): int
    {
        return $this->table()->where('user_id', '=', $userId)->delete();
    }

    public function matchingStep(stdClass $row, string $code, ?int $nowStep = null): int
    {
        $secret = self::openSecret($this->cipher, (string) $row->user_id, (string) $row->secret);

        return Totp::matchingStep($secret, $code, $nowStep ?? Totp::nowStep(), (int) $row->last_step);
    }

    /**
     * Atomically marks `$step` as used (and sets `confirmed_at` if not yet confirmed) only when `last_step < $step`.
     */
    public function useStep(stdClass $row, int $step): bool
    {
        $now = CarbonImmutable::now();
        $values = [
            'last_step' => $step,
            'updated_at' => $now,
        ];
        if ($row->confirmed_at === null) {
            $values['confirmed_at'] = $now;
        }

        $taken = $this->table()
            ->where('id', '=', $row->id)
            ->where('last_step', '<', $step)
            ->update($values);

        return $taken === 1;
    }

    public function verifyAndConsumeTotp(stdClass $row, string $code, ?int $nowStep = null): ?int
    {
        $step = $this->matchingStep($row, $code, $nowStep);
        if ($step === 0) {
            return null;
        }

        return $this->useStep($row, $step) ? $step : null;
    }

    /**
     * Re-applies `last_step = $step` after a request finishes in case an enclosing transaction rolled back.
     */
    public function keepStepUsed(string $userId, int $step): void
    {
        $this->table()
            ->where('user_id', '=', $userId)
            ->where('last_step', '<', $step)
            ->update([
                'last_step' => $step,
                'updated_at' => CarbonImmutable::now(),
            ]);
    }

    /**
     * Generates 8 fresh recovery codes, stores only their password hashes, and returns the plaintext codes once.
     *
     * @return list<string>
     */
    public function generateRecoveryCodes(stdClass $row): array
    {
        $codes = [];
        $hashes = [];
        for ($i = 0; $i < Totp::RECOVERY_CODE_COUNT; $i++) {
            $code = Totp::generateRecoveryCode();
            $codes[] = $code;
            $hashes[] = Hash::make($code);
        }

        $encoded = json_encode($hashes, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $this->table()
            ->where('id', '=', $row->id)
            ->update([
                'recovery_codes' => $encoded,
                'updated_at' => CarbonImmutable::now(),
            ]);

        return $codes;
    }

    public function recoveryCodesLeft(stdClass $row): int
    {
        if (! isset($row->recovery_codes) || $row->recovery_codes === '') {
            return 0;
        }

        return count($this->decodeHashes((string) $row->recovery_codes));
    }

    /**
     * Checks and consumes one recovery code atomically via `WHERE id = ? AND recovery_codes = ?`.
     */
    public function useRecoveryCode(stdClass $row, string $code): bool
    {
        if (! isset($row->recovery_codes) || $row->recovery_codes === '') {
            return false;
        }

        $rawJson = (string) $row->recovery_codes;
        $hashes = $this->decodeHashes($rawJson);
        $typed = Totp::normalizeRecoveryCode($code);

        foreach ($hashes as $index => $storedHash) {
            if (! Hash::check($typed, $storedHash)) {
                continue;
            }

            array_splice($hashes, $index, 1);
            $leftJson = json_encode($hashes, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);

            $taken = $this->table()
                ->where('id', '=', $row->id)
                ->where('recovery_codes', '=', $rawJson)
                ->update([
                    'recovery_codes' => $leftJson,
                    'updated_at' => CarbonImmutable::now(),
                ]);

            return $taken === 1;
        }

        return false;
    }

    /** @return list<string> */
    private function decodeHashes(string $rawJson): array
    {
        try {
            $decoded = json_decode($rawJson, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException $e) {
            throw new RuntimeException('Tinoleaf: invalid recovery_codes JSON.', 0, $e);
        }

        if (! is_array($decoded)) {
            throw new RuntimeException('Tinoleaf: recovery_codes must be a JSON list.');
        }

        $out = [];
        foreach ($decoded as $item) {
            if (is_string($item)) {
                $out[] = $item;
            }
        }

        return $out;
    }

    private function table(): Builder
    {
        return $this->connection !== null
            ? DB::connection($this->connection)->table(self::TABLE)
            : DB::table(self::TABLE);
    }
}
