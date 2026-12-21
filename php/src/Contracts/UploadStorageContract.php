<?php

declare(strict_types=1);

namespace Tinoleaf\Contracts;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Tinoleaf\Panel;
use Tinoleaf\Schema\FileItem;

/**
 * Plug-in contract between record projection/writes (P6-W1) and staged/managed file storage (P6-W3).
 */
interface UploadStorageContract
{
    /**
     * Returns the same-origin `/_files/...` preview URL for a table row's image column when the stored
     * path belongs to the field's managed folder, or null otherwise.
     */
    public function rowMediaUrl(
        Panel $panel,
        string $resourceSlug,
        string $recordKey,
        string $field,
        mixed $stored,
        ?string $directory = null,
    ): ?string;

    /**
     * Builds the `Record.files[$field]` preview list for `GET _records/{resource}/{key}`.
     *
     * @return list<FileItem>
     */
    public function recordFiles(
        Panel $panel,
        string $resourceSlug,
        string $recordKey,
        string $field,
        mixed $stored,
        ?string $directory = null,
    ): array;

    /**
     * Validates submitted `"upload:<id>"` tokens or existing owned paths on a `FileUpload` field, copies
     * newly staged files into `{directory}/<40-char>.{ext}`, and returns the normalized DB value together
     * with `commit` (removes staging + old detached files) and `rollback` (removes newly copied files) hooks.
     *
     * @return array{value: string|list<string>|null, commit: Closure(): void, rollback: Closure(): void}
     */
    public function prepareWrite(
        Panel $panel,
        Authenticatable $user,
        string $resourceSlug,
        object $uploadField,
        mixed $submitted,
        mixed $existing,
    ): array;

    /**
     * Removes managed files owned by `$record` after a permanent (`force_delete`) deletion commits.
     *
     * @param  list<object>  $uploadFields
     */
    public function purgeRecordFiles(string $resourceSlug, Model $record, array $uploadFields): void;
}
