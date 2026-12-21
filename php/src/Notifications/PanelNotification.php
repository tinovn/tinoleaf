<?php

declare(strict_types=1);

namespace Tinoleaf\Notifications;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Support\UrlRule;

/** Persistent notification sent to one user's inbox inside a panel (`tinoleaf_notifications`). */
final class PanelNotification
{
    public const string TABLE = 'tinoleaf_notifications';

    private ?string $body = null;

    private ?string $href = null;

    private function __construct(
        private readonly NotificationStatus $status,
        private readonly string $title,
    ) {}

    public static function make(NotificationStatus $status, string $title): self
    {
        return new self($status, $title);
    }

    public function body(string $body): self
    {
        $this->body = $body;

        return $this;
    }

    public function href(string $internalPath): self
    {
        $this->href = $internalPath;

        return $this;
    }

    public function getStatus(): NotificationStatus
    {
        return $this->status;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function getBody(): ?string
    {
        return $this->body;
    }

    public function getHref(): ?string
    {
        return $this->href;
    }

    /**
     * Persists this notification into `tinoleaf_notifications` for $recipient inside $panelId.
     * Rejects an empty title, empty panel/recipient id, or unsafe href before writing anything.
     */
    public function send(string $panelId, Authenticatable $recipient, ?string $connection = null): void
    {
        if (trim($this->title) === '') {
            throw new InvalidArgumentException('Tinoleaf: a panel notification needs a title.');
        }
        if (trim($panelId) === '') {
            throw new InvalidArgumentException('Tinoleaf: a panel notification needs a panel id.');
        }
        if ($this->href !== null && $this->href !== '' && ! UrlRule::isSafeRelative($this->href)) {
            throw new InvalidArgumentException(
                "Tinoleaf: a panel notification's href `{$this->href}` must be a path inside the app, such as `/admin/orders/1`.",
            );
        }

        $rawId = $recipient->getAuthIdentifier();
        $recipientId = is_int($rawId) || is_string($rawId) ? (string) $rawId : '';
        if ($recipientId === '') {
            throw new InvalidArgumentException('Tinoleaf: a panel notification recipient needs a valid identifier.');
        }

        $now = CarbonImmutable::now();
        $table = $connection !== null
            ? DB::connection($connection)->table(self::TABLE)
            : DB::table(self::TABLE);

        $table->insert([
            'panel_id' => $panelId,
            'recipient_id' => $recipientId,
            'status' => $this->status->value,
            'title' => $this->title,
            'body' => ($this->body !== null && $this->body !== '') ? $this->body : null,
            'href' => ($this->href !== null && $this->href !== '') ? $this->href : null,
            'read_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }
}
