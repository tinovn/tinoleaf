<?php

declare(strict_types=1);

namespace Tinoleaf\Actions;

use Tinoleaf\Schema\ActionResult;
use Tinoleaf\Schema\Notification;
use Tinoleaf\Schema\NotificationStatus;

/** Result returned by a custom action handler: toast notification, optional redirect, and optional form fill values. */
final class ActionOutcome
{
    private string $body = '';

    private string $redirect = '';

    /** @var array<string, mixed> */
    private array $fillForm = [];

    private function __construct(
        private readonly NotificationStatus $status,
        private readonly string $title,
    ) {}

    public static function success(string $title): self
    {
        return new self(NotificationStatus::Success, $title);
    }

    public static function warning(string $title): self
    {
        return new self(NotificationStatus::Warning, $title);
    }

    public static function danger(string $title): self
    {
        return new self(NotificationStatus::Danger, $title);
    }

    public static function info(string $title): self
    {
        return new self(NotificationStatus::Info, $title);
    }

    public function withBody(string $body): self
    {
        $this->body = $body;

        return $this;
    }

    public function withRedirect(string $pageId): self
    {
        $this->redirect = $pageId;

        return $this;
    }

    /**
     * Attaches form field values for the edit page to apply without saving.
     * Non-finite floats are dropped; the server keeps fill_form only for single-record resource actions.
     *
     * @param  array<string, mixed>  $values
     */
    public function fillForm(array $values): self
    {
        if ($values === []) {
            $this->fillForm = [];

            return $this;
        }

        $out = [];
        foreach ($values as $key => $value) {
            if (is_float($value)) {
                if (! is_finite($value)) {
                    continue;
                }
                if ($value == 0.0) {
                    $value = 0.0;
                }
            }
            $out[(string) $key] = $value;
        }

        $this->fillForm = $out;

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

    public function getBody(): string
    {
        return $this->body;
    }

    public function getRedirect(): string
    {
        return $this->redirect;
    }

    /** @return array<string, mixed> */
    public function getFillForm(): array
    {
        return $this->fillForm;
    }

    /**
     * Converts this outcome into the wire ActionResult.
     * When $allowedFormFields is provided, only keys present in that list are kept in fill_form.
     *
     * @param  list<string>|null  $allowedFormFields
     */
    public function toSchema(?array $allowedFormFields = null): ActionResult
    {
        $fillForm = $this->fillForm;
        if ($allowedFormFields !== null) {
            $allowed = array_flip($allowedFormFields);
            $fillForm = array_intersect_key($fillForm, $allowed);
        }

        return new ActionResult(
            notification: new Notification(
                status: $this->status,
                title: $this->title,
                body: $this->body !== '' ? $this->body : null,
            ),
            redirect: $this->redirect !== '' ? $this->redirect : null,
            fill_form: $fillForm,
        );
    }
}
