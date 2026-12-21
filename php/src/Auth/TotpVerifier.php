<?php

declare(strict_types=1);

namespace Tinoleaf\Auth;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Throwable;
use Tinoleaf\RequestContext;

/**
 * Step-up TOTP verification (`Tinoleaf::verifyTotp`) inside an authenticated panel request.
 *
 * Shares rate limits (`tinoleaf:{panel}:2fa:{ip|account}:*`) and `last_step` replay protection with `_login/2fa`,
 * refuses execution outside a panel request, for another account, or inside a DB transaction when the default
 * cache store uses the `database` driver, and records consumed steps so `PanelAccess` can re-apply `keepStepUsed`
 * in `finally` if a handler transaction rolls back.
 */
final class TotpVerifier
{
    public const string USED_STEPS_ATTRIBUTE = 'tinoleaf.used_totp_steps';

    private readonly TwoFactorManager $twoFactor;

    private readonly LoginRateLimiter $rateLimiter;

    public function __construct(
        ?TwoFactorManager $twoFactor = null,
        ?LoginRateLimiter $rateLimiter = null,
        private readonly ?string $connection = null,
    ) {
        $this->twoFactor = $twoFactor ?? TwoFactorManager::usingRegisteredCipher($this->connection);
        $this->rateLimiter = $rateLimiter ?? new LoginRateLimiter;
    }

    public function verify(Authenticatable $user, string $code, ?int $nowStep = null): TotpResult
    {
        $context = RequestContext::current();
        if ($context === null) {
            throw new RuntimeException(
                'Tinoleaf: verifyTotp works only while a panel handles a request, such as in a custom action handler.',
            );
        }

        $rawId = $user->getAuthIdentifier();
        $userId = is_int($rawId) || is_string($rawId) ? (string) $rawId : '';
        if ($userId === '') {
            throw new RuntimeException('Tinoleaf: verifyTotp needs a user.');
        }
        if ($userId !== $context->userId) {
            throw new RuntimeException(
                'Tinoleaf: verifyTotp checks only the signed-in user of the panel request, not another account.',
            );
        }

        if ($this->hasTransactionOnDatabaseCache()) {
            throw new RuntimeException(
                'Tinoleaf: verifyTotp cannot count codes in the database cache store inside a transaction '
                .'(a rollback would take the count back); set CACHE_STORE to redis, or array for a single process.',
            );
        }

        $row = $this->twoFactor->findEnabledRow($userId);
        if ($row === null) {
            return TotpResult::NotEnrolled;
        }

        $trimmed = trim($code);
        if ($trimmed === '') {
            return TotpResult::Invalid;
        }

        if ($this->rateLimiter->attemptTwoFactor($context->panelId, $userId, $context->ip) !== null) {
            return TotpResult::Locked;
        }

        $step = $this->twoFactor->verifyAndConsumeTotp($row, $trimmed, $nowStep);
        if ($step === null) {
            return TotpResult::Invalid;
        }

        self::recordUsedStep($userId, $step);
        $this->rateLimiter->clearTwoFactorAccount($context->panelId, $userId);

        return TotpResult::Verified;
    }

    public static function recordUsedStep(string $userId, int $step, ?Request $request = null): void
    {
        $target = $request ?? self::currentRequest();
        if ($target === null) {
            return;
        }

        /** @var list<array{user_id: string, step: int}> $steps */
        $steps = is_array($target->attributes->get(self::USED_STEPS_ATTRIBUTE))
            ? $target->attributes->get(self::USED_STEPS_ATTRIBUTE)
            : [];
        $steps[] = ['user_id' => $userId, 'step' => $step];
        $target->attributes->set(self::USED_STEPS_ATTRIBUTE, $steps);
    }

    /**
     * Drains recorded TOTP steps from `$request->attributes` and re-marks them used in `tinoleaf_two_factor`.
     */
    public function flushUsedSteps(?Request $request = null): void
    {
        $target = $request ?? self::currentRequest();
        if ($target === null) {
            return;
        }

        $raw = $target->attributes->get(self::USED_STEPS_ATTRIBUTE);
        $target->attributes->remove(self::USED_STEPS_ATTRIBUTE);
        if (! is_array($raw)) {
            return;
        }

        foreach ($raw as $entry) {
            if (! is_array($entry) || ! isset($entry['user_id'], $entry['step'])) {
                continue;
            }
            if (! is_string($entry['user_id']) || ! is_int($entry['step'])) {
                continue;
            }
            try {
                $this->twoFactor->keepStepUsed($entry['user_id'], $entry['step']);
            } catch (Throwable $e) {
                report($e);
            }
        }
    }

    private function hasTransactionOnDatabaseCache(): bool
    {
        $databaseConnections = LimiterCacheStore::databaseConnections();
        if ($databaseConnections === []) {
            return false;
        }

        if ($this->inTransaction()) {
            return true;
        }

        foreach ($databaseConnections as $connectionName) {
            if (DB::connection($connectionName)->transactionLevel() > 0) {
                return true;
            }
        }

        return false;
    }

    private function inTransaction(): bool
    {
        $db = $this->connection !== null ? DB::connection($this->connection) : DB::connection();

        return $db->transactionLevel() > 0 || DB::transactionLevel() > 0;
    }

    private static function currentRequest(): ?Request
    {
        if (! function_exists('app') || ! app()->bound('request')) {
            return null;
        }

        return app('request');
    }
}
